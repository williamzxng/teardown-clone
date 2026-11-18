import * as THREE from 'three';
import { VoxelWorld } from './voxel';

const CELL=.25, FLOOR=7, FULL=9.34, RADIUS=2.25, G=9.8;
const POOL_STEP=.65, POOL_AREA=POOL_STEP*POOL_STEP, GRID=65;
const MAX_DROPS=440, MAX_SPRAY=180, MAX_JETS=12, SEGMENTS=24, SIDES=8;
type Opening={x:number;y:number;z:number;nx:number;ny:number;nz:number;key:number;floor:boolean};
type Outlet={holes:Opening[];x:number;y:number;z:number;vx:number;vy:number;vz:number;rate:number;radius:number;age:number;packetTime:number;pending:number};
type Drop={x:number;y:number;z:number;vx:number;vy:number;vz:number;volume:number;radius:number;life:number;
  stream?:number; born?:number; width?:number; thick?:number; tx?:number; tz?:number};
type Wave={x:number;y:number;z:number;age:number;size:number;angle:number};
type WettedCell=[index:number,volume:number,bed:number,momentumX?:number,momentumZ?:number];

// A joined fan of shallow facets per wet cell. Adjacent fans share the same edge height.
class PoolSurface extends THREE.Mesh<THREE.BufferGeometry,THREE.MeshPhongMaterial> {
  count=0;
  readonly positions=new Float32Array(GRID*GRID*9*3);
  readonly colors=new Float32Array(this.positions.length);
  constructor(){
    const geo=new THREE.BufferGeometry(), indices:number[]=[];
    for(let i=0;i<GRID*GRID;i++)for(let j=0;j<8;j++)indices.push(i*9,i*9+1+(j+1)%8,i*9+1+j);
    geo.setIndex(indices);geo.setDrawRange(0,0);
    super(geo,new THREE.MeshPhongMaterial({vertexColors:true,color:0xffffff,specular:0x9fcac4,shininess:62,transparent:true,opacity:.87,depthWrite:false}));
    geo.setAttribute('position',new THREE.BufferAttribute(this.positions,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color',new THREE.BufferAttribute(this.colors,3).setUsage(THREE.DynamicDrawUsage));
    const normals=new Float32Array(this.positions.length);
    for(let p=1;p<normals.length;p+=3)normals[p]=1;
    geo.setAttribute('normal',new THREE.BufferAttribute(normals,3));this.frustumCulled=false;
  }
  finish(count:number){
    this.count=count;this.geometry.setDrawRange(0,count*24);
    for(const name of ['color','position']){
      const attr=this.geometry.getAttribute(name) as THREE.BufferAttribute;
      attr.clearUpdateRanges();if(count)attr.addUpdateRange(0,count*27);attr.needsUpdate=true;
    }
  }
}

export interface WaterCheckpoint {
  version: 1;
  volume: number; drained: boolean; elapsed: number; scanTime: number; poolTime: number;
  absent: number[];
  outlets: (Omit<Outlet,'holes'> & {holes:number[]})[];
  drops: Drop[]; spray: Drop[];
  ground: WettedCell[]; waves?:Wave[]; trailEnds?:Drop[];
}

// Cell probes use integer voxel coordinates local to the tank. Connectivity is face/edge-local.
const offsetKey=(x:number,y:number,z:number)=>x+16+(z+16)*32+(y+1)*1024;
const inside=(x:number,z:number)=>(x+.5)**2+(z+.5)**2 <= (RADIUS/CELL)**2;
const cardinal = [[1,0],[-1,0],[0,1],[0,-1]];
const perimeter = [[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];

export class WaterTank {
  private readonly root=new THREE.Group();
  private readonly probes:Opening[]=[];
  private readonly floorCount:number;
  private readonly area:number;
  private volume:number;
  private readonly fill:THREE.Mesh;
  private readonly sheets:PoolSurface;
  private readonly droplets:THREE.InstancedMesh;
  private readonly foam:THREE.InstancedMesh;
  private readonly jets:THREE.Mesh;
  private readonly ripples:THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>&{count:number};
  private readonly foamPositions=new Float32Array(48*16*6*3);
  private readonly foamColors=new Float32Array(this.foamPositions.length);
  private readonly waves:Wave[]=[];
  private readonly trailEnds=new Map<number,Drop>();
  private readonly jetPositions=new Float32Array(MAX_JETS*(SEGMENTS+1)*SIDES*3);
  private readonly jetColors=new Float32Array(this.jetPositions.length);
  private readonly temp=new THREE.Object3D();
  private readonly tint=new THREE.Color();
  private readonly velocity=new THREE.Vector3();
  private readonly up=new THREE.Vector3(0,1,0);
  private readonly drops:Drop[]=[];
  private readonly spray:Drop[]=[];
  private readonly pool=new Float64Array(GRID*GRID);
  private readonly poolSlot=new Int32Array(GRID*GRID).fill(-1);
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
  private poolTime=0;
  private elapsed=0;

  constructor(private readonly world:VoxelWorld,private readonly scene:THREE.Scene,private readonly cx:number,private readonly cz:number) {
    this.root.name='Waiver Bay water supply';
    this.poolOriginX=cx-GRID*POOL_STEP/2;
    this.poolOriginZ=cz-GRID*POOL_STEP/2;
    this.bed.fill(NaN);
    const tank='water-tower';
    let floorCells=0,insideCells=0;
    for(let iz=-9;iz<9;iz++) for(let ix=-9;ix<9;ix++) {
      if(!inside(ix,iz)) continue;
      const x=cx+ix*CELL,z=cz+iz*CELL;
      world.box(x,FLOOR-CELL,z,x+CELL,FLOOR,z+CELL,0x874e3c,'metal',tank);
      this.probes.push({x:x+.125,y:FLOOR-.125,z:z+.125,nx:0,ny:-1,nz:0,key:offsetKey(ix,-1,iz),floor:true});
      floorCells++;
      const outer=cardinal.filter(([dx,dz])=>!inside(ix+dx,iz+dz));
      if(!outer.length){insideCells++;continue;}
      const sx=outer.reduce((v,[dx])=>v+dx,0),sz=outer.reduce((v,[,dz])=>v+dz,0),len=Math.hypot(sx,sz);
      for(let iy=0;iy<10;iy++) {
        const y=FLOOR+iy*CELL;
        const gauge=iz>3 && ix>=3 && ix<=4 && iy>=1 && iy<=8;
        const color=gauge ? 0xaddbd5 : iy===2||iy===8 ? 0x805746 : 0xab674b;
        world.box(x,y,z,x+CELL,y+CELL,z+CELL,color,gauge?'glass':'metal',tank);
        this.probes.push({x:x+.125,y:y+.125,z:z+.125,nx:sx/len,ny:0,nz:sz/len,key:offsetKey(ix,iy,iz),floor:false});
      }
    }
    this.floorCount=floorCells;
    this.area=insideCells*CELL*CELL;
    this.volume=this.area*(FULL-FLOOR);
    // The sloping metal roof and legs remain ordinary damageable town voxels.
    for(const [y,r,color] of [[9.5,2.5,0x736b57],[9.75,2,0x808674],[10,1.5,0x899080],[10.25,.75,0x909687]]) {
      for(let iz=-r;iz<r;iz+=CELL) {
        const span=Math.max(CELL,Math.round(Math.sqrt(Math.max(0,r*r-(iz+.125)**2))*4)/4);
        world.box(cx-span,y,cz+iz,cx+span,y+CELL,cz+iz+CELL,color,'metal',tank);
      }
    }
    this.fill=new THREE.Mesh(new THREE.CylinderGeometry(2.00,2.00,1,40),new THREE.MeshPhongMaterial({color:0x39969c,emissive:0x083031,shininess:90,transparent:true,opacity:.87,depthWrite:false}));
    this.fill.name='Reservoir waterline';
    this.fill.renderOrder=1;
    this.root.add(this.fill);

    this.sheets=new PoolSurface();this.root.add(this.sheets);
    this.sheets.name='Spreading surface water';this.sheets.receiveShadow=true;
    this.droplets=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshPhongMaterial({color:0x6cc8ce,shininess:100,transparent:true,opacity:.83,depthWrite:false}),MAX_DROPS);
    this.foam=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xc0ede4,transparent:true,opacity:.82,depthWrite:false}),MAX_SPRAY);
    this.droplets.name='Airborne water';this.foam.name='Splash spray';
    const rings=new THREE.BufferGeometry();
    rings.setAttribute('position',new THREE.BufferAttribute(this.foamPositions,3).setUsage(THREE.DynamicDrawUsage));
    rings.setAttribute('color',new THREE.BufferAttribute(this.foamColors,3).setUsage(THREE.DynamicDrawUsage));rings.setDrawRange(0,0);
    this.ripples=Object.assign(new THREE.Mesh(rings,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,side:THREE.DoubleSide,opacity:.62,depthWrite:false})),{count:0});
    this.ripples.name='Impact foam and ripples';this.ripples.renderOrder=3;this.ripples.frustumCulled=false;this.root.add(this.ripples);
    for(const mesh of [this.droplets,this.foam]) {
      mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.root.add(mesh);
    }
    const jetGeometry=new THREE.BufferGeometry(),indices:number[]=[];
    for(let stream=0;stream<MAX_JETS;stream++) for(let row=0;row<SEGMENTS;row++) for(let side=0;side<SIDES;side++) {
      const a=(stream*(SEGMENTS+1)+row)*SIDES+side,b=(stream*(SEGMENTS+1)+row)*SIDES+(side+1)%SIDES;
      indices.push(a,b,b+SIDES,a,b+SIDES,a+SIDES);
    }
    jetGeometry.setIndex(indices);
    jetGeometry.setAttribute('position',new THREE.BufferAttribute(this.jetPositions,3).setUsage(THREE.DynamicDrawUsage));
    jetGeometry.setAttribute('color',new THREE.BufferAttribute(this.jetColors,3).setUsage(THREE.DynamicDrawUsage));
    jetGeometry.setDrawRange(0,0);
    this.jets=new THREE.Mesh(jetGeometry,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.73,depthWrite:false}));
    this.jets.name='Water escaping through tank breaches';this.jets.frustumCulled=false;
    this.root.add(this.jets);this.scene.add(this.root);this.drawFill();
  }

  private drawFill() {
    const height=this.volume/this.area;
    this.fill.visible=height>.008 && !this.drained;
    this.fill.position.set(this.cx,FLOOR+height/2,this.cz);this.fill.scale.y=height;
  }

  private scanShell() {
    const missing=new Map<number,Opening>();let missingFloor=0;
    for(const hole of this.probes) if(!this.world.solidAt(hole.x,hole.y,hole.z)) {
      missing.set(hole.key,hole);if(hole.floor)missingFloor++;
    }
    if(missingFloor>this.floorCount*.77) {
      this.emptyPackets();
      // Once most of the base has detached, release the reservoir in a single falling volume.
      const layers=Math.max(1,Math.ceil(this.volume/this.area/.28)),columns=12;
      for(let i=0;i<columns;i++)for(let j=0;j<layers;j++) {
        const angle=i*2.39996,r=1.72*Math.sqrt((i+.5)/columns),co=Math.cos(angle),si=Math.sin(angle);
        const y=FLOOR+(j+.5)/layers*this.volume/this.area;
        this.addDrop(this.cx+co*r,y,this.cz+si*r,co*(.6+r*.30),-.45,si*(.6+r*.30),this.volume/(columns*layers),
          {stream:-200-i,born:this.elapsed-(layers-1-j)*.034,width:.56,thick:.39,tx:-si,tz:co});
      }
      this.drained=true;this.volume=0;this.outlets=[];this.drawFill();return;
    }
    if(this.absent.size===missing.size && [...missing.keys()].every(k=>this.absent.has(k))) return;
    this.absent=new Set(missing.keys());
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
    for(const hole of out.holes) {
      const base=hole.floor?FLOOR:hole.y-.125, head=level-base;
      if(head<=.006)continue;
      const wet=hole.floor?1:Math.min(1,head/CELL);
      const flow=.073*wet*Math.sqrt(2*G*Math.max(.002,head-.125*wet));
      rate+=flow;x+=hole.x*flow;y+=(hole.floor?FLOOR-.14:base+.125*wet)*flow;z+=hole.z*flow;
      nx+=hole.nx*flow;ny+=hole.ny*flow;nz+=hole.nz*flow;
    }
    out.rate=rate;if(!rate){out.age=0;return;}
    x/=rate;y/=rate;z/=rate;
    // Always originate at an open, submerged cell, including irregular L-shaped holes.
    let nearest:Opening|undefined,dist=Infinity;
    for(const h of out.holes) {
      if(!h.floor && h.y-.125>=level-.006)continue;
      const d=(x-h.x)**2+(y-h.y)**2+(z-h.z)**2;
      if(d<dist){dist=d;nearest=h;}
    }
    const origin=nearest!;
    const norm=Math.hypot(nx,ny,nz)||1;
    nx/=norm;ny/=norm;nz/=norm;
    if(Math.hypot(nx,nz)<.05 && !origin.floor){nx=origin.nx;nz=origin.nz;}
    out.x=origin.x+origin.nx*.19;out.z=origin.z+origin.nz*.19;
    out.y=origin.floor?FLOOR-.28:Math.min(level-.01,Math.max(origin.y-.115,Math.min(origin.y+.09,y)));
    const speed=Math.max(.42,Math.sqrt(2*G*Math.max(.02,level-out.y))*.69);
    out.vx=nx*speed;out.vy=ny*speed-.18;out.vz=nz*speed;
    out.radius=Math.min(1.12,Math.max(.075,Math.sqrt(rate/(Math.PI*speed))*1.28));
    const lateral=Math.hypot(nx,nz),tx=lateral>.05?nz/lateral:1,tz=lateral>.05?-nx/lateral:0;
    let left=Infinity,right=-Infinity;
    for(const h of out.holes) if(h.floor||h.y-.125<level) {
      const v=(h.x-origin.x)*tx+(h.z-origin.z)*tz;left=Math.min(left,v);right=Math.max(right,v);
    }
    const width=Math.max(out.radius,Math.min(.92,(right-left+CELL)*.57));
    this.sections.set(out.holes[0].key,{width,thick:Math.max(.042,out.radius*out.radius/width*.86),tx,tz});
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
    this.drops.push({x,y,z,vx,vy,vz,volume,radius:Math.max(.043,Math.min(.49,Math.cbrt(volume)*.45)),life:5,...shape});
  }

  private terrain(x:number,z:number,near:number) {
    let h=Math.max(0,Math.round(near/CELL)*CELL);
    const limit=h+1.0;
    while(this.world.solidAt(x,h+.09,z)){h+=CELL;if(h>limit)return Infinity;}
    while(h>0 && !this.world.solidAt(x,h-.08,z))h-=CELL;
    return h;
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
    for(const offset of [0,1,-1,GRID,-GRID,-GRID-1,-GRID+1,GRID-1,GRID+1]) {
      const next=central+offset;if(next<0||next>=this.pool.length) continue;
      const px=this.gridX(next),pz=this.gridZ(next);
      if(this.blockedBetween(x,z,px,pz,y+.06))continue;
      const floor=this.terrain(px,pz,y);
      if(Number.isFinite(floor)){index=next;height=floor;break;}
    }
    if(!Number.isFinite(height)){
      height=Math.max(0,Math.floor(y/CELL)*CELL);
      // Falling rubble can close a tiny pocket between substeps. Displace water to the
      // newly exposed top of that column instead of leaving it inside opaque voxels.
      while(this.world.solidAt(this.gridX(index),height+.07,this.gridZ(index)))height+=CELL;
    }
    this.bed[index]=height;this.pool[index]+=d.volume;this.wet.add(index);
    if(d.stream!==undefined){
      this.trailEnds.delete(d.stream);
      if(this.trailEnds.size>=64)this.trailEnds.delete(this.trailEnds.keys().next().value!);
      this.trailEnds.set(d.stream,{...d,x,y:Math.max(height+.036,y-.05),z,life:.23,volume:0});
    }
    this.momentumX[index]+=THREE.MathUtils.clamp(d.vx,-4,4)*d.volume*.66;
    this.momentumZ[index]+=THREE.MathUtils.clamp(d.vz,-4,4)*d.volume*.66;
    const recent=this.waves.some(w=>w.age<.19&&Math.hypot(w.x-x,w.z-z)<.6);
    if(!recent && this.waves.length<48)this.waves.push({x,y:height+.045,z,age:0,size:Math.min(.85,.32+d.radius*1.7),angle:Math.atan2(d.vx,d.vz)});
    const sprayCount=Math.min(7,1+Math.floor(d.radius*13));
    for(let i=0;i<sprayCount && this.spray.length<MAX_SPRAY;i++) {
      const angle=Math.random()*Math.PI*2,speed=1+Math.random()*2.6;
      this.spray.push({x,y:Math.max(height,y)+.07,z,vx:Math.cos(angle)*speed,vy:1.2+Math.random()*2.7,vz:Math.sin(angle)*speed,radius:.035+Math.random()*.05,life:.26+Math.random()*.31,volume:0});
    }
  }

  private moveDrops(dt:number) {
    for(let i=this.drops.length-1;i>=0;i--) {
      const d=this.drops[i];d.vy-=G*dt;d.life-=dt;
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
          this.land(d,d.x,Math.max(.025,d.y),d.z);this.drops[i]=this.drops[this.drops.length-1];this.drops.pop();break;
        }
        if(this.world.solidAt(d.x,y,d.z))d.vy=0;
        else d.y=y;
      }
    }
    for(let i=this.spray.length-1;i>=0;i--) {
      const s=this.spray[i];s.life-=dt;s.vy-=G*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
      if(s.life<=0 || s.y<.05 || this.world.solidAt(s.x,s.y,s.z)){this.spray[i]=this.spray[this.spray.length-1];this.spray.pop();}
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
        this.pool[i]=0;this.momentumX[i]=this.momentumZ[i]=0;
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
    this.drawPool();
  }

  private drawPool() {
    let count=0;this.poolSlot.fill(-1);
    for(const i of this.wet) {
      const depth=this.pool[i]/POOL_AREA;
      if(depth<.001)continue;
      const cx=this.gridX(i),cz=this.gridZ(i),bed=this.bed[i],level=bed+depth;
      const value=(x:number,z:number)=>{
        const idx=i+x+z*GRID;
        if((i%GRID)+x<0 || (i%GRID)+x>=GRID || idx<0||idx>=this.pool.length||this.pool[idx]<.001*POOL_AREA||Math.abs(this.bed[idx]-bed)>.26)return 0;
        return this.bed[idx]+this.pool[idx]/POOL_AREA+.001;
      };
      const write=(node:number,x:number,z:number,y:number,edge:number)=>{
        const at=(count*9+node)*3,a=this.sheets.positions,c=this.sheets.colors;
        const speed=Math.min(1,Math.hypot(this.momentumX[i],this.momentumZ[i])/Math.max(.001,this.pool[i]));
        const wave=Math.sin(x*2.4+z*3.5-this.elapsed*4.8)*(.002+.004*speed);
        a[at]=x;a[at+1]=Math.max(bed+.002,y+wave)+.027;a[at+2]=z;
        const shallows=1/(1+depth*4.8), glint=.015*Math.sin(x*1.8+z*.75-this.elapsed*.8)+.017*speed;
        c[at]=.045+.065*shallows+edge*.018+glint;c[at+1]=.235+.155*shallows+edge*.035+glint;c[at+2]=.278+.116*shallows+edge*.028+glint;
      };
      write(0,cx,cz,level,0);
      for(let k=0;k<8;k++) {
        const [dx,dz]=perimeter[k],adjacentX=dx?value(dx,0):0,adjacentZ=dz?value(0,dz):0,across=dx&&dz?value(dx,dz):0;
        const neighbors=Number(!!adjacentX)+Number(!!adjacentZ)+Number(!!across);
        const avg=(level+adjacentX+adjacentZ+across)/(1+neighbors);
        const extent=neighbors?1:Math.min(1,Math.sqrt(depth/.016))*(dx&&dz?.65:.90);
        const shoreline=dx&&dz ? neighbors<3 : !neighbors;
        const y=shoreline?bed+Math.max(.002,(avg-bed)*(neighbors?.64:.16)):avg;
        write(k+1,cx+dx*POOL_STEP*.5*extent,cz+dz*POOL_STEP*.5*extent,y,shoreline?1:0);
      }
      this.poolSlot[i]=count++;
    }
    this.sheets.finish(count);
  }

  private drawDrops(list:Drop[],mesh:THREE.InstancedMesh,isSpray:boolean) {
    list.forEach((d,i)=>{
      this.velocity.set(d.vx,d.vy,d.vz);const speed=this.velocity.length();
      this.temp.position.set(d.x,d.y,d.z);
      this.temp.quaternion.setFromUnitVectors(this.up,this.velocity.multiplyScalar(1/Math.max(.01,speed)));
      const r=d.radius*(isSpray?Math.min(1,d.life*6):d.stream===undefined?1:.15);
      const edge=isSpray&&d.stream!==undefined;
      this.temp.scale.set(r,r*(1+Math.min(edge?4.5:2.5,speed*(edge?.38:.15))),r);this.temp.updateMatrix();mesh.setMatrixAt(i,this.temp.matrix);
      if(isSpray){this.tint.setHex(edge?0x98c9c6:0xffffff);mesh.setColorAt(i,this.tint);}
    });
    mesh.count=list.length;mesh.instanceMatrix.needsUpdate=true;if(isSpray&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }

  private drawJets() {
    // Air parcels are the control points of each ribbon. The tail keeps falling after
    // a breach dries up, and the visible path bends against the same walls as the water.
    type Node=Pick<Drop,'x'|'y'|'z'|'vx'|'vy'|'vz'|'born'|'width'|'thick'|'tx'|'tz'|'radius'>;
    const streams=new Map<number,Node[]>();
    for(const d of this.drops)if(d.stream!==undefined){
      let trail=streams.get(d.stream);if(!trail){trail=[];streams.set(d.stream,trail);}trail.push(d);
    }
    for(const o of this.outlets)if(o.rate>.006 && o.age>0){
      const key=o.holes[0].key,trail=streams.get(key);
      if(trail)trail.push({x:o.x,y:o.y,z:o.z,vx:o.vx,vy:o.vy,vz:o.vz,radius:o.radius,born:this.elapsed+.0001,...this.sections.get(key)});
    }
    for(const [key,end] of this.trailEnds)streams.get(key)?.push(end);
    const strong=[...streams.values()].filter(trail=>trail.length>1).sort((a,b)=>(b[0].width??b[0].radius)*b.length-(a[0].width??a[0].radius)*a.length).slice(0,MAX_JETS);
    strong.forEach((trail,i)=>{
      trail.sort((a,b)=>(b.born??0)-(a.born??0));
      for(let row=0;row<=SEGMENTS;row++) {
        const at=row/SEGMENTS*(trail.length-1),a=trail[Math.floor(at)],b=trail[Math.min(trail.length-1,Math.floor(at)+1)],f=at-Math.floor(at);
        const mix=(start:number,end:number)=>start+(end-start)*f;
        const x=mix(a.x,b.x),y=mix(a.y,b.y),z=mix(a.z,b.z),vx=mix(a.vx,b.vx),vy=mix(a.vy,b.vy),vz=mix(a.vz,b.vz);
        const nx=a.tx??1,nz=a.tz??0,speed=Math.max(.01,Math.hypot(vx,vy,vz));
        const bx=vy*nz/speed,by=(vz*nx-vx*nz)/speed,bz=-vy*nx/speed;
        const time=this.elapsed-mix(a.born??this.elapsed,b.born??this.elapsed);
        const width=mix(a.width??a.radius,b.width??b.radius)*(1+Math.min(.22,time*.16));
        const thick=mix(a.thick??a.radius,b.thick??b.radius)/(1+Math.min(1.1,time*.75));
        for(let side=0;side<SIDES;side++) {
          const idx=((i*(SEGMENTS+1)+row)*SIDES+side)*3;
          const angle=side/SIDES*2*Math.PI,rill=Math.sin(time*13-this.elapsed*5+side*.86);
          const edgeFlutter=Math.min(.16,Math.max(0,time-.34)*.22)*Math.sin(row*.95-this.elapsed*8+side*.48);
          const cc=Math.cos(angle)*width*(.98+.025*rill+edgeFlutter),ss=Math.sin(angle)*thick*(.95+.065*rill);
          let ox=nx*cc+bx*ss,oy=by*ss,oz=nz*cc+bz*ss;
          for(let retry=0;retry<4 && this.world.solidAt(x+ox,y+oy,z+oz);retry++){ox*=.4;oy*=.4;oz*=.4;}
          this.jetPositions[idx]=x+ox;this.jetPositions[idx+1]=Math.max(.035,y+oy);this.jetPositions[idx+2]=z+oz;
          const glint=Math.pow(Math.max(0,Math.cos(angle-.9+.32*Math.sin(time*13+this.elapsed*3))),4), ripple=.5+.5*rill;
          this.jetColors[idx]=.035+.31*glint+.035*ripple;this.jetColors[idx+1]=.25+.32*glint+.080*ripple;this.jetColors[idx+2]=.32+.32*glint+.078*ripple;
        }
      }
    });
    this.jets.geometry.setDrawRange(0,strong.length*SEGMENTS*SIDES*6);
    this.jets.geometry.attributes.position.needsUpdate=true;this.jets.geometry.attributes.color.needsUpdate=true;
  }

  private surfaceAt(x:number,z:number){
    const slot=this.poolSlot[this.gridIndex(x,z)];if(slot<0)return NaN;
    const p=this.sheets.positions,c=slot*27,fx=x-p[c],fz=z-p[c+2];
    for(let s=0;s<8;s++) {
      const a=c+(s+1)*3,b=c+((s+1)%8+1)*3,ax=p[a]-p[c],az=p[a+2]-p[c+2],bx=p[b]-p[c],bz=p[b+2]-p[c+2];
      const det=ax*bz-az*bx;if(Math.abs(det)<1e-8)continue;
      const u=(fx*bz-fz*bx)/det,v=(ax*fz-az*fx)/det;
      if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)return p[c+1]+(p[a+1]-p[c+1])*u+(p[b+1]-p[c+1])*v;
    }
    return NaN;
  }

  private drawWaves(dt:number){
    let vertices=0;
    for(let i=this.waves.length-1;i>=0;i--){
      const w=this.waves[i];w.age+=dt;
      if(w.age>=.95){this.waves.splice(i,1);continue;}
      const size=w.size*(.19+w.age*1.26);
      let previous:[number,number,number,number,number,number]|undefined;
      for(let seg=0;seg<=16;seg++){
        const a=w.angle+seg/16*1.60*Math.PI,dx=Math.cos(a)*size, dz=Math.sin(a)*size*.83;
        const ox=w.x+dx,oz=w.z+dz,ix=w.x+dx*.86,iz=w.z+dz*.86;
        const outer=this.surfaceAt(ox,oz),inner=this.surfaceAt(ix,iz);
        if(!Number.isFinite(outer)||!Number.isFinite(inner)){previous=undefined;continue;}
        const cur:[number,number,number,number,number,number]=[ox,outer+.012,oz,ix,inner+.012,iz];
        if(previous){
          for(const [point,offset] of [[previous,0],[cur,0],[cur,3],[previous,0],[cur,3],[previous,3]] as const){
            const at=vertices++*3;this.foamPositions[at]=point[offset];this.foamPositions[at+1]=point[offset+1];this.foamPositions[at+2]=point[offset+2];
            this.foamColors[at]=.68-.49*w.age;this.foamColors[at+1]=.94-.43*w.age;this.foamColors[at+2]=.91-.40*w.age;
          }
        }
        previous=cur;
      }
    }
    this.ripples.count=this.waves.length;this.ripples.geometry.setDrawRange(0,vertices);
    for(const name of ['position','color']){
      const attr=this.ripples.geometry.getAttribute(name) as THREE.BufferAttribute;
      attr.clearUpdateRanges();if(vertices)attr.addUpdateRange(0,vertices*3);attr.needsUpdate=true;
    }
  }

  update(dt:number) {
    this.elapsed+=dt;
    for(const [key,end] of this.trailEnds){end.life-=dt;if(end.life<=0)this.trailEnds.delete(key);}
    if(!this.drained && this.volume>0) {
      this.scanTime-=dt;if(this.scanTime<=0){this.scanTime=.10;this.scanShell();}
      if(this.outlets.length)this.release(dt);
    }
    if(this.drops.length||this.spray.length||this.foam.count||this.droplets.count) {
      this.moveDrops(dt);this.drawDrops(this.drops,this.droplets,false);this.drawDrops(this.spray,this.foam,true);
    }
    if(this.drops.length||this.outlets.length||this.jets.geometry.drawRange.count)this.drawJets();
    if(this.wet.size){this.poolTime+=dt;if(this.poolTime>=.09){this.poolTime=0;this.spread();}}
    if(this.waves.length||this.ripples.count)this.drawWaves(dt);
  }

  captureCheckpoint(): WaterCheckpoint {
    return {
      version:1,volume:this.volume,drained:this.drained,elapsed:this.elapsed,scanTime:this.scanTime,poolTime:this.poolTime,
      absent:[...this.absent],outlets:this.outlets.map(o=>({...o,holes:o.holes.map(h=>h.key)})),
      drops:this.drops.map(d=>({...d})),spray:this.spray.map(d=>({...d})),
      ground:[...this.wet].map(i=>[i,this.pool[i],this.bed[i],this.momentumX[i],this.momentumZ[i]]),
      waves:this.waves.map(w=>({...w})),trailEnds:[...this.trailEnds.values()].map(d=>({...d})),
    };
  }

  restoreCheckpoint(saved: WaterCheckpoint) {
    const invalid=()=>{throw new Error('The water checkpoint is incompatible or damaged.');};
    const openings=new Map(this.probes.map(h=>[h.key,h]));
    if(saved?.version!==1 || ![saved.volume,saved.elapsed,saved.scanTime,saved.poolTime].every(Number.isFinite) ||
       saved.volume<0 || saved.volume>this.area*(FULL-FLOOR)+.001 || typeof saved.drained!=='boolean' ||
       !Array.isArray(saved.absent) || saved.absent.length>this.probes.length || !saved.absent.every(k=>openings.has(k)) ||
       !Array.isArray(saved.outlets) || saved.outlets.length>this.probes.length ||
       !Array.isArray(saved.drops) || saved.drops.length>MAX_DROPS || !Array.isArray(saved.spray) || saved.spray.length>MAX_SPRAY ||
       !Array.isArray(saved.ground) || saved.ground.length>this.pool.length ||
       (saved.waves!==undefined&&(!Array.isArray(saved.waves)||saved.waves.length>48)) ||
       (saved.trailEnds!==undefined&&(!Array.isArray(saved.trailEnds)||saved.trailEnds.length>64)))invalid();
    const outlets=saved.outlets.map(o=>{
      if(!o || ![o.x,o.y,o.z,o.vx,o.vy,o.vz,o.rate,o.radius,o.age,o.packetTime,o.pending].every(Number.isFinite) ||
         !Array.isArray(o.holes) || !o.holes.length || o.holes.length>this.probes.length || !o.holes.every(k=>openings.has(k)) || o.pending<0 || o.radius<0)invalid();
      return {...o,holes:o.holes.map(k=>openings.get(k)!)};
    });
    for(const d of [...saved.drops,...saved.spray,...(saved.trailEnds??[])])if(!d||![d.x,d.y,d.z,d.vx,d.vy,d.vz,d.volume,d.radius,d.life].every(Number.isFinite)||
      d.volume<0||d.radius<0||[d.born,d.width,d.thick,d.tx,d.tz].some(v=>v!==undefined&&!Number.isFinite(v))||(d.stream!==undefined&&!Number.isInteger(d.stream)))invalid();
    for(const w of saved.waves??[])if(!w||![w.x,w.y,w.z,w.age,w.size,w.angle].every(Number.isFinite)||w.size<=0||w.age<0)invalid();
    for(const [i,volume,bed,px=0,pz=0] of saved.ground)if(!Number.isInteger(i)||i<0||i>=this.pool.length||!Number.isFinite(volume)||volume<0||![bed,px,pz].every(Number.isFinite))invalid();
    this.volume=saved.volume;this.drained=saved.drained;this.elapsed=saved.elapsed;this.scanTime=saved.scanTime;this.poolTime=saved.poolTime;
    this.outlets=outlets;this.absent=new Set(saved.absent);
    this.sections.clear();for(const o of outlets)this.calculateFlow({...o},FLOOR+this.volume/this.area);
    this.drops.length=0;this.drops.push(...saved.drops.map(d=>({...d})));
    this.spray.length=0;this.spray.push(...saved.spray.map(d=>({...d})));
    this.waves.length=0;this.waves.push(...(saved.waves??[]).map(w=>({...w})));
    this.trailEnds.clear();for(const d of saved.trailEnds??[])if(d.stream!==undefined)this.trailEnds.set(d.stream,{...d});
    this.wet.clear();this.wetChanges.clear();this.pool.fill(0);this.bed.fill(NaN);this.delta.fill(0);
    this.momentumX.fill(0);this.momentumZ.fill(0);
    for(const [i,volume,bed,px=0,pz=0] of saved.ground){this.wet.add(i);this.pool[i]=volume;this.bed[i]=bed;this.momentumX[i]=px;this.momentumZ[i]=pz;}
    this.drawFill();this.drawDrops(this.drops,this.droplets,false);this.drawDrops(this.spray,this.foam,true);this.drawPool();this.drawJets();this.drawWaves(0);
  }

  dispose() {
    this.scene.remove(this.root);
    for(const mesh of [this.fill,this.sheets,this.droplets,this.foam,this.jets,this.ripples]) {
      mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();if(mesh instanceof THREE.InstancedMesh)mesh.dispose();
    }
  }
}
