import * as THREE from 'three';
import {SectionContact,respondToContact} from './section-contact';

export type MaterialKind = 'brick' | 'wood' | 'glass' | 'metal' | 'plaster' | 'stone' | 'foliage' | 'ceramic' | 'paper';
export interface Impact { velocity: THREE.Vector3; side?: number; }

export const VOXEL_SIZE = 0.25;
const SIZE = VOXEL_SIZE;
const CHUNK = 16;
// Each grid position fits in one exact JS integer. The town is less than 512 m across.
const Z_STEP = 4096;
const Y_STEP = Z_STEP * Z_STEP;
const ORIGIN = 2048;
const NEIGHBORS = [-Y_STEP, 1, -1, Z_STEP, -Z_STEP, Y_STEP];
const pack = (x: number, y: number, z: number) => (y + ORIGIN) * Y_STEP + (z + ORIGIN) * Z_STEP + x + ORIGIN;
const xOf = (k: number) => k % Z_STEP - ORIGIN;
const yOf = (k: number) => Math.floor(k / Y_STEP) - ORIGIN;
const zOf = (k: number) => Math.floor(k / Z_STEP) % Z_STEP - ORIGIN;
const chunkKey = (x: number, y: number, z: number) => pack(Math.floor(x / CHUNK), Math.floor(y / CHUNK), Math.floor(z / CHUNK));

type Triple = [number, number, number];
type Face = { normal: Triple; corners: Triple[]; step: number; shade: number; tangents: [number, number] };
const faces: Face[] = [
  { normal: [1,0,0], corners: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], step: 1, shade: 0.97, tangents: [1,2] },
  { normal: [-1,0,0], corners: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]], step: -1, shade: 0.92, tangents: [1,2] },
  { normal: [0,1,0], corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], step: Y_STEP, shade: 1.04, tangents: [0,2] },
  { normal: [0,-1,0], corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], step: -Y_STEP, shade: 0.77, tangents: [0,2] },
  { normal: [0,0,1], corners: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]], step: Z_STEP, shade: 1.0, tangents: [0,1] },
  { normal: [0,0,-1], corners: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]], step: -Z_STEP, shade: 0.95, tangents: [0,1] },
];
const AXIS_STEPS = [1, Y_STEP, Z_STEP];
const paddedSize = CHUNK + 2;
const localSteps = [1, paddedSize * paddedSize, paddedSize];
// Undefined entries are empty cells inside the chunk. Null boundary entries
// are resolved on first use, so sparse chunks never scan an empty volume.
const emptyHalo=Array.from({length:paddedSize**3},(_,i)=>{
  const x=i%paddedSize,y=Math.floor(i/localSteps[1]),z=Math.floor(i/paddedSize)%paddedSize;
  return x===0||x===paddedSize-1||y===0||y===paddedSize-1||z===0||z===paddedSize-1?null:undefined;
});
const chunkFaces = faces.map(face => {
  const axis = face.normal.findIndex(n => n !== 0);
  const [a,b] = face.tangents;
  return { ...face, axis, forward: localSteps[axis] * face.normal[axis],
    sampleA: face.corners.map(c => (c[a] ? 1 : -1) * localSteps[a]),
    sampleB: face.corners.map(c => (c[b] ? 1 : -1) * localSteps[b]) };
});
const toughness: Record<MaterialKind,number> = { brick: .73, wood: .44, glass: .18, metal: .94, plaster: .45, stone: .88, foliage: .26, ceramic: .14, paper: .09 };

interface PaintOrigin { source:number; turn:number }
interface Surface { color: THREE.Color; material: MaterialKind; group: string; paint?:PaintOrigin; }
// Older saves store revoxelized sign paint in one of these 24 orientations.
const cubeTurns:THREE.Quaternion[]=[];
const axes=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1),
  new THREE.Vector3(-1,0,0),new THREE.Vector3(0,-1,0),new THREE.Vector3(0,0,-1)];
for(const right of axes)for(const up of axes)if(right.dot(up)===0){
  cubeTurns.push(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,right.clone().cross(up))));
}
export type SurfaceTarget={kind:'cell';key:number;group:string}|{kind:'prop';index:number}|{kind:'terrain'};
export interface RayHit {point:THREE.Vector3;normal:THREE.Vector3;material:MaterialKind;target?:SurfaceTarget}
interface Chunk { cells: Set<number>; mesh?: THREE.Mesh; columnTops?: Uint8Array; }
interface FallingPiece {
  mesh: THREE.Mesh;
  cells: Map<number, Surface>;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  probes: THREE.Vector3[];
}
interface SectionPose {
  bounds:THREE.Box3;
  toCells:THREE.Matrix4;
  resting:boolean;
  quietTime:number;
  bearing:boolean;
  minX:number;maxX:number;minZ:number;maxZ:number;
}
const sectionBin=(x:number,z:number)=>x+ORIGIN+(z+ORIGIN)*Z_STEP;
interface Fragment {
  slot: number;
  material: MaterialKind;
  age: number;
  // Positive values are floating draft (metres), negative values are a rolling threshold (m/s).
  waterResponse: number;
  afloat: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  size: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
  bounces: number;
  support: number | null;
  bin: number | null;
  rockingBin?:number;
}

interface CellSnapshot { keys: Float64Array; surfaces: Uint32Array; }
interface FragmentSnapshot {
  position: Triple; velocity: Triple; size: Triple; rotation: Triple; spin: Triple; tint: Triple;
  bounces: number; support: number | null; asleep: boolean;
  material?: MaterialKind; age?: number; afloat?: boolean;
}
interface RubbleSnapshot { next: number; slots: FragmentSnapshot[]; }
interface SectionSnapshot {
  cells: CellSnapshot; origin: Triple; position: Triple; rotation: Triple;
  velocity: Triple; spin: Triple; probes: Triple[];
  resting?: boolean;
  preserveMesh?: boolean;
}
interface FractureImpulse { center: Triple; velocity: Triple; radius: number; }
export interface WorldCheckpoint {
  version: 1;
  cells: CellSnapshot;
  palette: { hex: number; kind: MaterialKind; group: string; paint?:PaintOrigin }[];
  foundations: [string, number][];
  supportSeeds: [string, Float64Array][];
  falling: SectionSnapshot[];
  rubble: RubbleSnapshot;
  rubbleGroup: number;
  impulses?: FractureImpulse[];
}

const xyz = (v: THREE.Vector3 | THREE.Euler): Triple => [v.x, v.y, v.z];
const triple = (v: unknown): v is Triple => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

// Full-sized masonry, broken boards, sheet metal and shards share a chipped-corner silhouette.
const fragmentDimensions: Record<MaterialKind, Triple> = {
  brick: [.57,.22,.29], wood: [.95,.13,.26], glass: [.39,.043,.21], metal: [.67,.09,.37],
  plaster: [.45,.13,.28], stone: [.49,.32,.40], foliage: [.34,.17,.30],
  ceramic: [.14,.034,.10], paper: [.17,.015,.125],
};

interface Motion { density: number; gravity: number; drag: number; rebound: number; grip: number; flutter: number; }
const motion: Record<MaterialKind,Motion> = {
  brick:    {density:1.9,gravity:13.2,drag:.055,rebound:.25,grip:7.5,flutter:0},
  wood:     {density:.68,gravity:12.8,drag:.25, rebound:.31,grip:5.8,flutter:0},
  glass:    {density:2.3,gravity:12.4,drag:.32, rebound:.18,grip:4.8,flutter:0},
  metal:    {density:2.9,gravity:13.1,drag:.19, rebound:.40,grip:4.3,flutter:0},
  plaster:  {density:1.1,gravity:12.8,drag:.28, rebound:.15,grip:9.2,flutter:0},
  stone:    {density:2.6,gravity:13.4,drag:.035,rebound:.22,grip:7.8,flutter:0},
  foliage:  {density:.22,gravity:7.2, drag:1.5, rebound:.11,grip:9,  flutter:2.5},
  ceramic:  {density:1.8,gravity:12.3,drag:.29, rebound:.38,grip:4.5,flutter:0},
  paper:    {density:.12,gravity:4.7, drag:1.7, rebound:.04,grip:12, flutter:5.1},
};

function inertia(material: MaterialKind,size: THREE.Vector3) {
  return THREE.MathUtils.clamp(Math.pow(size.x*size.y*size.z*motion[material].density/.018,.22),.44,1.8);
}

type FlowSampler = (x:number,y:number,z:number,velocity:THREE.Vector3)=>number;

function waterResponse(material:MaterialKind,size:THREE.Vector3) {
  if(material==='paper')return Math.max(.003,size.y*.20);
  if(material==='foliage')return Math.max(.006,size.y*.21);
  if(material==='wood')return Math.max(.012,size.y*.53);
  const mass=size.x*size.y*size.z*motion[material].density;
  // A tile chip can be swept along the pavement. A whole brick can resist the same current.
  if(mass>.035 || size.y>.25)return 0;
  return -(.18+mass*36+size.y*.9);
}

