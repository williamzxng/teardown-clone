import * as THREE from 'three';
import { VoxelWorld } from './voxel';

const CELL=.25, FLOOR=7, FULL=9.34, RADIUS=2.25, G=9.8;
const POOL_STEP=.65, POOL_AREA=POOL_STEP*POOL_STEP, GRID=65;
const MAX_DROPS=440, MAX_SPRAY=180, MAX_JETS=12, SEGMENTS=24, SIDES=8;
type Opening={x:number;y:number;z:number;nx:number;ny:number;nz:number;key:number;floor:boolean};
type Outlet={holes:Opening[];x:number;y:number;z:number;vx:number;vy:number;vz:number;rate:number;radius:number;age:number;packetTime:number;pending:number};
type Drop={x:number;y:number;z:number;vx:number;vy:number;vz:number;volume:number;radius:number;life:number};

export interface WaterCheckpoint {
  version: 1;
  volume: number; drained: boolean; elapsed: number; scanTime: number; poolTime: number;
  absent: number[];
  outlets: (Omit<Outlet,'holes'> & {holes:number[]})[];
  drops: Drop[]; spray: Drop[];
  ground: [index:number,volume:number,bed:number][];
}

// Cell probes use integer voxel coordinates local to the tank. Connectivity is face/edge-local.
const offsetKey=(x:number,y:number,z:number)=>x+16+(z+16)*32+(y+1)*1024;
const inside=(x:number,z:number)=>(x+.5)**2+(z+.5)**2 <= (RADIUS/CELL)**2;
const cardinal = [[1,0],[-1,0],[0,1],[0,-1]];

export class WaterTank {
  private readonly root=new THREE.Group();
  private readonly probes:Opening[]=[];
  private readonly floorCount:number;
  private readonly area:number;
  private volume:number;
  private readonly fill:THREE.Mesh;
  private readonly sheets:THREE.InstancedMesh;
  private readonly droplets:THREE.InstancedMesh;
  private readonly foam:THREE.InstancedMesh;
  private readonly jets:THREE.Mesh;
  private readonly jetPositions=new Float32Array(MAX_JETS*(SEGMENTS+1)*SIDES*3);
  private readonly jetColors=new Float32Array(this.jetPositions.length);
  private readonly temp=new THREE.Object3D();
  private readonly tint=new THREE.Color();
  private readonly velocity=new THREE.Vector3();
  private readonly up=new THREE.Vector3(0,1,0);
  private readonly drops:Drop[]=[];
  private readonly spray:Drop[]=[];
  private readonly pool=new Float64Array(GRID*GRID);
  private readonly bed=new Float32Array(GRID*GRID);
  private readonly delta=new Float64Array(GRID*GRID);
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

