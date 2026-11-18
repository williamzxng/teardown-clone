import * as THREE from 'three';
import { VoxelWorld } from './voxel';
import { tankProfile, reservoirGeometry, TANK_RADIUS, ORIGINAL_RADIUS, TANK_FLOOR as FLOOR, type TankProfile, type Opening } from './reservoir';
import { VoxelJet, VoxelPool, type WaterNode } from './water-voxels';
import { tankCollapsePatches } from './water-collapse';

const CELL=.25, FULL=9.34, G=9.8;
const ORIFICE_AREA=CELL*CELL*.57;
const POOL_STEP=.65, POOL_AREA=POOL_STEP*POOL_STEP, GRID=65;
const SIM_STEP=1/60, POOL_INTERVAL=.1, FIELD_INTERVAL=1/24;
const MAX_DROPS=440, MAX_SPRAY=180;
type Outlet={holes:Opening[];x:number;y:number;z:number;vx:number;vy:number;vz:number;rate:number;radius:number;age:number;packetTime:number;pending:number};
type Drop={x:number;y:number;z:number;vx:number;vy:number;vz:number;volume:number;radius:number;life:number;
  stream?:number; born?:number; width?:number; thick?:number; tx?:number; tz?:number; exitSpeed?:number; contactBed?:number; coherentBody?:boolean};
type Wave={x:number;y:number;z:number;age:number;size:number;angle:number;blast?:boolean};
type WettedCell=[index:number,volume:number,bed:number,momentumX?:number,momentumZ?:number,displayVolume?:number];

export interface WaterCheckpoint {
  version: 1; radius?:number; remainder?:number;
  volume: number; drained: boolean; elapsed: number; scanTime: number; poolTime: number;
  absent: number[];
  outlets: (Omit<Outlet,'holes'> & {holes:number[]})[];
  drops: Drop[]; spray: Drop[];
  ground: WettedCell[]; waves?:Wave[]; trailEnds?:Drop[];
}

const cardinal = [[1,0],[-1,0],[0,1],[0,-1]];
const landingNeighbors=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[-1,-1],[1,-1],[-1,1],[1,1]];
for(let z=-2;z<=2;z++)for(let x=-2;x<=2;x++)if(Math.max(Math.abs(x),Math.abs(z))===2)landingNeighbors.push([x,z]);


export class WaterTank {
  private readonly root=new THREE.Group();
  private profile:TankProfile;
  private get probes(){return this.profile.probes;}
  private get floorCount(){return this.profile.floorCount;}
  private get area(){return this.profile.area;}
  private roofOpen=false;
  private volume:number;
  private readonly fill:THREE.Mesh;
  private readonly sheets:VoxelPool;
  private readonly droplets:THREE.InstancedMesh;
  private readonly foam:THREE.InstancedMesh;
  private readonly jets:VoxelJet;
  private fieldTime=0;
  private remainder=0;
  private readonly occupied=(x:number,y:number,z:number)=>this.world.solidAt(x,y,z);
  private readonly ripples:THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>&{count:number};
  private readonly foamPositions=new Float32Array(48*16*6*3);
  private readonly foamColors=new Float32Array(this.foamPositions.length);
  private readonly waves:Wave[]=[];
  private readonly trailEnds=new Map<number,Drop>();
  private readonly temp=new THREE.Object3D();
  private readonly tint=new THREE.Color();
  private readonly velocity=new THREE.Vector3();
  private readonly up=new THREE.Vector3(0,1,0);
  private readonly drops:Drop[]=[];
  private readonly spray:Drop[]=[];
  private readonly pool=new Float64Array(GRID*GRID);
  private readonly displayVolume=new Float32Array(GRID*GRID);
  private readonly tops=new Float32Array(GRID*GRID).fill(NaN);
  private readonly extents=new Float32Array(GRID*GRID);
  private readonly shore=new Float32Array(GRID*GRID*8);
  private readonly cornerTops=new Float32Array(GRID*GRID*4);
  private readonly edges=new Uint8Array(GRID*GRID);
  private readonly continuous=new Uint8Array(GRID*GRID);
  private readonly checkedHeight=new Float32Array(GRID*GRID*2).fill(NaN);
  private readonly blockedEdge=new Uint8Array(GRID*GRID*2);
  private edgeRevision=-1;

  private readonly bed=new Float32Array(GRID*GRID);
  private readonly delta=new Float64Array(GRID*GRID);
  private readonly momentumX=new Float32Array(GRID*GRID);
  private readonly momentumZ=new Float32Array(GRID*GRID);
  private readonly incomingX=new Float32Array(GRID*GRID);
  private readonly incomingZ=new Float32Array(GRID*GRID);
  private readonly sections=new Map<number,{width:number;thick:number;tx:number;tz:number}>();
  private readonly wet=new Set<number>();
  private readonly wetChanges=new Set<number>();
  private readonly poolOriginX:number;
  private readonly poolOriginZ:number;
  private drained=false;
  private outlets:Outlet[]=[];
  private absent=new Set<number>();
  private scanTime=0;
  private scannedRevision=-1;
  private poolTime=0;
  private elapsed=0;