function fragmentGeometry() {
  const points: Triple[] = [[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5],[-.5,.5,-.5],[.5,.5,-.5],[-.5,.5,.5],[.16,.5,.5],[.5,.5,.12],[.5,.17,.5]];
  const positions: number[] = [], colors: number[] = [];
  const polygon = (indices: number[], shade: number) => {
    for (let i=1; i<indices.length-1; i++) for (const v of [indices[0],indices[i],indices[i+1]]) {
      positions.push(...points[v]); colors.push(shade,shade,shade);
    }
  };
  polygon([0,1,2,3],.78); polygon([4,6,7,8,5],1); polygon([0,4,5,1],.91); polygon([3,2,9,7,6],.95);
  polygon([0,3,6,4],.87); polygon([1,5,8,9,2],.92); polygon([7,9,8],1.14);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

const FRAGMENT_LIMIT = 768;
const BIN_SIZE = .9;
const rand = (min: number, max: number) => min + Math.random() * (max-min);
const binAt = (x: number,z: number) => pack(Math.floor(x/BIN_SIZE),0,Math.floor(z/BIN_SIZE));

function fragmentHalfHeight(p:Fragment){
  // Fragments use YXZ Euler angles, so yaw does not change their height.
  const cx=Math.cos(p.rotation.x);
  return .5*(Math.abs(cx*Math.sin(p.rotation.z))*p.size.x+
    Math.abs(cx*Math.cos(p.rotation.z))*p.size.y+Math.abs(Math.sin(p.rotation.x))*p.size.z);
}

class RubbleField {
  private readonly mesh = new THREE.InstancedMesh(fragmentGeometry(),new THREE.MeshLambertMaterial({vertexColors:true}),FRAGMENT_LIMIT);
  private readonly slots: Fragment[] = [];
  private readonly moving = new Set<Fragment>();
  private readonly bins = new Map<number,Set<Fragment>>();
  private readonly supports = new Map<number,Set<Fragment>>();
  private readonly wetSleepers = new Set<Fragment>();
  private wetIterator?: SetIterator<Fragment>;
  private wetClock=0;
  private hadWater=false;
  private readonly stream=new THREE.Vector3();
  private readonly transform = new THREE.Object3D();
  private readonly shade = new THREE.Color();
  private nextSlot = 0;

  constructor(scene: THREE.Scene,private readonly occupied:(x:number,y:number,z:number)=>boolean,
    private readonly surfaceBelow:(x:number,z:number,ceiling:number,bottom:number)=>number|null) {
    this.mesh.name='Material rubble';
    this.mesh.count=0;
    this.mesh.frustumCulled=false;
    this.mesh.castShadow=this.mesh.receiveShadow=true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  private matrix(p: Fragment) {
    this.transform.position.copy(p.position); this.transform.rotation.copy(p.rotation); this.transform.scale.copy(p.size);
    this.transform.updateMatrix(); this.mesh.setMatrixAt(p.slot,this.transform.matrix);
  }

  private unindex(index: Map<number,Set<Fragment>>,key: number | null,p: Fragment) {
    if(key===null)return;
    const items=index.get(key);
    if(items?.delete(p) && !items.size)index.delete(key);
  }

  private index(index: Map<number,Set<Fragment>>,key: number,p: Fragment) {
    let items=index.get(key);
    if(!items){items=new Set();index.set(key,items);}
    items.add(p);
  }

  private wake(p: Fragment) {
    this.indexRocking(p);
    if(p.bin===null)return;
    this.wetSleepers.delete(p);
    this.unindex(this.bins,p.bin,p); this.unindex(this.supports,p.support,p);
    p.bin=p.support=null;
    p.bounces=0; this.moving.add(p);
    this.supportRemoved(-p.slot-1);
  }

  private sleep(p:Fragment,support:number|null) {
    this.indexRocking(p);
    p.bin=binAt(p.position.x,p.position.z);p.support=support;
    this.index(this.bins,p.bin,p);
    if(support!==null)this.index(this.supports,support,p);
    if(p.waterResponse!==0)this.wetSleepers.add(p);
    this.moving.delete(p);
  }

  private indexRocking(p:Fragment,bin?:number){
    if(p.rockingBin===bin)return;
    if(p.rockingBin!==undefined)this.unindex(this.bins,p.rockingBin,p);
    if(bin!==undefined)this.index(this.bins,bin,p);
    p.rockingBin=bin;
  }

  private wakeInCurrent(dt:number,sample:FlowSampler) {
    this.wetClock-=dt;
    if(this.wetClock>0 || !this.wetSleepers.size)return;
    this.wetClock=.08;
    // Rotate through mobile sleeping pieces. Large masonry and dry-map frames have no probe cost.
    this.wetIterator??=this.wetSleepers.values();
    const budget=Math.min(64,this.wetSleepers.size);
    for(let i=0;i<budget;i++){
      const next=this.wetIterator.next();
      if(next.done){this.wetIterator=undefined;break;}
      const p=next.value,pos=p.position,probe=pos.y-p.size.y*.5-.012;
      const immersion=sample(pos.x,probe,pos.z,this.stream);
      if(immersion<=.002){if(p.afloat){this.wake(p);p.afloat=false;}continue;}
      const current=this.stream.length();
      if(p.waterResponse>0){
        const displaced=Math.abs(immersion-.012-p.waterResponse)>.022;
        if(p.afloat?(displaced||current>.105):(immersion>.012+p.waterResponse||current>.45))this.wake(p);
      }else if(current*Math.min(1,immersion/Math.max(.025,p.size.y*.63))>-p.waterResponse)this.wake(p);
    }
  }

  // Returns 1 for rolling/jet-driven pieces, 2 for buoyant ones, and 0 when dry or in slack water.
  private applyCurrent(p:Fragment,sample:FlowSampler,dt:number) {
    const pos=p.position,v=p.velocity,probe=pos.y-p.size.y*.5-.012;
    const depth=sample(pos.x,probe,pos.z,this.stream);
    if(depth<=.002){p.afloat=false;return 0;}
    const speed=Math.hypot(this.stream.x,this.stream.z);
    if(Math.abs(this.stream.y)>.7){
      p.afloat=false;v.lerp(this.stream,1-Math.exp(-dt*3.8));
      p.spin.z+=this.stream.x*dt;p.spin.x-=this.stream.z*dt;return 1;
    }
    if(p.waterResponse>0 && depth>=p.waterResponse*.78){
      p.afloat=true;
      const target=probe+depth+p.size.y*.5-p.waterResponse;
      const ease=1-Math.exp(-dt*(p.material==='wood'?3.6:7));
      v.x+=(this.stream.x*.92-v.x)*ease;v.z+=(this.stream.z*.92-v.z)*ease;
      v.y+=(THREE.MathUtils.clamp((target-pos.y)*7,-3,3)-v.y)*(1-Math.exp(-dt*9));
      p.spin.multiplyScalar(Math.exp(-dt*5));p.rotation.x*=1-ease;p.rotation.z*=1-ease;
      p.rotation.y+=Math.sin(p.slot*.61+p.age*1.8)*Math.min(.55,speed*.27)*dt;
      if(speed<.075 && v.lengthSq()<.008 && Math.abs(target-pos.y)<.014){
        pos.y=target;v.set(0,0,0);p.spin.set(0,0,0);this.sleep(p,null);
      }
      return 2;
    }
    p.afloat=false;
    const traction=speed*Math.min(1,depth/Math.max(.025,p.size.y*.63));
    const threshold=p.waterResponse<0?-p.waterResponse:.28;
    if(traction<=threshold)return 0;
    const weight=1-Math.exp(-dt*Math.min(7,1.8+traction*1.5));
    const slip=Math.min(.70,.18+.44*(traction-threshold)/Math.max(.2,traction));
    v.x+=(this.stream.x*slip-v.x)*weight;v.z+=(this.stream.z*slip-v.z)*weight;
    const radius=Math.max(.045,p.size.z*.5);
    p.spin.x+=(v.z/radius-p.spin.x)*weight;p.spin.z+=(-v.x/radius-p.spin.z)*weight;
    return 1;
  }

  wakeInBounds(bounds:THREE.Box3){
    for(const f of this.slots){
      if(f.bin!==null&&bounds.distanceToPoint(f.position)<SIZE+f.size.length())this.wake(f);
    }
  }

  supportRemoved(key: number) {
    const atop=this.supports.get(key);
    if(!atop)return;
    this.supports.delete(key);
    for(const p of atop)this.wake(p);
  }

  private launchVelocity(out: THREE.Vector3,position: THREE.Vector3,center: THREE.Vector3,impact: Impact,mass: number) {
    const speed=Math.min(17,impact.velocity.length());
    let dx=impact.velocity.x,dz=impact.velocity.z,planar=Math.hypot(dx,dz);
    if(planar<.12){
      // A dropped dish spreads away from its contact patch in every horizontal direction.
      dx=position.x-center.x;dz=position.z-center.z;planar=Math.hypot(dx,dz);
      if(planar<.001){const angle=rand(0,Math.PI*2);dx=Math.cos(angle);dz=Math.sin(angle);planar=1;}
    }
    dx/=planar;dz/=planar;
    const lateral=(position.x-center.x)*-dz+(position.z-center.z)*dx;
    const side=Math.sign(lateral+(impact.side??0)*.66+rand(-.42,.42))||1;
    const forward=speed*rand(.36,.93)/mass, sideways=side*speed*rand(.21,.74)/Math.sqrt(mass);
    return out.set(dx*forward-dz*sideways,Math.max(.12,impact.velocity.y*.28)+speed*rand(.17,.62)/Math.sqrt(mass),dz*forward+dx*sideways);
  }

  scatter(center: THREE.Vector3,radius: number,impact?: Impact) {
    const reach=radius*(impact?1:1.35), near: Fragment[]=[];
    for(let z=Math.floor((center.z-reach)/BIN_SIZE);z<=Math.floor((center.z+reach)/BIN_SIZE);z++){
      for(let x=Math.floor((center.x-reach)/BIN_SIZE);x<=Math.floor((center.x+reach)/BIN_SIZE);x++){
        const pieces=this.bins.get(pack(x,0,z));
        if(pieces)for(const p of pieces)if((impact||p.bin!==null)&&p.position.distanceToSquared(center)<reach*reach)near.push(p);
      }
    }
    // Truck sweeps only upend settled rubble. Explosions also redirect airborne fragments.
    if(!impact)for(const p of this.moving)if(p.position.distanceToSquared(center)<reach*reach)near.push(p);
    for(const p of near){
      this.wake(p);
      const mass=inertia(p.material,p.size);
      if(impact)this.launchVelocity(p.velocity,p.position,center,impact,mass);
      else{
        p.velocity.copy(p.position).sub(center).normalize().multiplyScalar(rand(1.5,4.8)/mass);
        p.velocity.y=rand(1.8,4.4)/Math.sqrt(mass);
      }
      p.spin.set(rand(-5,5),rand(-4,4),rand(-6,6)).multiplyScalar(1/mass);
    }
  }

  spawn(position: THREE.Vector3,surface: Pick<Surface,'material'|'color'>,center: THREE.Vector3,blast: boolean,normal: THREE.Vector3,impact?:Impact) {
    const slot=this.nextSlot;
    this.nextSlot=(slot+1)%FRAGMENT_LIMIT;
    const old=this.slots[slot];
    if(old){this.wake(old);this.moving.delete(old);}
    const dimensions=fragmentDimensions[surface.material];
    const fragile=surface.material==='ceramic'||surface.material==='paper';
    const hard=blast||(impact && impact.velocity.lengthSq()>12);
    const heavy=hard && Math.random()<.24;
    const scale=fragile ? rand(.46,1.13) : heavy ? rand(1.08,1.61) : hard ? rand(.33,1.0) : rand(.32,.71);
    const size=new THREE.Vector3(dimensions[0]*rand(.85,1.20),dimensions[1]*rand(.85,1.18),dimensions[2]*rand(.78,1.13)).multiplyScalar(scale);
    const mass=inertia(surface.material,size);
    const velocity=position.clone().sub(center);
    velocity.y=0; velocity.addScaledVector(normal,rand(.7,2.5)); velocity.x+=rand(-.8,.8);velocity.z+=rand(-.8,.8);
    velocity.normalize().multiplyScalar((blast ? (Math.random()<.28?rand(3.4,7.4):rand(.55,3.2)) : rand(.4,1.6))/Math.sqrt(mass));
    velocity.y=(blast ? rand(1.1,6.3) : rand(.6,2.1))/Math.sqrt(mass);
    if(impact)this.launchVelocity(velocity,position,center,impact,mass);
    const p: Fragment={slot,material:surface.material,age:0,waterResponse:waterResponse(surface.material,size),afloat:false,position,velocity,size,rotation:new THREE.Euler(rand(-.8,.8),rand(-Math.PI,Math.PI),rand(-.8,.8),'YXZ'),
      spin:new THREE.Vector3(rand(-8,8),rand(-6,6),rand(-7,7)).multiplyScalar((hard?1.22:1)/Math.sqrt(mass)),bounces:0,support:null,bin:null};
    this.slots[slot]=p;this.moving.add(p);this.matrix(p);
    this.mesh.count=this.slots.length;
    this.shade.copy(surface.color);
    if(surface.material==='ceramic' && Math.random()<.23)this.shade.lerp(new THREE.Color(0xf1dfc4),.56);
    this.mesh.setColorAt(slot,this.shade.multiplyScalar(rand(.86,1.10)));
    this.mesh.instanceMatrix.needsUpdate=true;this.mesh.instanceColor!.needsUpdate=true;
  }

  private groundUnder(p: Fragment,oldBottom: number,newBottom: number) {
    const {x,z}=p.position;
    let height=this.surfaceBelow(x,z,oldBottom+.025,newBottom-.004)??0;
    let support:number|null=height>0?pack(Math.floor(x/SIZE),Math.floor((height-.001)/SIZE),Math.floor(z/SIZE)):null;
    const bin=binAt(x,z);
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const neighbors=this.bins.get(bin+dz*Z_STEP+dx);
      if(!neighbors)continue;
      for(const other of neighbors){
        if(other===p||other.afloat||other.position.y>=p.position.y)continue;
        const top=other.position.y+fragmentHalfHeight(other);
        if(top<=height || top>oldBottom+.06 || top<newBottom)continue;
        const a=x-other.position.x,b=z-other.position.z;
        const cos=Math.cos(other.rotation.y),sin=Math.sin(other.rotation.y);
        if(Math.abs(a*cos-b*sin)>(other.size.x+p.size.z)*.40 || Math.abs(a*sin+b*cos)>(other.size.z+p.size.z)*.40)continue;
        height=top;support=-other.slot-1;
      }
    }
    return {height,support};
  }

  update(dt: number,sample?:FlowSampler) {
    if(dt<=0)return;
    if(sample)this.wakeInCurrent(dt,sample);
    else if(this.hadWater){for(const p of this.wetSleepers)if(p.afloat){this.wake(p);p.afloat=false;}}
    this.hadWater=!!sample;
    if(!this.moving.size)return;
    const steps=Math.max(1,Math.ceil(dt/.025)),step=dt/steps;
    for(const p of this.moving){
      const pos=p.position,v=p.velocity;
      const response=motion[p.material],mass=inertia(p.material,p.size);
      for(let i=0;i<steps;i++){
        p.age+=step;
        const water=sample&&p.waterResponse!==0?this.applyCurrent(p,sample,step):0;
        if(p.bin!==null)break;
        this.indexRocking(p);
        const air=water?1:Math.max(0,1-response.drag*step/Math.sqrt(mass));
        v.multiplyScalar(air);p.spin.multiplyScalar(1-Math.min(.2,response.drag*step*.35));
        if(response.flutter && !water){
          v.x+=Math.sin(p.age*6.8+p.slot)*response.flutter*step;
          v.z+=Math.cos(p.age*4.7+p.slot)*response.flutter*step;
          p.spin.z+=Math.cos(p.age*5.7+p.slot)*response.flutter*step;
        }
        const nextX=pos.x+v.x*step,nextZ=pos.z+v.z*step;
        if(this.occupied(nextX,pos.y,pos.z)){p.spin.z+=v.x*.24;v.x*=-response.rebound;}else pos.x=nextX;
        if(this.occupied(pos.x,pos.y,nextZ)){p.spin.x-=v.z*.24;v.z*=-response.rebound;}else pos.z=nextZ;
        if(water!==2)v.y-=response.gravity*step;
        const oldBottom=pos.y-(water?p.size.y*.5:fragmentHalfHeight(p));
        let nextY=pos.y+v.y*step;
        p.rotation.x+=p.spin.x*step;p.rotation.y+=p.spin.y*step;p.rotation.z+=p.spin.z*step;
        const half=water?p.size.y*.5:fragmentHalfHeight(p);
        if(v.y>0 && this.occupied(pos.x,nextY+half,pos.z)){v.y*=-response.rebound;nextY=pos.y;}
        if(v.y<=0){
          const floor=this.groundUnder(p,oldBottom,nextY-half);
          if(nextY-half<=floor.height){
            pos.y=floor.height+half;
            if(p.bounces<3 && -v.y*response.rebound>.63){
              p.bounces++;v.y*=-response.rebound*rand(.83,1.1);v.x*=.69;v.z*=.69;
              p.spin.multiplyScalar(.46);p.spin.x+=v.z*.58;p.spin.z-=v.x*.58;continue;
            }
            const friction=Math.exp(-(water ? .65 : response.grip)*step);
            v.x*=friction;v.z*=friction;v.y=0;p.spin.multiplyScalar(friction);
            if(water)continue;
            // Chips rock toward the nearest broad face. A half-turn is already
            // flat, so an upside-down board does not unwind through the ground.
            const leanX=p.rotation.x-Math.round(p.rotation.x/Math.PI)*Math.PI;
            const leanZ=p.rotation.z-Math.round(p.rotation.z/Math.PI)*Math.PI;
            p.spin.x-=leanX*78*step;p.spin.z-=leanZ*78*step;
            // Neighbours can land on a chip while it rocks. Let the bottom
            // one finish settling before the piece it carries goes to sleep.
            if(Math.hypot(v.x,v.z)<.9)this.indexRocking(p,binAt(pos.x,pos.z));
            if(floor.support!==null&&floor.support<0&&this.slots[-floor.support-1].bin===null)continue;
            if(Math.hypot(v.x,v.z)>.12||p.spin.lengthSq()>.055||Math.max(Math.abs(leanX),Math.abs(leanZ))>.045)continue;
            p.spin.set(0,0,0);v.set(0,0,0);
            this.sleep(p,floor.support);break;
          }
        }
        pos.y=nextY;
      }
      this.matrix(p);
    }
    this.mesh.instanceMatrix.needsUpdate=true;
  }

  captureCheckpoint(): RubbleSnapshot {
    return {
      next: this.nextSlot,
      slots: this.slots.map(p => {
        this.mesh.getColorAt(p.slot, this.shade);
        return {
          position: xyz(p.position), velocity: xyz(p.velocity), size: xyz(p.size), rotation: xyz(p.rotation),
          spin: xyz(p.spin), tint: [this.shade.r, this.shade.g, this.shade.b], bounces: p.bounces,
          support: p.support, asleep: p.bin !== null, material:p.material, age:p.age, afloat:p.afloat,
        };
      }),
    };
  }

  restoreCheckpoint(saved: RubbleSnapshot) {
    this.slots.length=0;this.moving.clear();this.bins.clear();this.supports.clear();this.wetSleepers.clear();this.wetIterator=undefined;this.wetClock=0;
    this.nextSlot=saved.next;
    this.hadWater=saved.slots.some(f=>f.afloat);
    saved.slots.forEach((f,slot) => {
      const p:Fragment={slot,material:f.material??'brick',age:f.age??0,waterResponse:0,afloat:f.afloat??false,position:new THREE.Vector3(...f.position),velocity:new THREE.Vector3(...f.velocity),
        size:new THREE.Vector3(...f.size),rotation:new THREE.Euler(...f.rotation,'YXZ'),spin:new THREE.Vector3(...f.spin),
        bounces:f.bounces,support:f.support,bin:f.asleep?binAt(f.position[0],f.position[2]):null};
      this.slots.push(p);
      p.waterResponse=waterResponse(p.material,p.size);
      if(p.bin===null)this.moving.add(p);
      else {
        this.index(this.bins,p.bin,p);
        if(p.support!==null)this.index(this.supports,p.support,p);
        if(p.waterResponse!==0)this.wetSleepers.add(p);
      }
      this.matrix(p);this.mesh.setColorAt(slot,this.shade.setRGB(...f.tint));
    });
    this.mesh.count=this.slots.length;this.mesh.instanceMatrix.needsUpdate=true;
    if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;
  }

  dispose() {
    this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh.dispose();
    this.slots.length=0;this.moving.clear();this.bins.clear();this.supports.clear();this.wetSleepers.clear();this.wetIterator=undefined;
  }
}

function terrainMaterial(source:THREE.MeshLambertMaterial){
  const material=source.clone();
  material.customProgramCacheKey=()=>'voxel-terrain-color-1';
  // Reproduce the original cell tint on merged coplanar quads. Move the sample
  // inside the face so its fixed coordinate resolves to the owning voxel.
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 gridSample;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ngridSample = position * 4.0 - normal * 0.03125;');
    shader.fragmentShader='varying vec3 gridSample;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      uvec3 cell = uvec3(ivec3(floor(gridSample))) + uvec3(31u,37u,41u);
      uint hash = (cell.x * 73856093u) ^ (cell.y * 19349663u) ^ (cell.z * 83492791u);
      diffuseColor.rgb *= 1.0 + (float((hash >> 8u) & 31u) / 31.0 - 0.5) * 0.078;`);
  };
  return material;
}

export class VoxelWorld {
  terrain?:{heightAt(x:number,z:number):number;flatGround?(minX:number,minZ:number,maxX:number,maxZ:number):boolean;raycast(origin:THREE.Vector3,direction:THREE.Vector3,range:number,identify:boolean):RayHit|null};
  private paintGroups=new Map<number,string>();
  private movedPaint=new Map<number,{key:number;group:string;turn:number}>();
  registerPaint(position:THREE.Vector3, fallbackGroup?:string){
    const key=pack(Math.floor(position.x/SIZE),Math.floor(position.y/SIZE),Math.floor(position.z/SIZE));
    const group=fallbackGroup??this.cells.get(key)?.group;
    if(group)this.paintGroups.set(key,group);
    return key;
  }
  locatePaint(source:number){
    const moved=this.movedPaint.get(source),key=moved?.key??source,group=moved?.group??this.paintGroups.get(source);
    if(!group)return null;
    const center=new THREE.Vector3((xOf(key)+.5)*SIZE,(yOf(key)+.5)*SIZE,(zOf(key)+.5)*SIZE);
    const turn=cubeTurns[moved?.turn??0];
    if(this.cells.get(key)?.group===group)return {center,turn,carrier:null,moving:false};
    for(const [p,pose] of this.sections)if(p.cells.get(key)?.group===group)return {center:center.sub(p.origin),turn,carrier:p.mesh,moving:!pose.resting};
    return null;
  }
  geometryRevision=0;
  get hasPendingGeometry(){return this.dirty.size>0;}
  get hasMovingSections(){return this.falling.length>0;}
  waterFlow?:FlowSampler;
  hasWaterFlow?:()=>boolean;
  props?: {
    raycast(origin:THREE.Vector3,dir:THREE.Vector3,max:number,identify?:boolean):RayHit|null;
    attachmentFrame?(index:number,out:THREE.Matrix4):boolean;
    damage(center:THREE.Vector3,radius:number,strength:number,impact?:Impact):number;
  };
  private readonly cells = new Map<number, Surface>();
  private readonly chunks = new Map<number, Chunk>();
  private readonly dirty = new Set<number>();
  private readonly surfaces = new Map<string, Surface>();
  private readonly foundations = new Map<string, number>();
  private readonly supportSeeds = new Map<string, Set<number>>();
  private readonly falling: FallingPiece[] = [];
  private readonly sections=new Map<FallingPiece,SectionPose>();
  private readonly sectionBins=new Map<number,Set<FallingPiece>>();
  private readonly sectionPoint=new THREE.Vector3();
  private readonly sectionDown=new THREE.Vector3();
  private readonly previousPose=new THREE.Matrix4();
  private readonly previousRotation=new THREE.Quaternion();
  private readonly angularStep=new THREE.Quaternion();
  private readonly angularAxis=new THREE.Vector3();
  private readonly contact=new SectionContact();
  private supportTiles=new Float64Array(0);
  private supportNeighbors=new Float64Array(0);
  private gridSupportOnly=new Uint8Array(0);
  private readonly hitNormal=new THREE.Vector3();
  private hitMaterial:MaterialKind='stone';
  private hitKey=0;
  private supportsChanged=false;
  private readonly impulses: FractureImpulse[]=[];
  private readonly materials = [
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .52, depthWrite: false }),
  ];
  private readonly terrainMaterials=this.materials.map(terrainMaterial);
  private readonly fragments: RubbleField;
  private readonly temp = new THREE.Vector3();
  private rubbleGroup = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.fragments=new RubbleField(scene,(x,y,z)=>this.solidAt(x,y,z),(x,z,top,bottom)=>this.surfaceBelow(x,z,top,bottom));
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number, material: MaterialKind = 'plaster', group = 'town'): void {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    const xStart = Math.round(x0 / SIZE), yStart = Math.round(y0 / SIZE), zStart = Math.round(z0 / SIZE);
    const xEnd = Math.max(xStart + 1, Math.round(x1 / SIZE));
    const yEnd = Math.max(yStart + 1, Math.round(y1 / SIZE));
    const zEnd = Math.max(zStart + 1, Math.round(z1 / SIZE));
    const id = `${color}/${material}/${group}`;
    let surface = this.surfaces.get(id);
    if (!surface) {
      surface = { color: new THREE.Color(color), material, group };
      this.surfaces.set(id, surface);
    }
    this.foundations.set(group, Math.min(yStart, this.foundations.get(group) ?? Infinity));
    for (let y = yStart; y < yEnd; y++) {
      for (let z = zStart; z < zEnd; z++) {
        for (let x = xStart; x < xEnd; x++) this.write(x, y, z, surface);
      }
    }
  }

  private write(x: number, y: number, z: number, surface?: Surface) {
    const k = pack(x, y, z), ck = chunkKey(x, y, z);
    let chunk = this.chunks.get(ck);
    if (surface) {
      if (!chunk) {
        chunk = { cells: new Set() };
        this.chunks.set(ck, chunk);
      }
      this.cells.set(k, surface);
      chunk.cells.add(k);
    } else {
      this.cells.delete(k);
      this.supportsChanged=true;
      chunk?.cells.delete(k);
      this.fragments.supportRemoved(k);
    }
    if(chunk?.columnTops)chunk.columnTops=undefined;
    this.dirty.add(ck);
    if ((x & 15) === 0) this.dirty.add(ck - 1);
    if ((x & 15) === 15) this.dirty.add(ck + 1);
    if ((y & 15) === 0) this.dirty.add(ck - Y_STEP);
    if ((y & 15) === 15) this.dirty.add(ck + Y_STEP);
    if ((z & 15) === 0) this.dirty.add(ck - Z_STEP);
    if ((z & 15) === 15) this.dirty.add(ck + Z_STEP);
  }

  groupCellCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const { group } of this.cells.values()) {
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    return counts;
  }

  private sectionAt(x:number,y:number,z:number,skip?:FallingPiece,restingOnly=false){
    if(!this.sections.size)return false;
    const nearby=this.sectionBins.get(sectionBin(Math.floor(x/4),Math.floor(z/4)));
    if(!nearby)return false;
    for(const piece of nearby){
      const pose=this.sections.get(piece)!;
      if(piece===skip||(restingOnly&&!pose.resting))continue;
      const p=this.sectionPoint.set(x,y,z);
      if(!pose.bounds.containsPoint(p))continue;
      p.applyMatrix4(pose.toCells);
      if(piece.cells.has(pack(Math.floor(p.x/SIZE),Math.floor(p.y/SIZE),Math.floor(p.z/SIZE))))return true;
    }
    return false;
  }
  solidAt(x: number, y: number, z: number): boolean {
    if(this.terrain&&y>=0&&y<this.terrain.heightAt(x,z))return true;
    return this.cells.has(pack(Math.floor(x/SIZE),Math.floor(y/SIZE),Math.floor(z/SIZE)))||this.sectionAt(x,y,z);
  }
  surfaceBelow(x:number,z:number,ceiling:number,bottom=0):number|null{
    return this.highestSurface(x,z,ceiling,bottom);
  }
  private highestSurface(x:number,z:number,ceiling:number,bottom:number,skip?:FallingPiece):number|null{
    if(bottom>ceiling||Number.isNaN(ceiling)||Number.isNaN(bottom)||!Number.isFinite(x)||!Number.isFinite(z))return null;
    const ground=this.terrain?.heightAt(x,z)??0;
    let top=bottom<=ground&&ceiling>=ground?ground:-Infinity;
    const start=Math.min(ORIGIN,Math.floor((ceiling+.000001)/SIZE)),end=Math.max(-ORIGIN,Math.ceil(Math.max(bottom,top)/SIZE));
    let key=pack(Math.floor(x/SIZE),start,Math.floor(z/SIZE));
    for(let y=start;y>=end;y--,key-=Y_STEP){
      if(this.cells.has(key-Y_STEP)&&!this.cells.has(key)){top=y*SIZE;break;}
    }
    if(this.sections.size){
      const nearby=this.sectionBins.get(sectionBin(Math.floor(x/4),Math.floor(z/4)));
      if(nearby)for(const piece of nearby){
        const pose=this.sections.get(piece)!,b=pose.bounds;
        if((!pose.resting&&!pose.bearing)||piece===skip||x<b.min.x||x>b.max.x||z<b.min.z||z>b.max.z)continue;
        const y=Math.min(ceiling,b.max.y)+.000001,low=Math.max(bottom,b.min.y-.000001,top);
        if(y<low)continue;
        this.sectionPoint.set(x,y,z).applyMatrix4(pose.toCells);
        this.sectionDown.set(0,-1,0).transformDirection(pose.toCells);
        const distance=this.gridDistance(this.sectionPoint,this.sectionDown,y-low,piece.cells,true);
        if(distance!==null)top=Math.max(top,Math.min(ceiling,y-distance));
      }
    }
    return top===-Infinity?null:top;
  }
  attachmentFrame(target:SurfaceTarget,out:THREE.Matrix4):boolean{
    if(target.kind==='terrain'){out.identity();return true;}
    if(target.kind==='prop')return this.props?.attachmentFrame?.(target.index,out)??false;
    const {key,group}=target;
    const x=(xOf(key)+.5)*SIZE,y=(yOf(key)+.5)*SIZE,z=(zOf(key)+.5)*SIZE;
    if(this.cells.get(key)?.group===group){out.makeTranslation(x,y,z);return true;}
    // Original cell coordinates survive detachment and every subsequent split.
    for(const section of this.sections.keys())if(section.cells.get(key)?.group===group){
      out.makeTranslation(x-section.origin.x,y-section.origin.y,z-section.origin.z).premultiply(section.mesh.matrixWorld);return true;
    }
    return false;
  }
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, max: number,identify=false): RayHit | null {
    let voxel=this.voxelRay(origin,direction,max,this.cells,identify);
    if(this.sections.size && direction.lengthSq()>0 && max>=0){
      const ray=new THREE.Ray(origin,direction.clone().normalize());
      for(const [piece,pose] of this.sections){
        if(!ray.intersectsBox(pose.bounds))continue;
        const localOrigin=origin.clone().applyMatrix4(pose.toCells);
        const localDir=direction.clone().transformDirection(pose.toCells);
        const reach=voxel?origin.distanceTo(voxel.point):max;
        const hit=this.voxelRay(localOrigin,localDir,reach,piece.cells,identify);
        if(!hit)continue;
        hit.point.sub(piece.origin).applyMatrix4(piece.mesh.matrixWorld);
        hit.normal.transformDirection(piece.mesh.matrixWorld);
        voxel=hit;
      }
    }
    const ground=this.terrain?.raycast(origin,direction,voxel?Math.min(max,origin.distanceTo(voxel.point)):max,identify);
    if(ground)voxel=ground;
    if(!this.props || direction.lengthSq()===0 || max<0)return voxel;
    const reach=voxel?Math.min(max,origin.distanceTo(voxel.point)):max;
    const unit=Math.abs(direction.lengthSq()-1)<1e-8?direction:direction.clone().normalize();
    const prop=this.props.raycast(origin,unit,reach,identify);
    return prop && origin.distanceToSquared(prop.point)<=(reach+.00001)**2 ? prop : voxel;
  }

  private voxelRay(origin: THREE.Vector3, direction: THREE.Vector3, max: number, cells=this.cells,identify=false): RayHit | null {
    const distance=this.gridDistance(origin,direction,max,cells);
    if(distance===null)return null;
    const hit:RayHit={point:origin.clone().addScaledVector(direction,distance/direction.length()),normal:this.hitNormal.clone(),material:this.hitMaterial};
    if(identify)hit.target={kind:'cell',key:this.hitKey,group:cells.get(this.hitKey)!.group};
    return hit;
  }
  private gridDistance(origin:THREE.Vector3,direction:THREE.Vector3,max:number,cells:Map<number,Surface>,requireEntry=false):number|null{
    const length = direction.length();
    if (!length || max < 0) return null;
    const dx = direction.x / length, dy = direction.y / length, dz = direction.z / length;
    let x = Math.floor(origin.x / SIZE), y = Math.floor(origin.y / SIZE), z = Math.floor(origin.z / SIZE);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tx = dx === 0 ? Infinity : SIZE / Math.abs(dx);
    const ty = dy === 0 ? Infinity : SIZE / Math.abs(dy);
    const tz = dz === 0 ? Infinity : SIZE / Math.abs(dz);
    let nx = dx === 0 ? Infinity : ((x + (sx > 0 ? 1 : 0)) * SIZE - origin.x) / dx;
    let ny = dy === 0 ? Infinity : ((y + (sy > 0 ? 1 : 0)) * SIZE - origin.y) / dy;
    let nz = dz === 0 ? Infinity : ((z + (sz > 0 ? 1 : 0)) * SIZE - origin.z) / dz;
    let distance = 0, hitX = 0, hitY = 1, hitZ = 0;
    while (distance <= max) {
      const cell = cells.get(pack(x, y, z));
      if(cell&&!requireEntry){this.hitNormal.set(hitX,hitY,hitZ);this.hitKey=pack(x,y,z);this.hitMaterial=cell.material;return distance;}
      if(!cell)requireEntry=false;
      if (nx <= ny && nx <= nz) {
        x += sx; distance = nx; nx += tx; hitX = -sx; hitY = 0; hitZ = 0;
      } else if (ny <= nz) {
        y += sy; distance = ny; ny += ty; hitX = 0; hitY = -sy; hitZ = 0;
      } else {
        z += sz; distance = nz; nz += tz; hitX = 0; hitY = 0; hitZ = -sz;
      }
    }
    return null;
  }

  private meshGeometry(keys: Iterable<number>, lookup: Map<number, Surface>, offset?: THREE.Vector3): THREE.BufferGeometry {
    const positions: number[] = [], normals: number[] = [], colors: number[] = [];
    const opaque: number[] = [], glass: number[] = [];
    for (const key of keys) {
      const surface = lookup.get(key)!;
      const x = xOf(key), y = yOf(key), z = zOf(key);
      const hash = Math.imul(x+31, 73856093) ^ Math.imul(y+37, 19349663) ^ Math.imul(z+41, 83492791);
      const noise = 1 + (((hash >>> 8) & 31) / 31 - .5) * .078;
      const isGlass = surface.material === 'glass';
      const indices = isGlass ? glass : opaque;
      for (const face of faces) {
        const beyond = key + face.step;
        const neighbor = lookup.get(beyond);
        if (neighbor && (isGlass || neighbor.material !== 'glass')) continue;
        const i = positions.length / 3;
        for (const corner of face.corners) {
          const [a, b] = face.tangents;
          const sideA = (corner[a] ? 1 : -1) * AXIS_STEPS[a];
          const sideB = (corner[b] ? 1 : -1) * AXIS_STEPS[b];
          const ab = Number(lookup.has(beyond + sideA)) + Number(lookup.has(beyond + sideB));
          const occlusion = ab === 2 ? 3 : ab + Number(lookup.has(beyond + sideA + sideB));
          const shade = noise * face.shade * (1 - .078 * occlusion);
          positions.push((x+corner[0])*SIZE-(offset?.x ?? 0), (y+corner[1])*SIZE-(offset?.y ?? 0), (z+corner[2])*SIZE-(offset?.z ?? 0));
          normals.push(...face.normal);
          colors.push(surface.color.r * shade, surface.color.g * shade, surface.color.b * shade);
        }
        indices.push(i,i+1,i+2, i,i+2,i+3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(opaque.concat(glass));
    if (opaque.length) geometry.addGroup(0, opaque.length, 0);
    if (glass.length) geometry.addGroup(opaque.length, glass.length, 1);
    geometry.computeBoundingSphere();
    return geometry;
  }

  private terrainGeometry(chunkId:number,keys:Set<number>):THREE.BufferGeometry {
    const ox=xOf(chunkId)*CHUNK,oy=yOf(chunkId)*CHUNK,oz=zOf(chunkId)*CHUNK;
    // A one-cell halo supplies the diagonal occupancy samples for corner shading.
    // Repeated neighbourhood reads stay in this small contiguous array.
    const halo:(Surface|null|undefined)[]=emptyHalo.slice(),base=pack(ox-1,oy-1,oz-1);
    const sample=(i:number)=>{
      if(halo[i]!==null)return halo[i];
      const x=i%paddedSize,y=Math.floor(i/localSteps[1]),z=Math.floor(i/paddedSize)%paddedSize;
      return halo[i]=this.cells.get(base+x+y*Y_STEP+z*Z_STEP);
    };
    for(const key of keys){
      const local=(xOf(key)-ox+1)+(yOf(key)-oy+1)*localSteps[1]+(zOf(key)-oz+1)*localSteps[2];
      halo[local]=this.cells.get(key);
    }
    const positions:number[]=[],colors:number[]=[],normals:number[]=[],opaque:number[]=[],glass:number[]=[];
    const mask=new Uint32Array(6*CHUNK**3),palette:Surface[]=[],ids=new Map<Surface,number>();
    const usedRows=new Uint16Array(6*CHUNK);
    const coords:Triple=[0,0,0],extent:Triple=[1,1,1],ao=[0,0,0,0];
    const emit=(face:Face,surface:Surface)=>{
      const first=positions.length/3;
      for(let i=0;i<4;i++){
        const corner=face.corners[i],shade=face.shade*(1-.078*ao[i]);
        positions.push((ox+coords[0]+corner[0]*extent[0])*SIZE,(oy+coords[1]+corner[1]*extent[1])*SIZE,(oz+coords[2]+corner[2]*extent[2])*SIZE);
        normals.push(face.normal[0]*127,face.normal[1]*127,face.normal[2]*127);
        colors.push(surface.color.r*shade,surface.color.g*shade,surface.color.b*shade);
      }
      const indices=surface.material==='glass'?glass:opaque;
      indices.push(first,first+1,first+2,first,first+2,first+3);
    };
    for(const key of keys){
      coords[0]=xOf(key)-ox;coords[1]=yOf(key)-oy;coords[2]=zOf(key)-oz;
      const local=coords[0]+1+(coords[1]+1)*localSteps[1]+(coords[2]+1)*localSteps[2];
      const surface=halo[local]!,isGlass=surface.material==='glass';
      for(let n=0;n<chunkFaces.length;n++){
        const face=chunkFaces[n],beyond=local+face.forward,neighbor=sample(beyond);
        if(neighbor&&(isGlass||neighbor.material!=='glass'))continue;
        for(let i=0;i<4;i++){
          const a=face.sampleA[i],b=face.sampleB[i],sides=Number(!!sample(beyond+a))+Number(!!sample(beyond+b));
          ao[i]=sides===2?3:sides+Number(!!sample(beyond+a+b));
        }
        // Keep nonuniform corner shading and the original transparent-face order.
        if(isGlass||ao[0]!==ao[1]||ao[0]!==ao[2]||ao[0]!==ao[3]){emit(face,surface);continue;}
        let id=ids.get(surface);
        if(id===undefined){id=palette.push(surface);ids.set(surface,id);}
        const [u,v]=face.tangents;
        usedRows[n*CHUNK+coords[face.axis]]|=1<<coords[v];
        mask[((n*CHUNK+coords[face.axis])*CHUNK+coords[v])*CHUNK+coords[u]]=id*4+ao[0];
      }
    }
    for(let n=0;n<chunkFaces.length;n++){
      const face=chunkFaces[n],[u,v]=face.tangents;
      extent.fill(1);
      for(let d=0;d<CHUNK;d++)for(let bits=usedRows[n*CHUNK+d];bits;bits&=bits-1){
        const row=31-Math.clz32(bits&-bits);
        for(let col=0;col<CHUNK;col++){
          const start=((n*CHUNK+d)*CHUNK+row)*CHUNK+col,value=mask[start];if(!value)continue;
          let width=1,height=1;
          while(col+width<CHUNK&&mask[start+width]===value)width++;
          rows:while(row+height<CHUNK){
            for(let i=0;i<width;i++)if(mask[start+height*CHUNK+i]!==value)break rows;
            height++;
          }
          for(let j=0;j<height;j++)mask.fill(0,start+j*CHUNK,start+j*CHUNK+width);
          coords[face.axis]=d;coords[u]=col;coords[v]=row;extent[u]=width;extent[v]=height;
          ao.fill(value&3);emit(face,palette[(value>>>2)-1]);col+=width-1;
        }
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.Int8BufferAttribute(normals,3,true));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(opaque.concat(glass));
    if(opaque.length)geometry.addGroup(0,opaque.length,0);
    if(glass.length)geometry.addGroup(opaque.length,glass.length,1);
    geometry.computeBoundingSphere();return geometry;
  }

  flush(): void {
    if(!this.dirty.size)return;
    this.geometryRevision++;
    for (const key of this.dirty) {
      const chunk = this.chunks.get(key);
      if (!chunk) continue;
      chunk.mesh?.geometry.dispose();
      if (!chunk.cells.size) {
        if (chunk.mesh) this.scene.remove(chunk.mesh);
        this.chunks.delete(key);
        continue;
      }
      const geometry = this.terrainGeometry(key,chunk.cells);
      if (chunk.mesh) chunk.mesh.geometry = geometry;
      else {
        chunk.mesh = new THREE.Mesh(geometry, this.terrainMaterials);
        chunk.mesh.userData.terrainShadow=true;
        chunk.mesh.castShadow = chunk.mesh.receiveShadow = true;
        chunk.mesh.name = 'Destructible town';
        this.scene.add(chunk.mesh);
      }
    }
    this.dirty.clear();
  }

  emitPropFragments(position:THREE.Vector3,material:MaterialKind,color:number,count:number,velocity?:THREE.Vector3) {
    const surface={material,color:new THREE.Color(color)},normal=new THREE.Vector3();
    const impact=velocity && velocity.lengthSq()>.05?{velocity:velocity.clone().clampLength(0,7)}:undefined;
    for(let i=0;i<Math.min(14,Math.max(0,Math.round(count)));i++){
      const origin=position.clone().add(new THREE.Vector3(rand(-.09,.09),rand(.01,.075),rand(-.09,.09)));
      this.fragments.spawn(origin,surface,position,false,normal,impact);
    }
  }

  pushDebris(center:THREE.Vector3,radius:number,impact:Impact){
    if(impact.velocity.lengthSq()<=1)return;
    this.fragments.scatter(center,radius,impact);
    for(const piece of this.nearbySections(center,radius)){
      const pose=this.sections.get(piece)!;
      if(!pose.resting||piece.cells.size>120||pose.bounds.distanceToPoint(center)>radius)continue;
      const p=this.sectionPoint.copy(center).applyMatrix4(pose.toCells);
      for(const key of piece.cells.keys()){
        const dx=(xOf(key)+.5)*SIZE-p.x,dy=(yOf(key)+.5)*SIZE-p.y,dz=(zOf(key)+.5)*SIZE-p.z;
        if(dx*dx+dy*dy+dz*dz>radius*radius)continue;
        this.wakeSection(piece);this.kickSection(piece,center,impact.velocity);break;
      }
    }
  }

  damage(center: THREE.Vector3, radius: number, strength = 1,impact?:Impact): number {
    if (radius <= 0 || strength <= 0) return 0;
    let removed = 0;
    const chipCandidates: { k: number; surface: Surface }[] = [];
    const blast=radius>=1 && !impact;
    const speed=impact?impact.velocity.length():0;
    const chipCount=blast?Math.min(165,Math.ceil(32+radius*30)):impact?Math.min(27,Math.ceil(3+speed*2.1)):Math.max(2,Math.ceil(6*radius));
    const normal=new THREE.Vector3();
    for(const axis of ['x','y','z'] as const){
      this.temp.copy(center);this.temp[axis]-=.14;
      const negative=this.solidAt(this.temp.x,this.temp.y,this.temp.z);
      this.temp[axis]+=.28;
      normal[axis]=Number(negative)-Number(this.solidAt(this.temp.x,this.temp.y,this.temp.z));
    }
    normal.normalize();
    if(blast)this.fragments.scatter(center,radius);
    for (let y = Math.floor((center.y-radius)/SIZE); y <= Math.floor((center.y+radius)/SIZE); y++) {
      for (let z = Math.floor((center.z-radius)/SIZE); z <= Math.floor((center.z+radius)/SIZE); z++) {
        for (let x = Math.floor((center.x-radius)/SIZE); x <= Math.floor((center.x+radius)/SIZE); x++) {
          const k = pack(x, y, z), surface = this.cells.get(k);
          if (!surface) continue;
          const r = radius * (1 - Math.max(0, 1-strength) * toughness[surface.material]);
          const d2 = ((x+.5)*SIZE-center.x)**2 + ((y+.5)*SIZE-center.y)**2 + ((z+.5)*SIZE-center.z)**2;
          if (d2 > r*r) continue;
          this.write(x, y, z);
          removed++;
          const randomIndex = removed <= chipCount ? removed - 1 : Math.floor(Math.random() * removed);
          if (randomIndex < chipCount) chipCandidates[randomIndex] = {k, surface};
          for (const n of NEIGHBORS) {
            const adj = this.cells.get(k+n);
            if (!adj) continue;
            let seeds = this.supportSeeds.get(adj.group);
            if (!seeds) { seeds = new Set(); this.supportSeeds.set(adj.group, seeds); }
            seeds.add(k+n);
          }
        }
      }
    }
    if(impact && removed && speed>2)this.fragments.scatter(center,radius*1.2,impact);
    if(removed && (blast || speed>2)){
      const push=impact?impact.velocity.clone().multiplyScalar(.62):normal.clone().multiplyScalar(radius*1.3);
      if(blast)push.y+=radius*.70;
      this.impulses.push({center:xyz(center),velocity:xyz(push),radius});
      if(this.impulses.length>24)this.impulses.shift();
    }
    const amount=Math.min(chipCandidates.length,Math.ceil(removed*(impact ? .72 : blast ? .47 : .35)));
    let extra=0;
    for(let i=0;i<amount;i++){
      const {k,surface}=chipCandidates[i];
      const origin=new THREE.Vector3((xOf(k)+.5)*SIZE,(yOf(k)+.5)*SIZE,(zOf(k)+.5)*SIZE);
      this.fragments.spawn(origin,surface,center,blast,normal,impact);
      if((surface.material==='ceramic'||surface.material==='paper') && extra<24){
        const pieces=(surface.material==='ceramic'?5:3);
        this.emitPropFragments(origin,surface.material,surface.color.getHex(),pieces,impact?.velocity);
        extra+=pieces;
      }
    }
    removed+=this.damageSections(center,radius,strength,impact);
    return removed+(this.props?.damage(center,radius,strength,impact)??0);
  }

  private checkSupports() {
    const supported=new Set<number>();
    const loose=new Set<number>();
    const reachesGround=(seed:number,group:string):boolean=>{
      if(supported.has(seed))return true;
      if(loose.has(seed))return false;
      const base = this.foundations.get(group) ?? 0;
      const visited=new Set([seed]);
      let anchored=false;
      for(const k of visited){
        const y=yOf(k);
        if(y<=0||supported.has(k)){anchored=true;break;}
        // The bottom course of an elevated group still needs something under
        // it. Follow that support down, keeping each group's fracture separate.
        if(y<=base){
          const below=k-Y_STEP,bed=this.cells.get(below);
          if(bed&&bed.group!==group&&reachesGround(below,bed.group)){anchored=true;break;}
        }
        for(const step of NEIGHBORS){
          const next=k+step;
          if(!visited.has(next)&&this.cells.get(next)?.group===group)visited.add(next);
        }
      }
      for(const k of visited)(anchored?supported:loose).add(k);
      return anchored;
    };
    while(this.supportSeeds.size){
      const [group,seeds]=this.supportSeeds.entries().next().value!;
      this.supportSeeds.delete(group);
      for(const seed of seeds){
        if(this.cells.get(seed)?.group!==group||reachesGround(seed,group))continue;
        const piece=new Set([seed]);
        for(const k of piece)for(const step of NEIGHBORS){
          const next=k+step;
          if(!piece.has(next)&&this.cells.get(next)?.group===group)piece.add(next);
        }
        // A fixture carried by this component can lose its foundation even
        // when the explosion was several floors away from the fixture itself.
        for(const k of piece){
          const above=k+Y_STEP,fixture=this.cells.get(above);
          if(fixture&&fixture.group!==group){
            let next=this.supportSeeds.get(fixture.group);
            if(!next)this.supportSeeds.set(fixture.group,next=new Set());
            next.add(above);
          }
        }
        this.detach(piece);
      }
    }
  }

  private detach(keys: Set<number>) {
    const cluster = new Map<number, Surface>();
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity,-Infinity,-Infinity);
    const origin=new THREE.Vector3();
    for (const k of keys) {
      cluster.set(k, this.cells.get(k)!);
      const x = xOf(k), y = yOf(k), z = zOf(k);
      this.temp.set((x+.5)*SIZE, (y+.5)*SIZE, (z+.5)*SIZE);
      origin.add(this.temp);
      min.min(this.temp); max.max(this.temp);
      this.write(x, y, z);
    }
    origin.multiplyScalar(1/keys.size);
    const mesh = new THREE.Mesh(this.meshGeometry(keys, cluster, origin), this.materials);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.copy(origin); mesh.name = 'Detached voxel section';
    this.scene.add(mesh);
    const probes=this.sectionProbes(keys,origin);
    const extent=max.clone().sub(min), lever=Math.max(.45,extent.length());
    const velocity = new THREE.Vector3(rand(-.35,.35),-.25,rand(-.35,.35));
    const spin = new THREE.Vector3(rand(-1,1),rand(-.25,.25),rand(-1,1)).multiplyScalar(Math.min(1.3,.25+extent.y/lever));
    // A blow near one end turns the section around its centre of mass. Large spans resist the same blow.
    for(const impact of this.impulses){
      const hit=new THREE.Vector3(...impact.center), nearest=hit.clone().clamp(min,max);
      const weight=Math.max(0,1-hit.distanceTo(nearest)/(impact.radius+SIZE))/(1+Math.cbrt(keys.size)*.38);
      if(!weight)continue;
      const push=new THREE.Vector3(...impact.velocity).multiplyScalar(weight);
      velocity.add(push);spin.add(nearest.sub(origin).cross(push).multiplyScalar(3/(lever*lever)));
    }
    velocity.clampLength(0,5.8);spin.clampLength(0,2.6);
    const piece={mesh,cells:cluster,origin,velocity,spin,probes};
    this.positionSection(piece,false);this.falling.push(piece);
  }

  private sectionProbes(keys:ReadonlySet<number>,origin:THREE.Vector3){
    // Pick actual surface points so partially destroyed, irregular roofs don't rest on invisible corners.
    const probes: THREE.Vector3[] = [];
    for (const direction of [[0,-1,0],[1,-1,1],[1,-1,-1],[-1,-1,1],[-1,-1,-1],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]) {
      let best = -Infinity, bestK = 0;
      for (const k of keys) {
        const s = xOf(k)*direction[0] + yOf(k)*direction[1] + zOf(k)*direction[2];
        if (s > best) { best = s; bestK = k; }
      }
      probes.push(new THREE.Vector3((xOf(bestK)+.5)*SIZE, (yOf(bestK)+.5)*SIZE, (zOf(bestK)+.5)*SIZE).sub(origin));
    }
    return probes;
  }

  private unindexSection(piece:FallingPiece,pose:SectionPose){
    for(let z=pose.minZ;z<=pose.maxZ;z++)for(let x=pose.minX;x<=pose.maxX;x++){
      const key=sectionBin(x,z),bin=this.sectionBins.get(key);
      if(bin){bin.delete(piece);if(!bin.size)this.sectionBins.delete(key);}
    }
  }
  private positionSection(piece:FallingPiece,resting:boolean){
    const mesh=piece.mesh;
    mesh.updateMatrixWorld(true);
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    let pose=this.sections.get(piece);
    if(!pose){
      pose={bounds:new THREE.Box3(),toCells:new THREE.Matrix4(),resting,quietTime:0,bearing:false,minX:0,maxX:-1,minZ:0,maxZ:-1};
      this.sections.set(piece,pose);
    }
    pose.resting=resting;
    pose.bounds.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
    pose.toCells.copy(mesh.matrixWorld).invert();
    pose.toCells.elements[12]+=piece.origin.x;pose.toCells.elements[13]+=piece.origin.y;pose.toCells.elements[14]+=piece.origin.z;
    const minX=Math.floor(pose.bounds.min.x/4),minZ=Math.floor(pose.bounds.min.z/4);
    const maxX=Math.floor(pose.bounds.max.x/4),maxZ=Math.floor(pose.bounds.max.z/4);
    if(minX!==pose.minX||maxX!==pose.maxX||minZ!==pose.minZ||maxZ!==pose.maxZ){
      this.unindexSection(piece,pose);
      Object.assign(pose,{minX,maxX,minZ,maxZ});
      for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++){
        const key=sectionBin(x,z);
        let bin=this.sectionBins.get(key);if(!bin)this.sectionBins.set(key,bin=new Set());
        bin.add(piece);
      }
    }
    return pose;
  }
  private wakeSection(piece:FallingPiece){
    const pose=this.sections.get(piece)!;
    if(!pose.resting)return;
    pose.resting=false;pose.bearing=false;pose.quietTime=0;
    this.fragments.wakeInBounds(pose.bounds);
    this.falling.push(piece);this.supportsChanged=true;this.geometryRevision++;
  }
  // Cache the highest solid voxel in each square metre of a 4 m static chunk.
  // Changing or restoring cells invalidates the owning chunk in write().
  private staticColumnTop(tileX:number,tileZ:number,topChunk:number){
    let key=pack(tileX>>2,topChunk,tileZ>>2);
    const tile=(tileX&3)+4*(tileZ&3);
    for(let y=topChunk;y>=0;y--,key-=Y_STEP){
      const chunk=this.chunks.get(key);if(!chunk?.cells.size)continue;
      let tops=chunk.columnTops;
      if(!tops){
        tops=chunk.columnTops=new Uint8Array(16);
        for(const k of chunk.cells){
          const index=((xOf(k)>>2)&3)+4*((zOf(k)>>2)&3);
          tops[index]=Math.max(tops[index],(yOf(k)&15)+1);
        }
      }
      if(tops[tile])return y*4+tops[tile]*SIZE;
    }
    return 0;
  }

  private buildSupportTiles(piece:FallingPiece,bounds:THREE.Box3,minX:number,minZ:number,width:number,depth:number,penetration:number){
    const length=width*depth;
    if(this.supportTiles.length<length){
      this.supportTiles=new Float64Array(length);this.supportNeighbors=new Float64Array(length);this.gridSupportOnly=new Uint8Array(length);
    }
    const topChunk=Math.min(ORIGIN/CHUNK,Math.max(0,Math.floor((bounds.max.y+penetration)/4)));
    const flat=!this.terrain||this.terrain.flatGround?.(minX,minZ,minX+width,minZ+depth);
    for(let dz=0;dz<depth;dz++)for(let dx=0;dx<width;dx++){
      const x=minX+dx,z=minZ+dz;
      let onGrid=flat||this.terrain?.flatGround?.(x,z,x+1,z+1);
      let top=onGrid?this.staticColumnTop(x,z,topChunk):Infinity;
      const bin=this.sectionBins.get(sectionBin(x>>2,z>>2));
      if(bin)for(const other of bin){
        if(other===piece)continue;
        const pose=this.sections.get(other)!,b=pose.bounds;
        if((pose.resting||pose.bearing)&&b.max.x>=x&&b.min.x<=x+1&&b.max.z>=z&&b.min.z<=z+1){top=Math.max(top,b.max.y);onGrid=false;}
      }
      this.supportTiles[dx+dz*width]=top;
      this.gridSupportOnly[dx+dz*width]=onGrid?1:0;
    }
    // A rotated quarter-metre face can cross into a neighbouring tile. Bound
    // all nine tiles so its inset corner can still find a one-voxel support.
    const raw=this.supportTiles;
    for(let z=1;z<depth-1;z++)for(let x=1;x<width-1;x++){
      const i=x+z*width;
      this.supportNeighbors[i]=Math.max(raw[i-width-1],raw[i-width],raw[i-width+1],raw[i-1],raw[i],raw[i+1],raw[i+width-1],raw[i+width],raw[i+width+1]);
    }
  }

  // Downward-facing voxel faces are the support footprint at this rotation.
  // Test their centre and inset corners so a narrow column can carry a wide slab.
  private supportLift(piece:FallingPiece,penetration:number,firstOnly=false){
    const mesh=piece.mesh,m=mesh.matrixWorld.elements,position=mesh.geometry.getAttribute('position'),normal=mesh.geometry.getAttribute('normal');
    const contact=this.contact;
    contact.clear();
    const bounds=this.sections.get(piece)!.bounds,minX=Math.floor(bounds.min.x)-1,minZ=Math.floor(bounds.min.z)-1;
    const width=Math.floor(bounds.max.x)-minX+2,depth=Math.floor(bounds.max.z)-minZ+2;
    const useTiles=position.count>=1024&&width*depth<=8192;
    if(useTiles)this.buildSupportTiles(piece,bounds,minX,minZ,width,depth,penetration);
    const faceReachY=SIZE*.5*(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]))+.025001;
    for(let i=0;i<position.count;i+=4){
      if(m[1]*normal.getX(i)+m[5]*normal.getY(i)+m[9]*normal.getZ(i)>=-.00001)continue;
      const cx=(position.getX(i)+position.getX(i+2))*.5,cy=(position.getY(i)+position.getY(i+2))*.5,cz=(position.getZ(i)+position.getZ(i+2))*.5;
      if(useTiles){
        const tx=Math.floor(m[0]*cx+m[4]*cy+m[8]*cz+m[12])-minX,tz=Math.floor(m[2]*cx+m[6]*cy+m[10]*cz+m[14])-minZ;
        const lowest=m[1]*cx+m[5]*cy+m[9]*cz+m[13]-faceReachY;
        if(lowest>this.supportNeighbors[tx+tz*width])continue;
      }
      for(let j=-1;j<4;j++){
        const x=j<0?cx:cx*.008+position.getX(i+j)*.992;
        const y=j<0?cy:cy*.008+position.getY(i+j)*.992;
        const z=j<0?cz:cz*.008+position.getZ(i+j)*.992;
        const wx=m[0]*x+m[4]*y+m[8]*z+m[12],wy=m[1]*x+m[5]*y+m[9]*z+m[13],wz=m[2]*x+m[6]*y+m[10]*z+m[14];
        if(useTiles&&wy>=0){
          const tile=Math.floor(wx)-minX+(Math.floor(wz)-minZ)*width;
          if(wy-.025>this.supportTiles[tile]+.000001)continue;
          // Static voxel tops and flat ground lie on the quarter-metre grid.
          // Keep the full query for tilted, load-bearing or terrain surfaces.
          if(this.gridSupportOnly[tile]&&Math.floor((wy+penetration+.000001)/SIZE)*SIZE<wy-.025)continue;
        }
        const h=wy<0?0:this.highestSurface(wx,wz,wy+penetration,wy-.025,piece);
        if(h!==null){if(firstOnly)return h-wy;contact.add(wx,h,wz,h-wy);}
      }
    }
    if(Number.isFinite(contact.lift))contact.resolve(mesh.position);
    return contact.lift;
  }
  private sweptIntoWall(piece:FallingPiece,previous:THREE.Matrix4){
    const a=previous.elements,b=piece.mesh.matrixWorld.elements;
    const blocked=(x:number,y:number,z:number)=>this.cells.has(pack(Math.floor(x/SIZE),Math.floor(y/SIZE),Math.floor(z/SIZE)))||this.sectionAt(x,y,z,piece,true);
    for(const p of piece.probes){
      const px=a[0]*p.x+a[4]*p.y+a[8]*p.z+a[12],pz=a[2]*p.x+a[6]*p.y+a[10]*p.z+a[14];
      const x=b[0]*p.x+b[4]*p.y+b[8]*p.z+b[12],y=b[1]*p.x+b[5]*p.y+b[9]*p.z+b[13],z=b[2]*p.x+b[6]*p.y+b[10]*p.z+b[14];
      const dx=x-px,dz=z-pz,distance=Math.hypot(dx,dz);if(distance<.0001)continue;
      const edgeX=dx*(SIZE*.49/distance),edgeZ=dz*(SIZE*.49/distance);
      if(blocked(x+edgeX,y,z+edgeZ)&&!blocked(px+edgeX,y,pz+edgeZ))return true;
    }
    return false;
  }
  private restSection(piece:FallingPiece,lift?:number){
    piece.velocity.set(0,0,0);piece.spin.set(0,0,0);
    piece.mesh.position.y+=lift??0;
    const pose=this.positionSection(piece,true);
    if(lift!==undefined&&pose.bounds.min.y<0){
      const vertex=piece.mesh.geometry.getAttribute('position'),m=piece.mesh.matrixWorld.elements;
      let lowest=Infinity;
      for(let i=0;i<vertex.count;i++)lowest=Math.min(lowest,m[1]*vertex.getX(i)+m[5]*vertex.getY(i)+m[9]*vertex.getZ(i)+m[13]);
      if(lowest<0){piece.mesh.position.y-=lowest;this.positionSection(piece,true);}
    }
  }

  private nearbySections(center:THREE.Vector3,radius:number){
    const found=new Set<FallingPiece>();
    if(!this.sections.size)return found;
    for(let z=Math.floor((center.z-radius)/4);z<=Math.floor((center.z+radius)/4);z++)
      for(let x=Math.floor((center.x-radius)/4);x<=Math.floor((center.x+radius)/4);x++){
        const bin=this.sectionBins.get(sectionBin(x,z));if(bin)for(const piece of bin)found.add(piece);
      }
    return found;
  }
  private kickSection(piece:FallingPiece,center:THREE.Vector3,velocity:THREE.Vector3){
    const weight=1/(1+.58*Math.cbrt(piece.cells.size));
    const push=velocity.clone().multiplyScalar(weight);
    piece.velocity.add(push);piece.velocity.y+=Math.min(1.9,.20+push.length()*.42);
    const arm=center.clone().sub(piece.mesh.position),span=piece.mesh.geometry.boundingSphere?.radius??1;
    piece.spin.add(arm.cross(push).multiplyScalar(1.35/Math.max(.25,span*span)));
    piece.velocity.clampLength(0,8);piece.spin.clampLength(0,3);
  }
  private damageSections(center:THREE.Vector3,radius:number,strength:number,impact?:Impact){
    let removed=0,emitted=0;
    const local=new THREE.Vector3(),point=new THREE.Vector3(),normal=new THREE.Vector3();
    const blast=radius>=1&&!impact;
    for(const piece of this.nearbySections(center,radius+SIZE)){
      const pose=this.sections.get(piece)!;
      if(pose.bounds.distanceToPoint(center)>radius+SIZE)continue;
      local.copy(center).applyMatrix4(pose.toCells);
      let cut=false;
      for(let y=Math.floor((local.y-radius)/SIZE);y<=Math.floor((local.y+radius)/SIZE);y++)
        for(let z=Math.floor((local.z-radius)/SIZE);z<=Math.floor((local.z+radius)/SIZE);z++)
          for(let x=Math.floor((local.x-radius)/SIZE);x<=Math.floor((local.x+radius)/SIZE);x++){
            const k=pack(x,y,z),s=piece.cells.get(k);if(!s)continue;
            point.set((x+.5)*SIZE,(y+.5)*SIZE,(z+.5)*SIZE);
            const reach=radius*(1-Math.max(0,1-strength)*toughness[s.material]);if(point.distanceToSquared(local)>reach*reach)continue;
            piece.cells.delete(k);removed++;cut=true;
            point.sub(piece.origin).applyMatrix4(piece.mesh.matrixWorld);
            if(emitted<36&&(emitted===0||Math.random()<.28)){
              this.fragments.spawn(point.clone(),s,center,blast,normal.copy(point).sub(center).normalize(),impact);emitted++;
            }
          }
      if(!cut)continue;
      this.unindexSection(piece,pose);this.sections.delete(piece);this.supportsChanged=true;
      const index=this.falling.indexOf(piece);if(index>=0)this.falling.splice(index,1);
      this.fragments.wakeInBounds(pose.bounds);piece.mesh.removeFromParent();piece.mesh.geometry.dispose();
      // Fracture in the body's original cell coordinates, then transform the surviving
      // components back to the exact damage-time pose. Each gets its own centre of rotation.
      const remaining=new Set(piece.cells.keys());
      while(remaining.size){
        const first=remaining.values().next().value!,keys=new Set([first]);remaining.delete(first);
        for(const k of keys)for(const d of NEIGHBORS)if(remaining.delete(k+d))keys.add(k+d);
        const cells=new Map<number,Surface>(),origin=new THREE.Vector3();
        for(const k of keys){
          cells.set(k,piece.cells.get(k)!);origin.add(point.set((xOf(k)+.5)*SIZE,(yOf(k)+.5)*SIZE,(zOf(k)+.5)*SIZE));
        }
        origin.multiplyScalar(1/keys.size);
        const mesh=new THREE.Mesh(this.meshGeometry(keys,cells,origin),this.materials);
        mesh.position.copy(origin).sub(piece.origin).applyMatrix4(piece.mesh.matrixWorld);
        mesh.quaternion.copy(piece.mesh.quaternion);mesh.castShadow=mesh.receiveShadow=true;mesh.name=piece.mesh.name;
        this.scene.add(mesh);
        const spin=piece.spin.clone(),velocity=piece.velocity.clone().add(point.copy(mesh.position).sub(piece.mesh.position).cross(spin).negate());
        const part={mesh,cells,origin,velocity,spin,probes:this.sectionProbes(keys,origin)};
        if(impact&&impact.velocity.length()>1.5)this.kickSection(part,center,impact.velocity);
        else if(blast){
          const outward=point.copy(mesh.position).sub(center).normalize().multiplyScalar(radius*2);outward.y+=radius*.56;
          this.kickSection(part,center,outward);
        }
        this.positionSection(part,false);this.falling.push(part);
      }
      this.geometryRevision++;
    }
    return removed;
  }

  update(dt: number): void {
    if(this.supportSeeds.size)this.checkSupports();
    this.impulses.length=0;
    if(this.supportsChanged){
      // If a support is itself a detached section, wake everything it carried in
      // the same tick, regardless of insertion order.
      do {
        this.supportsChanged=false;
        for(const [piece,pose] of this.sections){
          if(pose.resting&&(!Number.isFinite(this.supportLift(piece,.018))||!this.contact.stable))this.wakeSection(piece);
        }
      }while(this.supportsChanged);
    }
    for(let i=this.falling.length-1;i>=0;i--){
      const piece=this.falling[i],mesh=piece.mesh;
      const span=mesh.geometry.boundingSphere?.radius??1;
      const travel=dt*(piece.velocity.length()+dt*14+piece.spin.length()*span);
      const steps=Math.max(1,Math.min(16,Math.ceil(Math.max(travel/.09,dt*60)))),delta=dt/steps;
      for(let j=0;j<steps;j++){
        this.previousPose.copy(mesh.matrixWorld);this.previousRotation.copy(mesh.quaternion);
        piece.velocity.y-=14*delta;
        mesh.position.addScaledVector(piece.velocity,delta);
        const angularSpeed=piece.spin.length();
        if(angularSpeed>0){
          this.angularAxis.copy(piece.spin).multiplyScalar(1/angularSpeed);
          mesh.quaternion.premultiply(this.angularStep.setFromAxisAngle(this.angularAxis,angularSpeed*delta)).normalize();
        }
        mesh.updateMatrixWorld(true);
        if(this.sweptIntoWall(piece,this.previousPose)){
          mesh.position.x=this.previousPose.elements[12];mesh.position.z=this.previousPose.elements[14];
          mesh.quaternion.copy(this.previousRotation);piece.velocity.x*=-.08;piece.velocity.z*=-.08;piece.spin.multiplyScalar(.18);
        }
        const pose=this.positionSection(piece,false);
        const lift=this.supportLift(piece,Math.min(SIZE*.9,travel/steps+.008));
        if(!Number.isFinite(lift)||(piece.velocity.y>0&&lift<.002)){
          pose.quietTime=0;pose.bearing=false;continue;
        }
        if(lift>0){mesh.position.y+=lift;this.positionSection(piece,false);}
        respondToContact(piece.velocity,piece.spin,mesh.position,pose.bounds,this.contact,delta);
        pose.bearing=this.contact.stable&&Math.abs(piece.velocity.y)<.35;
        const quiet=pose.bearing&&piece.velocity.lengthSq()<.028&&piece.spin.length()*span<.16;
        pose.quietTime=quiet?pose.quietTime+delta:0;
        if(pose.quietTime>=.16){
          // Store the exact Euler representation used by saved games once it settles.
          mesh.rotation.set(mesh.rotation.x,mesh.rotation.y,mesh.rotation.z);
          this.restSection(piece,Math.min(0,lift));this.falling.splice(i,1);this.geometryRevision++;break;
        }
      }
    }
    this.fragments.update(dt,this.hasWaterFlow?.()===false?undefined:this.waterFlow);
    if(this.dirty.size)this.flush();
  }

  captureCheckpoint(): WorldCheckpoint {
    const palette: WorldCheckpoint['palette'] = [];
    const indices = new Map<Surface, number>();
    const encode = (cells: Map<number, Surface>): CellSnapshot => {
      const keys = new Float64Array(cells.size), surfaces = new Uint32Array(cells.size);
      let i = 0;
      for (const [key, surface] of cells) {
        let index = indices.get(surface);
        if (index === undefined) {
          index = palette.length;
          palette.push({ hex: surface.color.getHex(), kind: surface.material, group: surface.group, ...(surface.paint?{paint:surface.paint}:{}) });
          indices.set(surface, index);
        }
        keys[i] = key; surfaces[i++] = index;
      }
      return { keys, surfaces };
    };
    const cells = encode(this.cells);
    const falling = [...this.sections].map(([p,pose]) => ({
      ...(pose.resting?{resting:true}:{}),preserveMesh:true,
      cells: encode(p.cells), origin: xyz(p.origin), position: xyz(p.mesh.position), rotation: xyz(p.mesh.rotation),
      velocity: xyz(p.velocity), spin: xyz(p.spin), probes: p.probes.map(xyz),
    }));
    const groups = new Set(palette.map(s => s.group));
    return {
      version: 1, cells, palette, falling, rubble: this.fragments.captureCheckpoint(), rubbleGroup: this.rubbleGroup,
      foundations: [...this.foundations].filter(([name]) => groups.has(name)),
      supportSeeds: [...this.supportSeeds].map(([name, seeds]) => [name, Float64Array.from(seeds)]),
      impulses:this.impulses.map(i=>({center:[...i.center],velocity:[...i.velocity],radius:i.radius})),
    };
  }

  restoreCheckpoint(saved: WorldCheckpoint, retiredGroups?: ReadonlySet<string>): void {
    // Decode first: an incomplete or incompatible record cannot partly replace the live voxel world.
    const invalid = () => { throw new Error('The voxel checkpoint is incompatible or damaged.'); };
    if (saved?.version !== 1 || !Array.isArray(saved.palette) || saved.palette.length > 500_000 ||
      !Array.isArray(saved.falling) || !Array.isArray(saved.foundations) || !Array.isArray(saved.supportSeeds) ||
      !Number.isSafeInteger(saved.rubbleGroup) || saved.rubbleGroup < 0) invalid();
    const palette: Surface[] = saved.palette.map(s => {
      if (!s || !Object.hasOwn(toughness,s.kind) || typeof s.group !== 'string' || s.group.length > 512 ||
          !Number.isInteger(s.hex) || s.hex < 0 || s.hex > 0xffffff) invalid();
      if(s.paint&&(!Number.isSafeInteger(s.paint.source)||!Number.isInteger(s.paint.turn)||!cubeTurns[s.paint.turn]))invalid();
      return { color: new THREE.Color(s.hex), material: s.kind, group: s.group, paint:s.paint };
    });
    let count = 0;
    const validKey = (key:number) => Number.isSafeInteger(key) && key >= 0 && key < Z_STEP*Y_STEP;
    const decode = (cells: CellSnapshot) => {
      if (!(cells?.keys instanceof Float64Array) || !(cells.surfaces instanceof Uint32Array) ||
          cells.keys.length !== cells.surfaces.length || (count += cells.keys.length) > 500_000) invalid();
      const result = new Map<number,Surface>();
      for (let i=0;i<cells.keys.length;i++) {
        if (!validKey(cells.keys[i]) || cells.surfaces[i]>=palette.length) invalid();
        const surface=palette[cells.surfaces[i]];
        if(!retiredGroups?.has(surface.group))result.set(cells.keys[i],surface);
      }
      return result;
    };
    const cells=decode(saved.cells);
    const sections=saved.falling.map(p => {
      if (!p || (p.preserveMesh!==undefined&&typeof p.preserveMesh!=='boolean') || (p.resting!==undefined&&typeof p.resting!=='boolean') || ![p.origin,p.position,p.rotation,p.velocity,p.spin].every(triple) || !Array.isArray(p.probes) ||
          p.probes.length > 32 || !p.probes.every(triple)) invalid();
      if([...p.origin,...p.position].some(v=>Math.abs(v)>ORIGIN*SIZE*4))invalid();
      return { snapshot:p, cells:decode(p.cells) };
    });
    for(const [name,base] of saved.foundations)if(typeof name!=='string'||!Number.isSafeInteger(base))invalid();
    for(const [name,seeds] of saved.supportSeeds)if(typeof name!=='string'||!(seeds instanceof Float64Array)||!seeds.every(validKey))invalid();
    const rubble=saved.rubble;
    if(saved.impulses && (!Array.isArray(saved.impulses)||saved.impulses.length>24||!saved.impulses.every(i=>triple(i.center)&&triple(i.velocity)&&Number.isFinite(i.radius)&&i.radius>0)))invalid();
    if(!rubble || !Array.isArray(rubble.slots) || rubble.slots.length>FRAGMENT_LIMIT || !Number.isInteger(rubble.next) ||
      rubble.next<0 || rubble.next>=FRAGMENT_LIMIT || (rubble.slots.length<FRAGMENT_LIMIT && rubble.next!==rubble.slots.length))invalid();
    for(const f of rubble.slots)if(!f || ![f.position,f.velocity,f.size,f.rotation,f.spin,f.tint].every(triple) ||
      !Number.isInteger(f.bounces) || typeof f.asleep!=='boolean' || (f.support!==null && !Number.isSafeInteger(f.support)) ||
      (f.material!==undefined&&!Object.hasOwn(motion,f.material))||(f.age!==undefined&&!Number.isFinite(f.age))||
      (f.afloat!==undefined&&typeof f.afloat!=='boolean'))invalid();

    for(const chunk of this.chunks.values())if(chunk.mesh){chunk.mesh.removeFromParent();chunk.mesh.geometry.dispose();}
    for(const p of this.sections.keys()){p.mesh.removeFromParent();p.mesh.geometry.dispose();}
    this.sections.clear();this.sectionBins.clear();this.supportsChanged=false;
    this.chunks.clear();this.cells.clear();this.dirty.clear();this.surfaces.clear();this.falling.length=0;
    this.foundations.clear();this.supportSeeds.clear();this.rubbleGroup=saved.rubbleGroup;
    this.movedPaint.clear();
    for(const map of [cells,...sections.map(s=>s.cells)])for(const [key,s] of map)if(s.paint){
      this.movedPaint.set(s.paint.source,{key,group:s.group,turn:s.paint.turn});
    }
    this.impulses.length=0;
    for(const i of saved.impulses??[])this.impulses.push({center:[...i.center],velocity:[...i.velocity],radius:i.radius});
    for(const s of palette)if(!retiredGroups?.has(s.group))this.surfaces.set(`${s.color.getHex()}/${s.material}/${s.group}`,s);
    for(const [name,base] of saved.foundations)if(!retiredGroups?.has(name))this.foundations.set(name,base);
    for(const [name,seeds] of saved.supportSeeds)if(!retiredGroups?.has(name))this.supportSeeds.set(name,new Set(seeds));
    for(const [key,surface] of cells)this.write(xOf(key),yOf(key),zOf(key),surface);
    for(const {snapshot:p,cells:cluster} of sections){
      if(!cluster.size)continue;
      const origin=new THREE.Vector3(...p.origin);
      const mesh=new THREE.Mesh(this.meshGeometry(cluster.keys(),cluster,origin),this.materials);
      mesh.name='Detached voxel section';mesh.castShadow=mesh.receiveShadow=true;
      mesh.position.set(...p.position);mesh.rotation.set(...p.rotation);
      this.scene.add(mesh);
      const piece={mesh,cells:cluster,origin,velocity:new THREE.Vector3(...p.velocity),spin:new THREE.Vector3(...p.spin),probes:p.probes.map(v=>new THREE.Vector3(...v))};
      if(p.resting)this.restSection(piece);
      else{this.positionSection(piece,false);this.falling.push(piece);}
    }
    this.fragments.restoreCheckpoint(rubble);
    // Older saves could put a slab to sleep the instant one corner touched.
    // Recheck its footprint once the complete stack has been restored.
    this.supportsChanged=this.sections.size>0;
    if(!this.dirty.size)this.geometryRevision++;
    this.flush();
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) {
      if (!chunk.mesh) continue;
      this.scene.remove(chunk.mesh); chunk.mesh.geometry.dispose();
    }
    for(const piece of this.sections.keys()){piece.mesh.removeFromParent();piece.mesh.geometry.dispose();}
    this.sections.clear();this.sectionBins.clear();
    this.fragments.dispose();
    this.materials.forEach(m => m.dispose());
    this.terrainMaterials.forEach(m => m.dispose());
    this.cells.clear(); this.chunks.clear(); this.dirty.clear(); this.surfaces.clear(); this.supportSeeds.clear(); this.foundations.clear();
    this.falling.length=0;
  }
}