    const water=new THREE.MeshPhongMaterial({color:0x52adb2,specular:0xc0ebe7,shininess:85,transparent:true,opacity:.84,depthWrite:false});
    this.sheets=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),water,GRID*GRID);
    this.sheets.name='Spreading surface water';this.sheets.receiveShadow=true;
    this.droplets=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshPhongMaterial({color:0x6cc8ce,shininess:100,transparent:true,opacity:.83,depthWrite:false}),MAX_DROPS);
    this.foam=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xc0ede4,transparent:true,opacity:.82,depthWrite:false}),MAX_SPRAY);
    this.droplets.name='Airborne water';this.foam.name='Splash spray';
    for(const mesh of [this.sheets,this.droplets,this.foam]) {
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
    this.jets=new THREE.Mesh(jetGeometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:.83,depthWrite:false}));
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
      const count=Math.max(1,Math.min(145,Math.ceil(this.volume/.12)));
      for(let i=0;i<count;i++) {
        const angle=i*2.39996, r=1.8*Math.sqrt((i+.5)/count);
        const y=FLOOR+Math.random()*this.volume/this.area;
        this.addDrop(this.cx+Math.cos(angle)*r,y,this.cz+Math.sin(angle)*r,Math.cos(angle)*(.6+Math.random()*2),-.45,Math.sin(angle)*(.6+Math.random()*2),this.volume/count);
      }
      this.drained=true;this.volume=0;this.outlets=[];this.drawFill();return;
    }
    if(this.absent.size===missing.size && [...missing.keys()].every(k=>this.absent.has(k))) return;
    this.absent=new Set(missing.keys());
    const previous=this.outlets;this.emptyPackets();this.outlets=[];
    // Cluster neighboring missing cells. Separated holes remain separate outlets.
    for(const seed of missing.values()) {
      missing.delete(seed.key);
      const cluster=[seed];
      for(let i=0;i<cluster.length;i++) for(let dy=-1;dy<=1;dy++) for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++) {
        if(Math.abs(dx)+Math.abs(dy)+Math.abs(dz)>2) continue;
        const k=cluster[i].key+dx+dz*32+dy*1024,neighbor=missing.get(k);
        if(!neighbor || neighbor.floor!==seed.floor)continue;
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
  }

  private emptyPackets() {
    for(const o of this.outlets) if(o.pending>0) {
      this.addDrop(o.x,o.y,o.z,o.vx,o.vy,o.vz,o.pending);o.pending=0;
    }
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
      const jitter=o.radius*.28;
      this.addDrop(o.x+(Math.random()-.5)*jitter,o.y,o.z+(Math.random()-.5)*jitter,o.vx+(Math.random()-.5)*jitter,o.vy,o.vz+(Math.random()-.5)*jitter,o.pending);
      o.pending=0;
    }
    if(this.volume<=0){this.emptyPackets();this.outlets=[];}
    this.drawFill();
  }

  private addDrop(x:number,y:number,z:number,vx:number,vy:number,vz:number,volume:number) {
    if(volume<=0)return;
    if(this.drops.length>=MAX_DROPS) {
      // Merge air parcels locally under intense discharges, retaining the entire water mass.
      let nearest=this.drops[0],dist=Infinity;
      for(const d of this.drops){const dd=(d.x-x)**2+(d.y-y)**2+(d.z-z)**2;if(dd<dist){dist=dd;nearest=d;}}
      nearest.volume+=volume;nearest.radius=Math.min(.49,Math.cbrt(nearest.volume)*.45);return;
    }
    this.drops.push({x,y,z,vx,vy,vz,volume,radius:Math.max(.043,Math.min(.49,Math.cbrt(volume)*.45)),life:5});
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

  private land(d:Drop,x:number,y:number,z:number) {
    // Choose a neighboring exposed surface when the parcel struck the side of a wall.
    const central=this.gridIndex(x,z);
    let index=central,height=Infinity;
    for(const offset of [0,1,-1,GRID,-GRID]) {
      const next=central+offset;if(next<0||next>=this.pool.length) continue;
      const floor=this.terrain(this.gridX(next),this.gridZ(next),y);
      if(Number.isFinite(floor)){index=next;height=floor;break;}
    }
    if(!Number.isFinite(height))height=Math.max(0,Math.floor(y/CELL)*CELL);
    this.bed[index]=height;this.pool[index]+=d.volume;this.wet.add(index);
    const sprayCount=Math.min(7,1+Math.floor(d.radius*13));
    for(let i=0;i<sprayCount && this.spray.length<MAX_SPRAY;i++) {
      const angle=Math.random()*Math.PI*2,speed=1+Math.random()*2.6;
      this.spray.push({x,y:Math.max(height,y)+.07,z,vx:Math.cos(angle)*speed,vy:1.2+Math.random()*2.7,vz:Math.sin(angle)*speed,radius:.035+Math.random()*.05,life:.26+Math.random()*.31,volume:0});
    }
  }

  private moveDrops(dt:number) {
    for(let i=this.drops.length-1;i>=0;i--) {
      const d=this.drops[i];d.vy-=G*dt;d.life-=dt;
      const dx=d.vx*dt,dy=d.vy*dt,dz=d.vz*dt;
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz))/.18));
      for(let j=0;j<n;j++) {
        const x=d.x+dx/n,y=d.y+dy/n,z=d.z+dz/n;
        if(y<=.035 || this.world.solidAt(x,y,z) || d.life<=0) {
          this.land(d,d.x,Math.max(.035,d.y),d.z);this.drops[i]=this.drops[this.drops.length-1];this.drops.pop();break;
        }
        d.x=x;d.y=y;d.z=z;
      }
    }
    for(let i=this.spray.length-1;i>=0;i--) {
      const s=this.spray[i];s.life-=dt;s.vy-=G*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
      if(s.life<=0 || s.y<.05){this.spray[i]=this.spray[this.spray.length-1];this.spray.pop();}
    }
  }

  private spread() {
    this.delta.fill(0);this.wetChanges.clear();
    for(const i of this.wet) {
      const oldBed=this.bed[i],ground=this.terrain(this.gridX(i),this.gridZ(i),oldBed);
      if(Number.isFinite(ground))this.bed[i]=ground;
      const depth=this.pool[i]/POOL_AREA,h=this.bed[i]+depth;
      if(depth<=.057)continue;
      const ix=i%GRID;
      for(const direction of [-1,1,-GRID,GRID]) {
        const next=i+direction;
        if(next<0||next>=this.pool.length || (direction===1 && ix===GRID-1) || (direction===-1 && ix===0))continue;
        let nb=this.bed[next];
        if(!this.wet.has(next)) nb=this.terrain(this.gridX(next),this.gridZ(next),this.bed[i]);
        if(!Number.isFinite(nb))continue;
        const spill=Math.min((depth-.046)*.15,(h-nb-this.pool[next]/POOL_AREA-.012)*.15)*POOL_AREA;
        if(spill<=.00008)continue;
        this.delta[i]-=spill;this.delta[next]+=spill;this.bed[next]=nb;this.wetChanges.add(next);
      }
    }
    for(const i of this.wetChanges)this.wet.add(i);
    for(const i of this.wet)this.pool[i]+=this.delta[i];
    this.drawPool();
  }

  private drawPool() {
    let count=0;
    for(const i of this.wet) {
      const depth=this.pool[i]/POOL_AREA;
      if(depth<.001)continue;
      const extent=POOL_STEP*Math.min(1.015,Math.sqrt(depth/.025));
      this.temp.position.set(this.gridX(i),this.bed[i]+.029+depth/2,this.gridZ(i));
      this.temp.quaternion.identity();this.temp.scale.set(extent,Math.max(.003,depth),extent);this.temp.updateMatrix();
      this.sheets.setMatrixAt(count,this.temp.matrix);
      this.tint.setRGB(.65+Math.min(.1,depth*.11),.83+Math.sin(i*.8)*.045,.89+Math.sin(i)*.035);
      this.sheets.setColorAt(count++,this.tint);
    }
    this.sheets.count=count;this.sheets.instanceMatrix.needsUpdate=true;
    if(this.sheets.instanceColor)this.sheets.instanceColor.needsUpdate=true;
  }

  private drawDrops(list:Drop[],mesh:THREE.InstancedMesh,isSpray:boolean) {
    list.forEach((d,i)=>{
      this.velocity.set(d.vx,d.vy,d.vz);const speed=this.velocity.length();
      this.temp.position.set(d.x,d.y,d.z);
      this.temp.quaternion.setFromUnitVectors(this.up,this.velocity.multiplyScalar(1/Math.max(.01,speed)));
      const r=d.radius*(isSpray?Math.min(1,d.life*6):1);
      this.temp.scale.set(r,r*(1+Math.min(2.2,speed*.12)),r);this.temp.updateMatrix();mesh.setMatrixAt(i,this.temp.matrix);
    });
    mesh.count=list.length;mesh.instanceMatrix.needsUpdate=true;
  }

  private drawJets() {
    const strong=this.outlets.filter(o=>o.rate>.018 && o.age>0).sort((a,b)=>b.rate-a.rate).slice(0,MAX_JETS);
    strong.forEach((o,i)=>{
      const duration=Math.min(o.age,1.6),step=duration/SEGMENTS;
      let hitTime=Infinity;
      const nx=Math.hypot(o.vx,o.vz)>.01 ? o.vz/Math.hypot(o.vx,o.vz) : 1;
      const nz=Math.hypot(o.vx,o.vz)>.01 ? -o.vx/Math.hypot(o.vx,o.vz) : 0;
      for(let row=0;row<=SEGMENTS;row++) {
        let t=Math.min(hitTime,row*step);
        const testY=o.y+o.vy*t-.5*G*t*t;
        if(hitTime===Infinity && row>0 && (testY<.035||this.world.solidAt(o.x+o.vx*t,testY,o.z+o.vz*t))) {hitTime=Math.max(0,(row-.45)*step);t=hitTime;}
        const x=o.x+o.vx*t,y=Math.max(.05,o.y+o.vy*t-.5*G*t*t),z=o.z+o.vz*t;
        const vy=o.vy-G*t,speed=Math.max(.01,Math.hypot(o.vx,vy,o.vz));
        const bx=vy*nz/speed,by=(o.vz*nx-o.vx*nz)/speed,bz=-vy*nx/speed;
        const radius=o.radius*(.93+.07*Math.sin(row*1.7-this.elapsed*19))*Math.sqrt(Math.max(.22,Math.hypot(o.vx,o.vy,o.vz)/speed));
        for(let side=0;side<SIDES;side++) {
          const idx=((i*(SEGMENTS+1)+row)*SIDES+side)*3;
          const a=side/SIDES*2*Math.PI,cc=Math.cos(a)*radius,ss=Math.sin(a)*radius;
          this.jetPositions[idx]=x+nx*cc+bx*ss;this.jetPositions[idx+1]=y+by*ss;this.jetPositions[idx+2]=z+nz*cc+bz*ss;
          const glint=.5+.5*Math.sin(side*1.26+row*.48-this.elapsed*8);
          this.jetColors[idx]=.07+.16*glint;this.jetColors[idx+1]=.42+.21*glint;this.jetColors[idx+2]=.52+.18*glint;
        }
      }
    });
    this.jets.geometry.setDrawRange(0,strong.length*SEGMENTS*SIDES*6);
    this.jets.geometry.attributes.position.needsUpdate=true;this.jets.geometry.attributes.color.needsUpdate=true;
  }

  update(dt:number) {
    this.elapsed+=dt;
    if(!this.drained && this.volume>0) {
      this.scanTime-=dt;if(this.scanTime<=0){this.scanTime=.10;this.scanShell();}
      if(this.outlets.length)this.release(dt);
    }
    if(this.drops.length||this.spray.length||this.foam.count||this.droplets.count) {
      this.moveDrops(dt);this.drawDrops(this.drops,this.droplets,false);this.drawDrops(this.spray,this.foam,true);
    }
    if(this.outlets.length||this.jets.geometry.drawRange.count)this.drawJets();
    if(this.wet.size){this.poolTime+=dt;if(this.poolTime>=.09){this.poolTime=0;this.spread();}}
  }

  captureCheckpoint(): WaterCheckpoint {
    return {
      version:1,volume:this.volume,drained:this.drained,elapsed:this.elapsed,scanTime:this.scanTime,poolTime:this.poolTime,
      absent:[...this.absent],outlets:this.outlets.map(o=>({...o,holes:o.holes.map(h=>h.key)})),
      drops:this.drops.map(d=>({...d})),spray:this.spray.map(d=>({...d})),
      ground:[...this.wet].map(i=>[i,this.pool[i],this.bed[i]]),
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
       !Array.isArray(saved.ground) || saved.ground.length>this.pool.length)invalid();
    const outlets=saved.outlets.map(o=>{
      if(!o || ![o.x,o.y,o.z,o.vx,o.vy,o.vz,o.rate,o.radius,o.age,o.packetTime,o.pending].every(Number.isFinite) ||
         !Array.isArray(o.holes) || o.holes.length>this.probes.length || !o.holes.every(k=>openings.has(k)))invalid();
      return {...o,holes:o.holes.map(k=>openings.get(k)!)};
    });
    for(const d of [...saved.drops,...saved.spray])if(!d||![d.x,d.y,d.z,d.vx,d.vy,d.vz,d.volume,d.radius,d.life].every(Number.isFinite))invalid();
    for(const [i,volume,bed] of saved.ground)if(!Number.isInteger(i)||i<0||i>=this.pool.length||!Number.isFinite(volume)||!Number.isFinite(bed))invalid();
    this.volume=saved.volume;this.drained=saved.drained;this.elapsed=saved.elapsed;this.scanTime=saved.scanTime;this.poolTime=saved.poolTime;
    this.outlets=outlets;this.absent=new Set(saved.absent);
    this.drops.length=0;this.drops.push(...saved.drops.map(d=>({...d})));
    this.spray.length=0;this.spray.push(...saved.spray.map(d=>({...d})));
    this.wet.clear();this.wetChanges.clear();this.pool.fill(0);this.bed.fill(NaN);this.delta.fill(0);
    for(const [i,volume,bed] of saved.ground){this.wet.add(i);this.pool[i]=volume;this.bed[i]=bed;}
    this.drawFill();this.drawDrops(this.drops,this.droplets,false);this.drawDrops(this.spray,this.foam,true);this.drawPool();this.drawJets();
  }

  dispose() {
    this.scene.remove(this.root);
    for(const mesh of [this.fill,this.sheets,this.droplets,this.foam,this.jets]) {
      mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();if(mesh instanceof THREE.InstancedMesh)mesh.dispose();
    }
  }
}