  constructor(private readonly world:VoxelWorld,private readonly scene:THREE.Scene,private readonly cx:number,private readonly cz:number) {
    this.root.name='Waiver Bay water supply';
    this.poolOriginX=cx-GRID*POOL_STEP/2;
    this.poolOriginZ=cz-GRID*POOL_STEP/2;
    this.bed.fill(NaN);
    this.profile=tankProfile(cx,cz,TANK_RADIUS,world);
    this.volume=this.area*(FULL-FLOOR);
    this.fill=new THREE.Mesh(reservoirGeometry(this.profile),new THREE.MeshLambertMaterial({color:0x4d9293,side:THREE.DoubleSide}));
    this.fill.name='Reservoir waterline';
    this.fill.renderOrder=1;
    this.root.add(this.fill);

    this.sheets=new VoxelPool(GRID*GRID);this.root.add(this.sheets);
    this.sheets.name='Spreading surface water';this.sheets.receiveShadow=true;
    this.droplets=new THREE.InstancedMesh(new THREE.BoxGeometry(1.8,1.8,1.8),new THREE.MeshLambertMaterial({color:0x79b3b4,transparent:true,opacity:.85}),MAX_DROPS);
    this.foam=new THREE.InstancedMesh(new THREE.BoxGeometry(1.8,1.8,1.8),new THREE.MeshLambertMaterial({color:0xaacdc5,transparent:true,opacity:.83}),MAX_SPRAY);
    this.droplets.name='Airborne water';this.foam.name='Splash spray';
    const rings=new THREE.BufferGeometry();
    rings.setAttribute('position',new THREE.BufferAttribute(this.foamPositions,3).setUsage(THREE.DynamicDrawUsage));
    rings.setAttribute('color',new THREE.BufferAttribute(this.foamColors,3).setUsage(THREE.DynamicDrawUsage));rings.setDrawRange(0,0);
    this.ripples=Object.assign(new THREE.Mesh(rings,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,side:THREE.DoubleSide,opacity:.62,depthWrite:false})),{count:0});
    this.ripples.name='Impact foam and ripples';this.ripples.renderOrder=3;this.ripples.frustumCulled=false;this.root.add(this.ripples);
    for(const mesh of [this.droplets,this.foam]) {
      mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.root.add(mesh);
    }
    this.jets=new VoxelJet();
    this.root.add(this.jets);this.scene.add(this.root);this.drawFill();
  }

  private drawFill() {
    const height=this.volume/this.area;
    this.fill.visible=height>.008 && !this.drained && (this.absent.size>0||this.roofOpen);
    // Keep both sides of the water visible through a breach, without sharing an
    // exact depth plane with the wall, floor or adjacent exterior water voxels.
    this.fill.position.set(this.cx,FLOOR+.003,this.cz);
    this.fill.scale.set(.9985,Math.max(0,height-.003),.9985);
  }

  private scanShell() {
    const missing=new Map<number,Opening>();let missingFloor=0;
    for(const hole of this.probes) if(!this.world.solidAt(hole.x,hole.y,hole.z)) {
      missing.set(hole.key,hole);if(hole.floor)missingFloor++;
    }
    const roofOpen=this.profile.interior.some(([ix,iz])=>!this.world.solidAt(this.cx+(ix+.5)*CELL,9.625,this.cz+(iz+.5)*CELL));
    if(roofOpen!==this.roofOpen){this.roofOpen=roofOpen;this.drawFill();}
    if(missingFloor>this.floorCount*.77) {
      const height=this.volume/this.area,layers=height<=CELL?1:Math.max(2,Math.ceil(height/.65));
      const inset=layers===1?height/2:.10;
      let levels=Array.from({length:layers},(_,i)=>FLOOR+inset+(height-2*inset)*i/Math.max(1,layers-1));
      const clear=(ix:number,iz:number)=>levels.every(y=>!this.world.solidAt(this.cx+(ix+.5)*CELL,y,this.cz+(iz+.5)*CELL));
      let patches=tankCollapsePatches(this.profile,CELL,clear);
      if(!patches.length){
        // A roof or falling wreck can squeeze the last water out through the open base.
        levels=[FLOOR-CELL/2];patches=tankCollapsePatches(this.profile,CELL,clear);
      }
      const freeCells=patches.reduce((sum,p)=>sum+p.cells,0);
      if(!freeCells)return;
      this.emptyPackets();
      for(let i=0;i<patches.length;i++){
        const p=patches[i],mass=this.volume*(p.cells/freeCells)/levels.length;
        for(let j=0;j<levels.length;j++){
          const y=levels[j];let x=this.cx+p.x,z=this.cz+p.z;
          if(this.world.solidAt(x,y,z)){
            x=this.cx+(Math.floor(p.x/CELL)+.5)*CELL;z=this.cz+(Math.floor(p.z/CELL)+.5)*CELL;
          }
          // The finite body starts with a broad, joined footprint. The underside
          // falls slightly faster in the middle and fans out when it hits terrain.
          const radial=Math.min(1,Math.hypot(p.x,p.z)/this.profile.radius);
          this.addDrop(x,y,z,p.x*.065,-.42-.27*(1-radial),p.z*.065,mass,
            {stream:-200-i,born:this.elapsed-(levels.length-1-j)*.034,width:p.width,thick:p.thick,tx:1,tz:0,coherentBody:true});
        }
      }
      this.drained=true;this.volume=0;this.outlets=[];this.drawFill();return;
    }
    if(this.absent.size===missing.size && [...missing.keys()].every(k=>this.absent.has(k))) return;
    this.absent=new Set(missing.keys());this.drawFill();
    const previous=this.outlets;this.emptyPackets();this.outlets=[];this.sections.clear();
    // Cluster neighboring missing cells. Separated holes remain separate outlets.
    for(const seed of missing.values()) {
      missing.delete(seed.key);
      const cluster=[seed];
      for(let i=0;i<cluster.length;i++) for(let dy=-1;dy<=1;dy++) for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++) {
        if(Math.abs(dx)+Math.abs(dy)+Math.abs(dz)>2) continue;
        const k=cluster[i].key+dx+dz*32+dy*1024,neighbor=missing.get(k);
        if(!neighbor || neighbor.floor!==seed.floor)continue;
        // Adjacent lanes follow the curvature of a broad tear separately.
        if(neighbor.floor ? Math.max(Math.abs(neighbor.x-seed.x),Math.abs(neighbor.z-seed.z))>.75 :
          neighbor.nx*seed.nx+neighbor.nz*seed.nz<.65 || Math.abs((neighbor.x-seed.x)*seed.nz-(neighbor.z-seed.z)*seed.nx)>.75)continue;
        missing.delete(k);cluster.push(neighbor);
      }
      const prior=previous.find(p=>p.holes.some(h=>h.key===seed.key));
      this.outlets.push({holes:cluster,x:seed.x,y:seed.y,z:seed.z,vx:0,vy:0,vz:0,rate:0,radius:.1,age:prior?.age??0,packetTime:0,pending:0});
    }
  }

  private calculateFlow(out:Outlet,level:number) {
    let rate=0,x=0,y=0,z=0,nx=0,ny=0,nz=0;
    // A torn seam fills from its lip before it carries the full pressure of the tank.
    const prime=1-Math.exp(-(out.age+.04)/.32);
    for(const hole of out.holes) {
      const base=hole.floor?FLOOR:hole.y-.125, head=level-base;
      if(head<=.006)continue;
      const wet=hole.floor?1:Math.min(1,head/CELL);
      const flow=ORIFICE_AREA*wet*Math.sqrt(2*G*Math.max(.002,head-.125*wet))*(.30+.70*prime);
      rate+=flow;x+=hole.x*flow;y+=(hole.floor?FLOOR-.14:base+.125*wet)*flow;z+=hole.z*flow;
      nx+=hole.nx*flow;ny+=hole.ny*flow;nz+=hole.nz*flow;
    }
    out.rate=rate;if(!rate){out.age=0;return;}
    x/=rate;y/=rate;z/=rate;
    // Project the pressure centre into the wetted aperture. Snapping to the nearest
    // cell centre makes a symmetric hole alternate lips on nearly every frame.
    let nearest:Opening|undefined,dist=Infinity,lipX=x,lipY=y,lipZ=z;
    for(const h of out.holes) {
      const bottom=h.y-CELL/2;
      if(!h.floor && bottom>=level-.006)continue;
      let px:number,pz:number;
      if(h.floor){
        px=THREE.MathUtils.clamp(x,h.x-CELL/2,h.x+CELL/2);
        pz=THREE.MathUtils.clamp(z,h.z-CELL/2,h.z+CELL/2);
      }else{
        const tx=h.nz,tz=-h.nx,span=CELL/(2*Math.max(Math.abs(tx),Math.abs(tz)));
        const tangent=THREE.MathUtils.clamp((x-h.x)*tx+(z-h.z)*tz,-span,span);
        px=h.x+tx*tangent;pz=h.z+tz*tangent;
      }
      const py=h.floor?y:THREE.MathUtils.clamp(y,bottom,Math.min(level,bottom+CELL));
      const d=(x-px)**2+(y-py)**2+(z-pz)**2;
      if(!nearest || d<dist-1e-9 || (Math.abs(d-dist)<=1e-9 && h.key<nearest.key)){
        dist=d;nearest=h;lipX=px;lipY=py;lipZ=pz;
      }
    }
    const origin=nearest!;
    const norm=Math.hypot(nx,ny,nz)||1;
    nx/=norm;ny/=norm;nz/=norm;
    if(Math.hypot(nx,nz)<.05 && !origin.floor){nx=origin.nx;nz=origin.nz;}
    out.x=lipX+origin.nx*.19;out.z=lipZ+origin.nz*.19;
    out.y=origin.floor?FLOOR-.28:Math.min(level-.003,lipY);
    const speed=Math.max(.30,Math.sqrt(2*G*Math.max(.02,level-out.y))*.51)*(.74+.26*prime);
    out.vx=nx*speed;out.vy=ny*speed-.18;out.vz=nz*speed;
    out.radius=Math.min(1.12,Math.max(.075,Math.sqrt(rate/(Math.PI*speed))*1.40));
    const lateral=Math.hypot(nx,nz),tx=lateral>.05?nz/lateral:1,tz=lateral>.05?-nx/lateral:0;
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(const h of out.holes) if(h.floor||h.y-.125<level) {
      const v=(h.x-lipX)*tx+(h.z-lipZ)*tz;left=Math.min(left,v);right=Math.max(right,v);
      if(h.floor){const cross=-(h.x-lipX)*tz+(h.z-lipZ)*tx;bottom=Math.min(bottom,cross-CELL/2);top=Math.max(top,cross+CELL/2);}
      else{bottom=Math.min(bottom,h.y-CELL/2);top=Math.max(top,Math.min(level,h.y+CELL/2));}
    }
    const width=Math.max(.042,Math.min(.98,(right-left+CELL*(Math.abs(tx)+Math.abs(tz)))*.475));
    // Use the actual open face and flow/velocity area. Oversizing a one-cell
    // puncture used to turn a trickle into a sheet wider than the missing metal.
    const thick=Math.max(.033,Math.min((top-bottom)*.475,rate/(4*width*speed)));
    this.sections.set(out.holes[0].key,{width,thick,tx,tz});
  }

  private emit(o:Outlet) {
    if(o.pending<=0)return;
    const key=o.holes[0].key,section=this.sections.get(key);
    this.addDrop(o.x,o.y,o.z,o.vx,o.vy,o.vz,o.pending,{stream:key,born:this.elapsed,...section});
    o.pending=0;
  }

  private emptyPackets() {
    for(const o of this.outlets)this.emit(o);
  }

  private release(dt:number) {
    const level=FLOOR+this.volume/this.area;
    let total=0;
    for(const o of this.outlets){this.calculateFlow(o,level);total+=o.rate;}
    if(!total) {
      this.emptyPackets();
      const bottom=this.outlets.find(o=>o.holes.some(h=>h.floor||h.y<FLOOR+CELL));
      if(bottom && this.volume/this.area<.008) {
        this.addDrop(bottom.x,bottom.y,bottom.z,bottom.vx,bottom.vy,bottom.vz,this.volume);
        this.volume=0;this.outlets=[];this.drawFill();
      }
      return;
    }
    const release=Math.min(this.volume,total*dt);
    this.volume-=release;
    for(const o of this.outlets) {
      if(!o.rate)continue;
      o.pending+=release*o.rate/total;o.age+=dt;o.packetTime+=dt;
      // Allocate the particle budget by flow, so many pinholes still have bounded cost.
      const interval=Math.max(.045,Math.min(.55,total/(o.rate*110)));
      if(o.packetTime<interval && this.volume>.0001)continue;
      o.packetTime=0;
      this.emit(o);
    }
    if(this.volume<=0){this.emptyPackets();this.outlets=[];}
    this.drawFill();
  }

  private addDrop(x:number,y:number,z:number,vx:number,vy:number,vz:number,volume:number,shape:Partial<Drop>={}) {
    if(volume<=0)return;
    if(this.drops.length>=MAX_DROPS) {
      // Merge air parcels locally under intense discharges, retaining the entire water mass.
      let nearest=this.drops[0],dist=Infinity;
      for(const d of this.drops){const dd=(d.x-x)**2+(d.y-y)**2+(d.z-z)**2;if(dd<dist){dist=dd;nearest=d;}}
      nearest.volume+=volume;nearest.radius=Math.min(.49,Math.cbrt(nearest.volume)*.45);return;
    }
    this.drops.push({x,y,z,vx,vy,vz,volume,radius:Math.max(.043,Math.min(.49,Math.cbrt(volume)*.45)),
      life:5,exitSpeed:Math.hypot(vx,vy,vz),...shape});
  }

  private terrain(x:number,z:number,near:number) {
    let h=Math.max(0,Math.round(near/CELL)*CELL);
    const limit=h+1.0;
    while(this.world.solidAt(x,h+.09,z)){h+=CELL;if(h>limit)return Infinity;}
    return this.world.surfaceBelow(x,z,h+.124)??0;
  }

  private gridIndex(x:number,z:number) {
    const ix=THREE.MathUtils.clamp(Math.floor((x-this.poolOriginX)/POOL_STEP),0,GRID-1);
    const iz=THREE.MathUtils.clamp(Math.floor((z-this.poolOriginZ)/POOL_STEP),0,GRID-1);
    return ix+iz*GRID;
  }
  private gridX(i:number){return this.poolOriginX+(i%GRID+.5)*POOL_STEP;}
  private gridZ(i:number){return this.poolOriginZ+(Math.floor(i/GRID)+.5)*POOL_STEP;}

  private blockedBetween(ax:number,az:number,bx:number,bz:number,y:number) {
    const n=Math.max(1,Math.ceil(Math.hypot(bx-ax,bz-az)/.12));
    for(let k=1;k<=n;k++)if(this.world.solidAt(ax+(bx-ax)*k/n,y,az+(bz-az)*k/n))return true;
    return false;
  }

  private land(d:Drop,x:number,y:number,z:number) {
    // Choose a neighboring exposed surface when the parcel struck the side of a wall.
    const central=this.gridIndex(x,z);
    let index=central,height=Infinity;
    for(const [ox,oz] of landingNeighbors) {
      const ix=central%GRID+ox,iz=Math.floor(central/GRID)+oz;
      if(ix<0||ix>=GRID||iz<0||iz>=GRID)continue;
      const next=ix+iz*GRID;
      const px=this.gridX(next),pz=this.gridZ(next);
      if(this.blockedBetween(x,z,px,pz,y+.06))continue;
      const floor=this.terrain(px,pz,y);
      if(Number.isFinite(floor)&&this.acceptsHeight(next,floor)){index=next;height=floor;break;}
    }
    if(!Number.isFinite(height)){
      height=this.pool[index]>.0001?this.bed[index]:Math.max(0,Math.floor(y/CELL)*CELL);
      // Falling rubble can close a tiny pocket between substeps. Displace water to the
      // newly exposed top of that column instead of leaving it inside opaque voxels.
      while(this.world.solidAt(this.gridX(index),height+.07,this.gridZ(index)))height+=CELL;
    }
    if(d.coherentBody && y>height+this.pool[index]/POOL_AREA+CELL*1.5){
      // A moving beam can intercept the parcel far above any stable receiving
      // surface. Flow around its edge at this height and keep falling under gravity.
      const sx=d.vx<0?-1:1,sz=d.vz<0?-1:1,embedded=this.world.solidAt(x,y,z);
      for(const [ox,oz] of landingNeighbors){
        if(!ox&&!oz)continue;
        const dx=ox*CELL*sx,dz=oz*CELL*sz,px=x+dx,pz=z+dz;
        if(this.world.solidAt(px,y,pz)||this.world.solidAt(px,y-.065,pz))continue;
        if(!embedded && this.blockedBetween(x,z,px,pz,y))continue;
        d.x=px;d.z=pz;d.vx+=dx*.8;d.vz+=dz*.8;return false;
      }
      // An enclosing piece may continue moving on the next physics step.
      d.vy=Math.max(-.4,d.vy);return false;
    }
    // Redirect a little of the falling momentum out across the contact patch.
    // A wide, fast sheet has a landing footprint, rather than building a single
    // tall column at its mathematical centre. Blocked fractions stay at contact.
    const lateral=Math.hypot(d.vx,d.vz),hx=lateral>.05?d.vx/lateral:1,hz=lateral>.05?d.vz/lateral:0;
    const down=Math.max(0,-d.vy),width=d.width??d.radius,force=Math.min(1.36,down*.14);
    const fan=Math.min(.85,width*.90+Math.min(.40,down*.041));
    let centralVolume=d.volume;
    if(index===central&&fan>.18){
      for(const [ux,uz,r] of [[-hz,hx,fan],[hz,-hx,fan],[hx,hz,fan*.80],[-hx,-hz,fan*.80]]){
        const px=x+r*ux,pz=z+r*uz,next=this.gridIndex(px,pz),bed=this.terrain(this.gridX(next),this.gridZ(next),height);
        if(Math.abs(bed-height)>.12||!this.acceptsHeight(next,bed)||this.blockedBetween(x,z,px,pz,height+.06)
            ||this.blockedBetween(px,pz,this.gridX(next),this.gridZ(next),height+.06))continue;
        const fraction=d.volume*.15;centralVolume-=fraction;
        this.depositPatch(next,px,pz,bed,fraction,d.vx+force*ux,d.vz+force*uz);
      }
    }
    if(index===central)this.depositPatch(index,x,z,height,centralVolume,d.vx,d.vz);
    else this.deposit(index,height,centralVolume,d.vx,d.vz);
    if(d.stream!==undefined&&!d.coherentBody){
      this.trailEnds.delete(d.stream);
      if(this.trailEnds.size>=64)this.trailEnds.delete(this.trailEnds.keys().next().value!);
      this.trailEnds.set(d.stream,{...d,x,y:Math.max(height+.036,y-.05),z,life:.23,volume:0,contactBed:height});
    }
    const recent=this.waves.some(w=>w.age<.19&&Math.hypot(w.x-x,w.z-z)<.6);
    if(!recent && this.waves.length<48)this.waves.push({x,y:height+.045,z,age:0,size:Math.min(.9,.32+fan*.59),angle:Math.atan2(d.vz,d.vx)});
    const sprayCount=Math.min(7,1+Math.floor(d.radius*13));
    const sheet=this.surfaceAt(x,z),splashHeight=Number.isFinite(sheet)&&sheet>=height-.04?sheet:height;
    for(let i=0;i<sprayCount && this.spray.length<MAX_SPRAY;i++) {
      const angle=Math.random()*Math.PI*2,speed=1+Math.random()*2.6;
      this.spray.push({x,y:splashHeight+.045,z,vx:Math.cos(angle)*speed,vy:1.2+Math.random()*2.7,vz:Math.sin(angle)*speed,radius:.035+Math.random()*.05,life:.26+Math.random()*.31,volume:0});
    }
    return true;
  }

  private acceptsHeight(i:number,bed:number){
    // A stream landing on a trestle must not lift a whole puddle from beneath it.
    return this.pool[i]<.0001||Math.abs(this.bed[i]-bed)<CELL/2;
  }

  private depositPatch(index:number,x:number,z:number,height:number,volume:number,vx:number,vz:number){
    const dx=(x-this.gridX(index))/POOL_STEP,dz=(z-this.gridZ(index))/POOL_STEP;
    const fx=Math.min(.5,Math.abs(dx)),fz=Math.min(.5,Math.abs(dz)),sx=Math.sign(dx),sz=Math.sign(dz);
    let centralVolume=volume;
    for(const [ox,oz,weight] of [[sx,0,fx*(1-fz)],[0,sz,(1-fx)*fz],[sx,sz,fx*fz]]){
      const ix=index%GRID+ox,iz=Math.floor(index/GRID)+oz;
      if(weight<.0001||ix<0||ix>=GRID||iz<0||iz>=GRID)continue;
      const next=ix+iz*GRID,px=this.gridX(next),pz=this.gridZ(next),bed=this.terrain(px,pz,height);
      if(Math.abs(bed-height)>.12||!this.acceptsHeight(next,bed)||this.blockedBetween(x,z,px,pz,height+.06))continue;
      const share=volume*weight;centralVolume-=share;this.deposit(next,bed,share,vx,vz);
    }
    this.deposit(index,height,centralVolume,vx,vz);
  }

  private deposit(i:number,height:number,volume:number,vx:number,vz:number){
    this.bed[i]=height;this.pool[i]+=volume;this.wet.add(i);
    this.momentumX[i]+=THREE.MathUtils.clamp(vx,-4,4)*volume*.66;
    this.momentumZ[i]+=THREE.MathUtils.clamp(vz,-4,4)*volume*.66;
  }

  private moveDrops(dt:number) {
    for(let i=this.drops.length-1;i>=0;i--) {
      const d=this.drops[i];
      // Aerated falling sheets accelerate under gravity and gradually approach terminal speed.
      const drag=d.vy<0?Math.min(G,d.vy*d.vy*.082):0;
      d.vy-=(G-drag)*dt;d.life-=dt;
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(d.vx),Math.abs(d.vy),Math.abs(d.vz))*dt/.13)),step=dt/n;
      for(let j=0;j<n;j++) {
        const x=d.x+d.vx*step,z=d.z+d.vz*step,y=d.y+d.vy*step;
        // Sweep each component separately. On hitting a vertical face water loses normal
        // momentum, keeps its tangent velocity and continues down the outside of the wall.
        if(!this.world.solidAt(x,d.y,d.z))d.x=x;
        else d.vx=0;
        if(!this.world.solidAt(d.x,d.y,z))d.z=z;
        else d.vz=0;
        const grid=this.gridIndex(d.x,d.z);
        const surface=this.pool[grid]>.004?this.bed[grid]+this.pool[grid]/POOL_AREA:0;
        if(d.vy<=0 && (y<=.025||this.world.solidAt(d.x,y,d.z)||(d.y>=surface-.03&&y<=surface))) {
          if(this.land(d,d.x,Math.max(.025,d.y),d.z)){this.drops[i]=this.drops[this.drops.length-1];this.drops.pop();}
          break;
        }
        if(this.world.solidAt(d.x,y,d.z))d.vy=0;
        else d.y=y;
      }
    }
    for(let i=this.spray.length-1;i>=0;i--) {
      const s=this.spray[i];s.life-=dt;s.vy-=G*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
      if(s.life<=0 || s.y<.05 || this.world.solidAt(s.x,s.y,s.z)||(s.vy<0&&s.y<this.surfaceAt(s.x,s.z))){this.spray[i]=this.spray[this.spray.length-1];this.spray.pop();}
    }
    // Peel a little spindrift off the two accelerating sheet edges, below the lip.
    if(this.spray.length<MAX_SPRAY && Math.floor(this.elapsed*12)!==Math.floor((this.elapsed-dt)*12)){
      const falling=this.drops.filter(d=>d.stream!==undefined && d.vy< -5.1 && d.y>.35);
      if(falling.length){
        const d=falling[Math.floor(Math.random()*falling.length)],side=Math.random()<.5?-1:1;
        const tx=(d.tx??1)*side,tz=(d.tz??0)*side,w=(d.width??d.radius)*1.05;
        const x=d.x+tx*w,z=d.z+tz*w;
        if(!this.world.solidAt(x,d.y,z))this.spray.push({x,y:d.y,z,vx:d.vx+tx*.64,vy:d.vy*.86,vz:d.vz+tz*.64,
          radius:.027+Math.random()*.026,life:.18+Math.random()*.17,volume:0,stream:d.stream});
      }
    }
  }

  private spread() {
    this.delta.fill(0);this.incomingX.fill(0);this.incomingZ.fill(0);this.wetChanges.clear();
    for(const i of this.wet) {
      const oldBed=this.bed[i],ground=this.terrain(this.gridX(i),this.gridZ(i),oldBed);
      if(Number.isFinite(ground)&&oldBed-ground>.49 && this.pool[i]>.001){
        const mass=this.pool[i];
        this.addDrop(this.gridX(i),oldBed+.045,this.gridZ(i),this.momentumX[i]/mass,-.2,this.momentumZ[i]/mass,mass);
        this.pool[i]=this.displayVolume[i]=0;this.momentumX[i]=this.momentumZ[i]=0;
      }
      if(Number.isFinite(ground))this.bed[i]=ground;
      else while(this.world.solidAt(this.gridX(i),this.bed[i]+.07,this.gridZ(i)))this.bed[i]+=CELL;
      const depth=this.pool[i]/POOL_AREA,h=this.bed[i]+depth;
      if(depth<=.057)continue;
      const ix=i%GRID;
      const vx=this.momentumX[i]/this.pool[i],vz=this.momentumZ[i]/this.pool[i];
      for(const direction of [-1,1,-GRID,GRID]) {
        const next=i+direction;
        if(next<0||next>=this.pool.length || (direction===1 && ix===GRID-1) || (direction===-1 && ix===0))continue;
        let nb=this.bed[next];
        if(!this.wet.has(next)) nb=this.terrain(this.gridX(next),this.gridZ(next),this.bed[i]);
        if(!Number.isFinite(nb))continue;
        const dx=direction===1?1:direction===-1?-1:0,dz=direction===GRID?1:direction===-GRID?-1:0;
        const head=h-nb-this.pool[next]/POOL_AREA;
        const drift=THREE.MathUtils.clamp(vx*dx+vz*dz,-1.8,1.8)*.038;
        const spill=Math.min((depth-.042)*.19,(head-.01+drift)*.15)*POOL_AREA;
        if(spill<=.00008)continue;
        const high=Math.max(this.bed[i],nb)+.044;
        // Grid spacing is wider than a voxel. Testing the entire edge prevents a thin wall
        // between two cell centres leaking; opening a low hole immediately changes the path.
        if(this.blockedBetween(this.gridX(i),this.gridZ(i),this.gridX(next),this.gridZ(next),Math.max(high,h-.028)) &&
          (h-high<.15||this.blockedBetween(this.gridX(i),this.gridZ(i),this.gridX(next),this.gridZ(next),high)))continue;
        this.delta[i]-=spill;
        const acceleration=Math.min(1.2,Math.sqrt(Math.max(0,head)*G)*.54);
        this.incomingX[i]-=spill*vx;this.incomingZ[i]-=spill*vz;
        if(this.bed[i]-nb>.49){
          const stream=-(10000+4*i+cardinal.findIndex(([xx,zz])=>xx===dx&&zz===dz));
          this.addDrop(this.gridX(next)-dx*.11,this.bed[i]+depth*.5,this.gridZ(next)-dz*.11,
            dx*(.55+acceleration),-.25,dz*(.55+acceleration),spill,{stream,born:this.elapsed,width:.25,thick:.076,tx:dz,tz:-dx});
          continue;
        }
        this.delta[next]+=spill;this.bed[next]=nb;this.wetChanges.add(next);
        this.incomingX[next]+=spill*(vx*.74+dx*acceleration);this.incomingZ[next]+=spill*(vz*.74+dz*acceleration);
      }
    }
    for(const i of this.wetChanges)this.wet.add(i);
    for(const i of this.wet){
      this.pool[i]+=this.delta[i];
      this.momentumX[i]=(this.momentumX[i]+this.incomingX[i])*.81;
      this.momentumZ[i]=(this.momentumZ[i]+this.incomingZ[i])*.81;
    }
  }

  private drawPool(dt:number,force=false) {
    // Keep square tiles, while their height and wet footprint follow the changing
    // volume continuously. Foam and floating objects read this very same surface.
    const blend=-Math.expm1(-dt/.115);
    const terrainChanged=this.edgeRevision!==this.world.geometryRevision||this.world.hasPendingGeometry;
    if(terrainChanged){this.edgeRevision=this.world.geometryRevision;this.checkedHeight.fill(NaN);}
    let changed=force||terrainChanged;
    for(const i of this.wet){
      const difference=this.pool[i]-this.displayVolume[i];
      if(dt>0)this.displayVolume[i]=Math.abs(difference)<.000012?this.pool[i]:this.displayVolume[i]+difference*blend;
      const depth=this.displayVolume[i]/POOL_AREA;
      const top=depth<.00065?NaN:Math.fround(this.bed[i]+.026+depth);
      const extent=depth<.00065?0:Math.fround(POOL_STEP*Math.min(1,Math.sqrt(depth/.016)));
      if(!Object.is(this.tops[i],top)||extent!==this.extents[i])changed=true;
      this.tops[i]=top;this.extents[i]=extent;
    }
    if(!changed)return;
    // Cache wall crossings at the shared edge height until the voxel terrain
    // changes. Channels on opposite sides of a wall have separate surfaces.
    this.edges.fill(0);this.continuous.fill(0);
    for(const i of this.wet){
      if(!this.extents[i])continue;
      const ix=i%GRID;
      if(ix<GRID-1&&this.extents[i+1])this.connectEdge(i,i+1,0,2,8);
      if(i+GRID<this.pool.length&&this.extents[i+GRID])this.connectEdge(i,i+GRID,1,1,4);
    }
    for(const i of this.wet){
      const top=this.tops[i];if(!Number.isFinite(top))continue;
      const x=this.gridX(i),z=this.gridZ(i),bits=this.edges[i],smooth=this.continuous[i];
      const wetWidth=this.extents[i],half=POOL_STEP/2;
      // Adjacent tiles use identical endpoints on their shared edge. A new
      // tongue grows out of the supplying neighbours; only its dry edges recede.
      for(let p=0;p<4;p++){
        const sx=p===0||p===3?-1:1,sz=p<2?1:-1;
        const bitX=sx<0?8:2,bitZ=sz<0?4:1,across=i+sx,along=i+sz*GRID,diagonal=across+sz*GRID;
        const hasX=(bits&bitX)!==0,hasZ=(bits&bitZ)!==0;
        const roundCorner=(hasX&&(this.edges[across]&bitZ)!==0)||(hasZ&&(this.edges[along]&bitX)!==0);
        let dx:number,dz:number;
        if(hasX&&hasZ||roundCorner){dx=half;dz=half;}
        else if(hasX){dx=half;dz=Math.max(wetWidth,this.extents[across])*.5;}
        else if(hasZ){dz=half;dx=Math.max(wetWidth,this.extents[along])*.5;}
        else{
          const fraction=wetWidth/POOL_STEP,reach=.88*half*fraction;
          const oppositeX=(bits&(sx<0?2:8))!==0,oppositeZ=(bits&(sz<0?1:4))!==0;
          dx=oppositeX&&!oppositeZ?reach-half*(1-fraction):reach;
          dz=oppositeZ&&!oppositeX?reach-half*(1-fraction):reach;
        }
        this.shore[i*8+p*2]=x+sx*dx;this.shore[i*8+p*2+1]=z+sz*dz;
        // Average the same connected component of up to four wet cells at this
        // corner, so both triangles have the same free-surface height.
        const joinX=(smooth&bitX)!==0,joinZ=(smooth&bitZ)!==0;
        const turnX=(this.continuous[across]&bitZ)!==0,turnZ=(this.continuous[along]&bitX)!==0;
        const joinDiagonal=(joinX&&turnX)||(joinZ&&turnZ);
        let sum=top,count=1;
        if(joinX||(joinDiagonal&&turnX)){sum+=this.tops[across];count++;}
        if(joinZ||(joinDiagonal&&turnZ)){sum+=this.tops[along];count++;}
        if(joinDiagonal){sum+=this.tops[diagonal];count++;}
        this.cornerTops[i*4+p]=count===1?top:sum/count;
      }
    }
    this.sheets.begin();
    for(const i of this.wet){
      if(!this.extents[i])continue;
      const shade=.93+Math.sin(i*7.23)*.028+.055/(1+this.displayVolume[i]/POOL_AREA*5);
      this.sheets.addTile(this.shore,this.cornerTops,i,GRID,this.bed[i]+.026,this.edges[i],this.continuous[i],shade);
    }
    this.sheets.finish();
  }

  private connectEdge(i:number,j:number,axis:number,from:number,to:number){
    const key=i*2+axis,high=Math.fround(Math.max(this.bed[i],this.bed[j])+.044);
    if(this.checkedHeight[key]!==high){
      this.checkedHeight[key]=high;
      this.blockedEdge[key]=Number(this.blockedBetween(this.gridX(i),this.gridZ(i),this.gridX(j),this.gridZ(j),high));
    }
    if(this.blockedEdge[key])return;
    this.edges[i]|=from;this.edges[j]|=to;
    if(Math.abs(this.bed[i]-this.bed[j])<.20){this.continuous[i]|=from;this.continuous[j]|=to;}
  }

  private drawDrops(list:Drop[],mesh:THREE.InstancedMesh,isSpray:boolean) {
    let count=0;
    for(const d of list){
      if(!isSpray&&d.stream!==undefined)continue; // The voxel trail already draws this parcel.
      const i=count++;
      this.velocity.set(d.vx,d.vy,d.vz);const speed=this.velocity.length();
      this.temp.position.set(d.x,d.y,d.z);
      this.temp.quaternion.setFromUnitVectors(this.up,this.velocity.multiplyScalar(1/Math.max(.01,speed)));
      const r=d.radius*(isSpray?Math.min(1,d.life*6):1);
      const edge=isSpray&&d.stream!==undefined;
      this.temp.scale.set(r,r*(1+Math.min(edge?1.6:1.15,speed*.13)),r);this.temp.updateMatrix();mesh.setMatrixAt(i,this.temp.matrix);
      if(isSpray){this.tint.setHex(edge?0x98c9c6:0xffffff);mesh.setColorAt(i,this.tint);}
    }
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;if(isSpray&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }

  private drawJets() {
    // Deposit connected parcel trails into the quarter-metre grid, retaining their velocity.
    this.jets.begin();
    const streams=new Map<number,WaterNode[]>();
    for(const d of this.drops)if(d.stream!==undefined){
      let trail=streams.get(d.stream);if(!trail){trail=[];streams.set(d.stream,trail);}trail.push(d);
    }
    for(const o of this.outlets)if(o.rate>.006 && o.age>0){
      const key=o.holes[0].key,trail=streams.get(key);
      if(trail)trail.push({x:o.x,y:o.y,z:o.z,vx:o.vx,vy:o.vy,vz:o.vz,radius:o.radius,exitSpeed:Math.hypot(o.vx,o.vy,o.vz),born:this.elapsed+.0001,...this.sections.get(key)});
    }
    for(const [key,end] of this.trailEnds){
      const trail=streams.get(key);if(!trail)continue;
      const visible=this.surfaceAt(end.x,end.z),bed=end.contactBed??this.bed[this.gridIndex(end.x,end.z)];
      const contact=Number.isFinite(visible)&&visible>=bed?visible:bed+.025;
      trail.push({...end,y:Number.isFinite(contact)?contact-.015:end.y});
    }
    const bySize=[...streams.values()].sort((a,b)=>(b[0].width??b[0].radius)*b.length-(a[0].width??a[0].radius)*a.length);
    for(const trail of bySize){trail.sort((a,b)=>(b.born??0)-(a.born??0));this.jets.addTrail(trail,this.occupied);}
    for(const d of this.drops)if(d.stream===undefined)this.jets.addTrail([d],this.occupied);
    this.jets.finish(this.elapsed,this.occupied);
  }

  private surfaceAt(x:number,z:number){
    if(x<this.poolOriginX||z<this.poolOriginZ||x>=this.poolOriginX+GRID*POOL_STEP||z>=this.poolOriginZ+GRID*POOL_STEP)return NaN;
    const i=this.gridIndex(x,z);
    if(this.extents[i]<=0)return NaN;
    const a=i*8,h=i*4,dx=x-this.shore[a],dz=z-this.shore[a+1];
    for(let p=1;p<=2;p++){
      const b=a+p*2,c=b+2,bx=this.shore[b]-this.shore[a],bz=this.shore[b+1]-this.shore[a+1];
      const cx=this.shore[c]-this.shore[a],cz=this.shore[c+1]-this.shore[a+1],det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-10)continue;
      const u=(dx*cz-dz*cx)/det,v=(bx*dz-bz*dx)/det;
      if(u>=-.00001&&v>=-.00001&&u+v<=1.00001){
        return this.cornerTops[h]+u*(this.cornerTops[h+p]-this.cornerTops[h])+v*(this.cornerTops[h+p+1]-this.cornerTops[h]);
      }
    }
    return NaN;
  }

  get hasFlow(){return this.drops.length>0||this.wet.size>0||this.jets.geometry.drawRange.count>0;}
  get shellRadius(){return this.profile.radius;}

  blastPuddle(point:THREE.Vector3,radius:number){
    if(!this.wet.size||!Number.isFinite(radius)||radius<=0)return;
    const reach=Math.min(5,radius),heightReach=Math.min(1.8,reach*.47);
    const first=this.gridIndex(point.x-reach,point.z-reach),last=this.gridIndex(point.x+reach,point.z+reach);
    const transfers:{to:number;bed:number;mass:number;vx:number;vz:number}[]=[];
    let closest=Infinity,waveHeight=0;
    for(let row=Math.floor(first/GRID);row<=Math.floor(last/GRID);row++)for(let col=first%GRID;col<=last%GRID;col++){
      const i=row*GRID+col,mass=this.pool[i];if(mass<.002)continue;
      const x=this.gridX(i),z=this.gridZ(i),dx=x-point.x,dz=z-point.z,dist=Math.hypot(dx,dz);
      const bed=this.bed[i],surface=bed+mass/POOL_AREA;
      const relativeY=point.y-surface;
      if(dist>=reach||relativeY>=heightReach||point.y<bed-.12)continue;
      const pressure=(1-dist/reach)*(1-Math.max(0,relativeY)/heightReach);
      if(pressure<.035)continue;
      // A wall that survived the blast also shields the water behind it.
      const steps=Math.ceil(Math.hypot(dist,relativeY)/CELL);let shielded=false;
      for(let j=1;j<steps;j++){
        const f=j/steps;
        if(this.world.solidAt(point.x+dx*f,point.y+(surface+.04-point.y)*f,point.z+dz*f)){shielded=true;break;}
      }
      if(shielded)continue;
      if(dist<closest){closest=dist;waveHeight=surface;}
      const nx=dist>.02?dx/dist:0,nz=dist>.02?dz/dist:0;
      const vx=THREE.MathUtils.clamp(this.momentumX[i]/mass+nx*4.7*pressure,-6,6);
      const vz=THREE.MathUtils.clamp(this.momentumZ[i]/mass+nz*4.7*pressure,-6,6);
      let left=mass;
      if(pressure>.43 && !this.world.solidAt(x,surface+.06,z)){
        const count=dist<POOL_STEP*.6?4:1,share=mass*.36*pressure/count;
        for(let j=0;j<count&&this.drops.length<MAX_DROPS;j++){
          const angle=count===1?Math.atan2(nz,nx):j*Math.PI/2+i*.23;
          const sx=Math.cos(angle),sz=Math.sin(angle),speed=1.15+3.05*pressure;
          this.addDrop(x,surface+.045,z,sx*speed,1.1+3.3*pressure,sz*speed,share);
          left-=share;
        }
      }
      // Carry some of the surface water into the next tile immediately. Stage
      // deposits so each bit of water receives the impulse once, in any grid order.
      const radial=Math.abs(nx)+Math.abs(nz),available=left*.42*pressure;
      for(const [ox,oz] of cardinal){
        const weight=radial?Math.max(0,(ox*nx+oz*nz)/radial):.25;
        if(!weight||col+ox<0||col+ox>=GRID||row+oz<0||row+oz>=GRID)continue;
        const to=i+ox+oz*GRID,px=this.gridX(to),pz=this.gridZ(to),bottom=this.terrain(px,pz,bed);
        if(!Number.isFinite(bottom)||bottom>surface+.09||bed-bottom>.35||!this.acceptsHeight(to,bottom))continue;
        if(this.blockedBetween(x,z,px,pz,Math.max(bed,bottom)+.055))continue;
        const moved=available*weight;left-=moved;
        transfers.push({to,bed:bottom,mass:moved,vx:vx+ox*.7*pressure,vz:vz+oz*.7*pressure});
      }
      this.pool[i]=left;this.momentumX[i]=left*vx;this.momentumZ[i]=left*vz;
    }
    for(const t of transfers)this.deposit(t.to,t.bed,t.mass,t.vx,t.vz);
    if(closest<Infinity&&!this.waves.some(w=>w.blast&&w.age<.14&&Math.hypot(w.x-point.x,w.z-point.z)<.7)){
      const blastWaves=this.waves.filter(w=>w.blast);
      if(blastWaves.length>=5)this.waves.splice(this.waves.indexOf(blastWaves[0]),1);
      if(this.waves.length===48)this.waves.shift();
      this.waves.push({x:point.x,y:waveHeight,z:point.z,age:0,size:reach*.75,angle:this.elapsed,blast:true});
    }
  }


  /** Fills a reusable vector with local water velocity. Returns surface immersion or jet thickness in metres. */
  sampleFlow(x:number,y:number,z:number,out:THREE.Vector3):number{
    out.set(0,0,0);
    if(!this.hasFlow || x<this.poolOriginX || z<this.poolOriginZ || x>=this.poolOriginX+GRID*POOL_STEP || z>=this.poolOriginZ+GRID*POOL_STEP)return 0;
    const i=this.gridIndex(x,z),mass=this.pool[i];
    if(mass>=.001*POOL_AREA&&y>=this.bed[i]-.065){
      const immersion=this.surfaceAt(x,z)-y;
      if(immersion>0){
        // Once submerged, a floating object follows the outgoing sheet. The
        // contact voxel above it still carries the falling jet's velocity.
        out.set(this.momentumX[i]/mass,0,this.momentumZ[i]/mass);return immersion;
      }
    }
    return this.jets.sample(x,y,z,out);
  }

  private drawWaves(dt:number){
    let vertices=0;
    for(let i=this.waves.length-1;i>=0;i--){
      const w=this.waves[i];w.age+=dt;
      if(w.age>=.95){this.waves.splice(i,1);continue;}
      const size=w.size*(.19+w.age*1.26);
      const segments=w.blast?16:8;
      for(let n=0;n<segments;n++){
        const a=w.angle+n*(w.blast?Math.PI/8:.73),x=w.x+Math.cos(a)*size,z=w.z+Math.sin(a)*size*(w.blast?1:.83);
        const y=this.surfaceAt(x,z);if(!Number.isFinite(y))continue;
        if(w.blast&&(Math.abs(y-w.y)>.8||this.blockedBetween(w.x,w.z,x,z,Math.max(w.y,y)+.07)))continue;
        const r=(w.blast ? .072 : .046)*Math.min(1,w.age*15)*Math.min(1,(.95-w.age)*4);
        for(const [dx,dz] of [[-1,-1],[-1,1],[1,1],[-1,-1],[1,1],[1,-1]]){
          const px=x+dx*r,pz=z+dz*r,top=this.surfaceAt(px,pz),wet=Number.isFinite(top),at=vertices++*3;
          this.foamPositions[at]=wet?px:x;this.foamPositions[at+1]=(wet?top:y)+.01;this.foamPositions[at+2]=wet?pz:z;
          this.foamColors[at]=.57-.39*w.age;this.foamColors[at+1]=.78-.36*w.age;this.foamColors[at+2]=.74-.32*w.age;
        }
      }
    }
    this.ripples.count=this.waves.length;this.ripples.geometry.setDrawRange(0,vertices);
    for(const name of ['position','color']){
      const attr=this.ripples.geometry.getAttribute(name) as THREE.BufferAttribute;
      attr.clearUpdateRanges();if(vertices)attr.addUpdateRange(0,vertices*3);attr.needsUpdate=true;
    }
  }

  private simulate(dt:number) {
    this.elapsed+=dt;
    for(const [key,end] of this.trailEnds){end.life-=dt;if(end.life<=0)this.trailEnds.delete(key);}
    if(!this.drained && this.volume>0) {
      this.scanTime-=dt;
      if(this.scanTime<=0){
        this.scanTime=.10;
        // Moving wreckage can uncover an outlet between edits to the static grid.
        if(this.scannedRevision!==this.world.geometryRevision||this.world.hasPendingGeometry||this.world.hasMovingSections){
          this.scannedRevision=this.world.geometryRevision;this.scanShell();
        }
      }
      if(this.outlets.length)this.release(dt);
    }
    if(this.drops.length||this.spray.length)this.moveDrops(dt);
    if(this.wet.size){
      this.poolTime+=dt;
      if(this.poolTime+1e-9>=POOL_INTERVAL){this.poolTime=Math.max(0,this.poolTime-POOL_INTERVAL);this.spread();}
    }
  }

  update(dt:number) {
    this.remainder+=dt;
    const steps=Math.floor((this.remainder+1e-9)/SIM_STEP),advanced=steps*SIM_STEP;
    this.remainder=Math.max(0,this.remainder-advanced);
    for(let i=0;i<steps;i++)this.simulate(SIM_STEP);
    if(this.drops.length||this.droplets.count)this.drawDrops(this.drops,this.droplets,false);
    if(this.spray.length||this.foam.count)this.drawDrops(this.spray,this.foam,true);
    this.fieldTime+=advanced;
    if((this.fieldTime+1e-9>=FIELD_INTERVAL||dt===0)&&(this.drops.length||this.jets.geometry.drawRange.count)){
      this.fieldTime=Math.max(0,this.fieldTime-Math.floor((this.fieldTime+1e-9)/FIELD_INTERVAL)*FIELD_INTERVAL);this.drawJets();
    }
    if(this.wet.size)this.drawPool(dt);
    if(this.waves.length||this.ripples.count)this.drawWaves(advanced);
  }

  captureCheckpoint(): WaterCheckpoint {
    return {
      version:1,radius:this.profile.radius,remainder:this.remainder,volume:this.volume,drained:this.drained,elapsed:this.elapsed,scanTime:this.scanTime,poolTime:this.poolTime,
      absent:[...this.absent],outlets:this.outlets.map(o=>({...o,holes:o.holes.map(h=>h.key)})),
      drops:this.drops.map(d=>({...d})),spray:this.spray.map(d=>({...d})),
      ground:[...this.wet].map(i=>[i,this.pool[i],this.bed[i],this.momentumX[i],this.momentumZ[i],this.displayVolume[i]]),
      waves:this.waves.map(w=>({...w})),trailEnds:[...this.trailEnds.values()].map(d=>({...d})),
    };
  }

  restoreCheckpoint(saved: WaterCheckpoint) {
    const invalid=()=>{throw new Error('The water checkpoint is incompatible or damaged.');};
    const radius=saved?.radius??ORIGINAL_RADIUS;
    if(radius!==TANK_RADIUS && radius!==ORIGINAL_RADIUS)invalid();
    const profile=radius===this.profile.radius?this.profile:tankProfile(this.cx,this.cz,radius);
    const openings=new Map(profile.probes.map(h=>[h.key,h]));
    if(saved?.version!==1 || ![saved.volume,saved.elapsed,saved.scanTime,saved.poolTime].every(Number.isFinite) ||
       (saved.remainder!==undefined&&(!Number.isFinite(saved.remainder)||saved.remainder<0||saved.remainder>=SIM_STEP)) ||
       saved.volume<0 || saved.volume>profile.area*(FULL-FLOOR)+.001 || typeof saved.drained!=='boolean' ||
       !Array.isArray(saved.absent) || saved.absent.length>profile.probes.length || !saved.absent.every(k=>openings.has(k)) ||
       !Array.isArray(saved.outlets) || saved.outlets.length>profile.probes.length ||
       !Array.isArray(saved.drops) || saved.drops.length>MAX_DROPS || !Array.isArray(saved.spray) || saved.spray.length>MAX_SPRAY ||
       !Array.isArray(saved.ground) || saved.ground.length>this.pool.length ||
       (saved.waves!==undefined&&(!Array.isArray(saved.waves)||saved.waves.length>48)) ||
       (saved.trailEnds!==undefined&&(!Array.isArray(saved.trailEnds)||saved.trailEnds.length>64)))invalid();
    const outlets=saved.outlets.map(o=>{
      if(!o || ![o.x,o.y,o.z,o.vx,o.vy,o.vz,o.rate,o.radius,o.age,o.packetTime,o.pending].every(Number.isFinite) ||
         !Array.isArray(o.holes) || !o.holes.length || o.holes.length>profile.probes.length || !o.holes.every(k=>openings.has(k)) || o.pending<0 || o.radius<0)invalid();
      return {...o,holes:o.holes.map(k=>openings.get(k)!)};
    });
    for(const d of [...saved.drops,...saved.spray,...(saved.trailEnds??[])])if(!d||![d.x,d.y,d.z,d.vx,d.vy,d.vz,d.volume,d.radius,d.life].every(Number.isFinite)||
      d.volume<0||d.radius<0||[d.born,d.width,d.thick,d.tx,d.tz,d.exitSpeed,d.contactBed].some(v=>v!==undefined&&!Number.isFinite(v))||
      (d.coherentBody!==undefined&&typeof d.coherentBody!=='boolean')||(d.stream!==undefined&&!Number.isInteger(d.stream)))invalid();
    for(const w of saved.waves??[])if(!w||![w.x,w.y,w.z,w.age,w.size,w.angle].every(Number.isFinite)||w.size<=0||w.age<0||(w.blast!==undefined&&typeof w.blast!=='boolean'))invalid();
    for(const [i,volume,bed,px=0,pz=0,display=volume] of saved.ground)if(!Number.isInteger(i)||i<0||i>=this.pool.length||!Number.isFinite(volume)||volume<0||display<0||![bed,px,pz,display].every(Number.isFinite))invalid();
    if(profile!==this.profile){this.fill.geometry.dispose();this.fill.geometry=reservoirGeometry(profile);this.profile=profile;}
    this.roofOpen=this.profile.interior.some(([ix,iz])=>!this.world.solidAt(this.cx+(ix+.5)*CELL,9.625,this.cz+(iz+.5)*CELL));
    this.fieldTime=0;this.scannedRevision=-1;this.remainder=saved.remainder??0;this.volume=saved.volume;this.drained=saved.drained;this.elapsed=saved.elapsed;this.scanTime=saved.scanTime;this.poolTime=saved.poolTime;
    this.outlets=outlets;this.absent=new Set(saved.absent);
    this.sections.clear();for(const o of outlets)this.calculateFlow({...o},FLOOR+this.volume/this.area);
    this.drops.length=0;this.drops.push(...saved.drops.map(d=>({...d})));
    this.spray.length=0;this.spray.push(...saved.spray.map(d=>({...d})));
    this.waves.length=0;this.waves.push(...(saved.waves??[]).map(w=>({...w})));
    this.trailEnds.clear();for(const d of saved.trailEnds??[])if(d.stream!==undefined)this.trailEnds.set(d.stream,{...d});
    this.wet.clear();this.wetChanges.clear();this.pool.fill(0);this.bed.fill(NaN);this.delta.fill(0);
    this.momentumX.fill(0);this.momentumZ.fill(0);
    this.displayVolume.fill(0);this.tops.fill(NaN);this.extents.fill(0);this.edgeRevision=-1;
    for(const [i,volume,bed,px=0,pz=0,display=volume] of saved.ground){this.wet.add(i);this.pool[i]=volume;this.bed[i]=bed;this.momentumX[i]=px;this.momentumZ[i]=pz;this.displayVolume[i]=display;}
    this.jets.resetHistory();
    this.drawFill();this.drawDrops(this.drops,this.droplets,false);this.drawDrops(this.spray,this.foam,true);this.drawPool(0,true);this.drawJets();this.drawWaves(0);
  }

  dispose() {
    this.scene.remove(this.root);
    for(const mesh of [this.fill,this.sheets,this.droplets,this.foam,this.jets,this.ripples]) {
      mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();if(mesh instanceof THREE.InstancedMesh)mesh.dispose();
    }
  }
}
