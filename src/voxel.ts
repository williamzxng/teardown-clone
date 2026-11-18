import * as THREE from 'three';

export type MaterialKind = 'brick' | 'wood' | 'glass' | 'metal' | 'plaster' | 'stone' | 'foliage';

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
const toughness: Record<MaterialKind,number> = { brick: .73, wood: .44, glass: .18, metal: .94, plaster: .45, stone: .88, foliage: .26 };

interface Surface { color: THREE.Color; material: MaterialKind; group: string; }
interface RayHit { point: THREE.Vector3; normal: THREE.Vector3; material: MaterialKind; }
interface Chunk { cells: Set<number>; mesh?: THREE.Mesh; }
interface FallingPiece {
  mesh: THREE.Mesh;
  cells: Map<number, Surface>;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  probes: THREE.Vector3[];
}
interface Fragment {
  slot: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  size: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
  bounces: number;
  support: number | null;
  bin: number | null;
}

interface CellSnapshot { keys: Float64Array; surfaces: Uint32Array; }
interface FragmentSnapshot {
  position: Triple; velocity: Triple; size: Triple; rotation: Triple; spin: Triple; tint: Triple;
  bounces: number; support: number | null; asleep: boolean;
}
interface RubbleSnapshot { next: number; slots: FragmentSnapshot[]; }
interface SectionSnapshot {
  cells: CellSnapshot; origin: Triple; position: Triple; rotation: Triple;
  velocity: Triple; spin: Triple; probes: Triple[];
}
export interface WorldCheckpoint {
  version: 1;
  cells: CellSnapshot;
  palette: { hex: number; kind: MaterialKind; group: string }[];
  foundations: [string, number][];
  supportSeeds: [string, Float64Array][];
  falling: SectionSnapshot[];
  rubble: RubbleSnapshot;
  rubbleGroup: number;
}

const xyz = (v: THREE.Vector3 | THREE.Euler): Triple => [v.x, v.y, v.z];
const triple = (v: unknown): v is Triple => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

// Full-sized masonry, broken boards, sheet metal and shards share a chipped-corner silhouette.
const fragmentDimensions: Record<MaterialKind, Triple> = {
  brick: [.57,.22,.29], wood: [.95,.13,.26], glass: [.39,.043,.21], metal: [.67,.09,.37],
  plaster: [.45,.13,.28], stone: [.49,.32,.40], foliage: [.34,.17,.30],
};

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

class RubbleField {
  private readonly mesh = new THREE.InstancedMesh(fragmentGeometry(),new THREE.MeshLambertMaterial({vertexColors:true}),FRAGMENT_LIMIT);
  private readonly slots: Fragment[] = [];
  private readonly moving = new Set<Fragment>();
  private readonly bins = new Map<number,Set<Fragment>>();
  private readonly supports = new Map<number,Set<Fragment>>();
  private readonly transform = new THREE.Object3D();
  private readonly shade = new THREE.Color();
  private nextSlot = 0;

  constructor(scene: THREE.Scene,private readonly occupied: (x:number,y:number,z:number)=>boolean) {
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
    if(p.bin===null)return;
    this.unindex(this.bins,p.bin,p); this.unindex(this.supports,p.support,p);
    p.bin=p.support=null;
    p.bounces=0; this.moving.add(p);
    this.supportRemoved(-p.slot-1);
  }

  supportRemoved(key: number) {
    const atop=this.supports.get(key);
    if(!atop)return;
    this.supports.delete(key);
    for(const p of atop)this.wake(p);
  }

  scatter(center: THREE.Vector3,radius: number) {
    // Only nearby sleeping pieces are examined, once per explosion.
    const reach=radius*1.35, near: Fragment[]=[];
    for(let z=Math.floor((center.z-reach)/BIN_SIZE);z<=Math.floor((center.z+reach)/BIN_SIZE);z++){
      for(let x=Math.floor((center.x-reach)/BIN_SIZE);x<=Math.floor((center.x+reach)/BIN_SIZE);x++){
        const pieces=this.bins.get(pack(x,0,z));
        if(pieces)for(const p of pieces)if(p.position.distanceToSquared(center)<reach*reach)near.push(p);
      }
    }
    for(const p of near){
      this.wake(p);
      p.velocity.copy(p.position).sub(center).normalize().multiplyScalar(rand(1.5,4.8));
      p.velocity.y=rand(1.8,4.4); p.spin.set(rand(-4,4),rand(-4,4),rand(-3,3));
    }
  }

  spawn(key: number,surface: Surface,center: THREE.Vector3,blast: boolean,normal: THREE.Vector3) {
    const slot=this.nextSlot;
    this.nextSlot=(slot+1)%FRAGMENT_LIMIT;
    const old=this.slots[slot];
    if(old){this.wake(old);this.moving.delete(old);}
    const position=new THREE.Vector3((xOf(key)+.5)*SIZE,(yOf(key)+.5)*SIZE,(zOf(key)+.5)*SIZE);
    const dimensions=fragmentDimensions[surface.material];
    // Most fragments drop close to the breach. Occasional heavy pieces skip into the street.
    const heavy=blast && Math.random()<.27;
    const scale=blast ? (heavy?rand(1.14,1.62):rand(.64,1.07)) : rand(.32,.71);
    const size=new THREE.Vector3(dimensions[0]*rand(.85,1.20),dimensions[1]*rand(.85,1.18),dimensions[2]*rand(.78,1.13)).multiplyScalar(scale);
    const velocity=position.clone().sub(center);
    velocity.y=0; velocity.addScaledVector(normal,rand(.7,2.5)); velocity.x+=rand(-.8,.8);velocity.z+=rand(-.8,.8);
    velocity.normalize().multiplyScalar(blast ? (Math.random()<.28?rand(3.4,6.1):rand(.55,2.6)) : rand(.4,1.6));
    velocity.y=blast ? rand(1.1,5.5) : rand(.6,2.4);
    const p: Fragment={slot,position,velocity,size,rotation:new THREE.Euler(rand(-.8,.8),rand(-Math.PI,Math.PI),rand(-.8,.8),'YXZ'),
      spin:new THREE.Vector3(rand(-8,8),rand(-6,6),rand(-7,7)),bounces:0,support:null,bin:null};
    this.slots[slot]=p;this.moving.add(p);this.matrix(p);
    this.mesh.count=this.slots.length;
    this.mesh.setColorAt(slot,this.shade.copy(surface.color).multiplyScalar(rand(.86,1.10)));
    this.mesh.instanceMatrix.needsUpdate=true;this.mesh.instanceColor!.needsUpdate=true;
  }

  private groundUnder(p: Fragment,oldBottom: number,newBottom: number) {
    const {x,z}=p.position;
    let height=0, support:number|null=null;
    const gx=Math.floor(x/SIZE),gz=Math.floor(z/SIZE);
    for(let y=Math.floor((oldBottom+.025)/SIZE);y>=Math.max(0,Math.floor(newBottom/SIZE));y--){
      if(this.occupied(x,(y+.5)*SIZE,z)){height=(y+1)*SIZE;support=pack(gx,y,gz);break;}
    }
    const bin=binAt(x,z);
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const neighbors=this.bins.get(bin+dz*Z_STEP+dx);
      if(!neighbors)continue;
      for(const other of neighbors){
        const top=other.position.y+other.size.y*.50;
        if(top<=height || top>oldBottom+.06 || top<newBottom)continue;
        const a=x-other.position.x,b=z-other.position.z;
        const cos=Math.cos(other.rotation.y),sin=Math.sin(other.rotation.y);
        if(Math.abs(a*cos-b*sin)>(other.size.x+p.size.z)*.40 || Math.abs(a*sin+b*cos)>(other.size.z+p.size.z)*.40)continue;
        height=top;support=-other.slot-1;
      }
    }
    return {height,support};
  }

  update(dt: number) {
    if(!this.moving.size || dt<=0)return;
    const steps=Math.max(1,Math.ceil(dt/.025)),step=dt/steps;
    for(const p of this.moving){
      const pos=p.position,v=p.velocity;
      for(let i=0;i<steps;i++){
        const nextX=pos.x+v.x*step,nextZ=pos.z+v.z*step;
        if(this.occupied(nextX,pos.y,pos.z))v.x*=-.3;else pos.x=nextX;
        if(this.occupied(pos.x,pos.y,nextZ))v.z*=-.3;else pos.z=nextZ;
        v.y-=13.8*step;
        const half=p.size.y*.5,oldBottom=pos.y-half;
        let nextY=pos.y+v.y*step;
        p.rotation.x+=p.spin.x*step;p.rotation.y+=p.spin.y*step;p.rotation.z+=p.spin.z*step;
        if(v.y>0 && this.occupied(pos.x,nextY+half,pos.z)){v.y*=-.23;nextY=pos.y;}
        if(v.y<=0){
          const floor=this.groundUnder(p,oldBottom,nextY-half);
          if(nextY-half<=floor.height){
            pos.y=floor.height+half;
            if(p.bounces<2 && -v.y>1.7){
              p.bounces++;v.y*=-rand(.20,.35);v.x*=.53;v.z*=.53;p.spin.multiplyScalar(.51);continue;
            }
            // Stop on a broad face. The yaw and gentle lean keep the heap irregular.
            p.rotation.x=rand(-.055,.055);p.rotation.z=rand(-.06,.06);v.set(0,0,0);
            p.bin=binAt(pos.x,pos.z);p.support=floor.support;
            this.index(this.bins,p.bin,p);if(p.support!==null)this.index(this.supports,p.support,p);
            this.moving.delete(p);break;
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
          support: p.support, asleep: p.bin !== null,
        };
      }),
    };
  }

  restoreCheckpoint(saved: RubbleSnapshot) {
    this.slots.length=0;this.moving.clear();this.bins.clear();this.supports.clear();
    this.nextSlot=saved.next;
    saved.slots.forEach((f,slot) => {
      const p:Fragment={slot,position:new THREE.Vector3(...f.position),velocity:new THREE.Vector3(...f.velocity),
        size:new THREE.Vector3(...f.size),rotation:new THREE.Euler(...f.rotation,'YXZ'),spin:new THREE.Vector3(...f.spin),
        bounces:f.bounces,support:f.support,bin:f.asleep?binAt(f.position[0],f.position[2]):null};
      this.slots.push(p);
      if(p.bin===null)this.moving.add(p);
      else {
        this.index(this.bins,p.bin,p);
        if(p.support!==null)this.index(this.supports,p.support,p);
      }
      this.matrix(p);this.mesh.setColorAt(slot,this.shade.setRGB(...f.tint));
    });
    this.mesh.count=this.slots.length;this.mesh.instanceMatrix.needsUpdate=true;
    if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;
  }

  dispose() {
    this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh.dispose();
    this.slots.length=0;this.moving.clear();this.bins.clear();this.supports.clear();
  }
}

export class VoxelWorld {
  private readonly cells = new Map<number, Surface>();
  private readonly chunks = new Map<number, Chunk>();
  private readonly dirty = new Set<number>();
  private readonly surfaces = new Map<string, Surface>();
  private readonly foundations = new Map<string, number>();
  private readonly supportSeeds = new Map<string, Set<number>>();
  private readonly falling: FallingPiece[] = [];
  private readonly materials = [
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .52, depthWrite: false }),
  ];
  private readonly fragments: RubbleField;
  private readonly temp = new THREE.Vector3();
  private rubbleGroup = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.fragments=new RubbleField(scene,(x,y,z)=>this.solidAt(x,y,z));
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
      chunk?.cells.delete(k);
      this.fragments.supportRemoved(k);
    }
    this.dirty.add(ck);
    if ((x & 15) === 0) this.dirty.add(ck - 1);
    if ((x & 15) === 15) this.dirty.add(ck + 1);
    if ((y & 15) === 0) this.dirty.add(ck - Y_STEP);
    if ((y & 15) === 15) this.dirty.add(ck + Y_STEP);
    if ((z & 15) === 0) this.dirty.add(ck - Z_STEP);
    if ((z & 15) === 15) this.dirty.add(ck + Z_STEP);
  }

  solidAt(x: number, y: number, z: number): boolean {
    return this.cells.has(pack(Math.floor(x / SIZE), Math.floor(y / SIZE), Math.floor(z / SIZE)));
  }

  raycast(origin: THREE.Vector3, direction: THREE.Vector3, max: number): RayHit | null {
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
      const cell = this.cells.get(pack(x, y, z));
      if (cell) return {
        point: new THREE.Vector3(origin.x + dx * distance, origin.y + dy * distance, origin.z + dz * distance),
        normal: new THREE.Vector3(hitX, hitY, hitZ), material: cell.material,
      };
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

  flush(): void {
    for (const key of this.dirty) {
      const chunk = this.chunks.get(key);
      if (!chunk) continue;
      chunk.mesh?.geometry.dispose();
      if (!chunk.cells.size) {
        if (chunk.mesh) this.scene.remove(chunk.mesh);
        this.chunks.delete(key);
        continue;
      }
      const geometry = this.meshGeometry(chunk.cells, this.cells);
      if (chunk.mesh) chunk.mesh.geometry = geometry;
      else {
        chunk.mesh = new THREE.Mesh(geometry, this.materials);
        chunk.mesh.castShadow = chunk.mesh.receiveShadow = true;
        chunk.mesh.name = 'Destructible town';
        this.scene.add(chunk.mesh);
      }
    }
    this.dirty.clear();
  }

  damage(center: THREE.Vector3, radius: number, strength = 1): number {
    if (radius <= 0 || strength <= 0) return 0;
    let removed = 0;
    const chipCandidates: { k: number; surface: Surface }[] = [];
    const blast=radius>=1;
    const chipCount=blast?Math.min(165,Math.ceil(32+radius*30)):Math.max(2,Math.ceil(6*radius));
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
    const amount=Math.min(chipCandidates.length,Math.ceil(removed * (blast ? .47 : .35)));
    for(let i=0;i<amount;i++){
      const {k,surface}=chipCandidates[i];
      this.fragments.spawn(k,surface,center,blast,normal);
    }
    return removed;
  }

  private checkSupports() {
    for (const [group, seeds] of this.supportSeeds) {
      const supported = new Set<number>();
      const base = this.foundations.get(group) ?? 0;
      for (const seed of seeds) {
        if (supported.has(seed) || this.cells.get(seed)?.group !== group) continue;
        const queue = [seed], visited = new Set([seed]);
        let anchored = false;
        for (let i = 0; i < queue.length && !anchored; i++) {
          const k = queue[i];
          if (yOf(k) <= base || supported.has(k)) { anchored = true; break; }
          for (const d of NEIGHBORS) {
            const next = k + d;
            if (!visited.has(next) && this.cells.get(next)?.group === group) {
              visited.add(next); queue.push(next);
            }
          }
        }
        if (anchored) for (const k of visited) supported.add(k);
        else this.detach(visited);
      }
    }
    this.supportSeeds.clear();
  }

  private detach(keys: Set<number>) {
    const cluster = new Map<number, Surface>();
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity,-Infinity,-Infinity);
    for (const k of keys) {
      cluster.set(k, this.cells.get(k)!);
      const x = xOf(k), y = yOf(k), z = zOf(k);
      this.temp.set((x+.5)*SIZE, (y+.5)*SIZE, (z+.5)*SIZE);
      min.min(this.temp); max.max(this.temp);
      this.write(x, y, z);
    }
    const origin = min.clone().add(max).multiplyScalar(.5);
    const mesh = new THREE.Mesh(this.meshGeometry(keys, cluster, origin), this.materials);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.copy(origin); mesh.name = 'Detached voxel section';
    this.scene.add(mesh);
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
    const velocity = new THREE.Vector3((Math.random()-.5)*.8, -.25, (Math.random()-.5)*.8);
    const spin = new THREE.Vector3(.3 + Math.random()*.45, (Math.random()-.5)*.23, (Math.random()-.5)*.8);
    this.falling.push({mesh, cells:cluster, origin, velocity, spin, probes});
  }

  private settle(piece: FallingPiece) {
    const group = `rubble-${++this.rubbleGroup}`;
    const reused = new Map<Surface, Surface>();
    let minY = Infinity;
    for (const [key, original] of piece.cells) {
      this.temp.set((xOf(key)+.5)*SIZE, (yOf(key)+.5)*SIZE, (zOf(key)+.5)*SIZE).sub(piece.origin).applyQuaternion(piece.mesh.quaternion).add(piece.mesh.position);
      const x = Math.floor(this.temp.x / SIZE), y = Math.max(0,Math.floor(this.temp.y / SIZE)), z = Math.floor(this.temp.z / SIZE);
      if (this.cells.has(pack(x, y, z))) continue;
      let surface = reused.get(original);
      if (!surface) { surface = { ...original, group }; reused.set(original, surface); }
      this.write(x, y, z, surface);
      minY = Math.min(minY, y);
    }
    this.foundations.set(group, minY);
    this.scene.remove(piece.mesh);
    piece.mesh.geometry.dispose();
  }

  update(dt: number): void {
    if (this.supportSeeds.size) this.checkSupports();
    for (let i = this.falling.length-1; i >= 0; i--) {
      const piece = this.falling[i], mesh = piece.mesh;
      piece.velocity.y -= 14 * dt;
      mesh.position.addScaledVector(piece.velocity, dt);
      mesh.rotation.x += piece.spin.x*dt; mesh.rotation.y += piece.spin.y*dt; mesh.rotation.z += piece.spin.z*dt;
      let landed = false;
      for (const probe of piece.probes) {
        this.temp.copy(probe).applyQuaternion(mesh.quaternion).add(mesh.position);
        if (this.temp.y < SIZE*.5 || this.solidAt(this.temp.x, this.temp.y-.11, this.temp.z)) { landed = true; break; }
      }
      if (landed) { this.settle(piece); this.falling.splice(i,1); }
    }
    this.fragments.update(dt);
    if (this.dirty.size) this.flush();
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
          palette.push({ hex: surface.color.getHex(), kind: surface.material, group: surface.group });
          indices.set(surface, index);
        }
        keys[i] = key; surfaces[i++] = index;
      }
      return { keys, surfaces };
    };
    const cells = encode(this.cells);
    const falling = this.falling.map(p => ({
      cells: encode(p.cells), origin: xyz(p.origin), position: xyz(p.mesh.position), rotation: xyz(p.mesh.rotation),
      velocity: xyz(p.velocity), spin: xyz(p.spin), probes: p.probes.map(xyz),
    }));
    const groups = new Set(palette.map(s => s.group));
    return {
      version: 1, cells, palette, falling, rubble: this.fragments.captureCheckpoint(), rubbleGroup: this.rubbleGroup,
      foundations: [...this.foundations].filter(([name]) => groups.has(name)),
      supportSeeds: [...this.supportSeeds].map(([name, seeds]) => [name, Float64Array.from(seeds)]),
    };
  }

  restoreCheckpoint(saved: WorldCheckpoint): void {
    // Decode first: an incomplete or incompatible record cannot partly replace the live voxel world.
    const invalid = () => { throw new Error('The voxel checkpoint is incompatible or damaged.'); };
    if (saved?.version !== 1 || !Array.isArray(saved.palette) || saved.palette.length > 500_000 ||
      !Array.isArray(saved.falling) || !Array.isArray(saved.foundations) || !Array.isArray(saved.supportSeeds) ||
      !Number.isSafeInteger(saved.rubbleGroup) || saved.rubbleGroup < 0) invalid();
    const palette: Surface[] = saved.palette.map(s => {
      if (!s || !Object.hasOwn(toughness,s.kind) || typeof s.group !== 'string' || s.group.length > 512 ||
          !Number.isInteger(s.hex) || s.hex < 0 || s.hex > 0xffffff) invalid();
      return { color: new THREE.Color(s.hex), material: s.kind, group: s.group };
    });
    let count = 0;
    const validKey = (key:number) => Number.isSafeInteger(key) && key >= 0 && key < Z_STEP*Y_STEP;
    const decode = (cells: CellSnapshot) => {
      if (!(cells?.keys instanceof Float64Array) || !(cells.surfaces instanceof Uint32Array) ||
          cells.keys.length !== cells.surfaces.length || (count += cells.keys.length) > 500_000) invalid();
      const result = new Map<number,Surface>();
      for (let i=0;i<cells.keys.length;i++) {
        if (!validKey(cells.keys[i]) || cells.surfaces[i]>=palette.length) invalid();
        result.set(cells.keys[i],palette[cells.surfaces[i]]);
      }
      return result;
    };
    const cells=decode(saved.cells);
    const sections=saved.falling.map(p => {
      if (!p || ![p.origin,p.position,p.rotation,p.velocity,p.spin].every(triple) || !Array.isArray(p.probes) ||
          p.probes.length > 32 || !p.probes.every(triple)) invalid();
      return { snapshot:p, cells:decode(p.cells) };
    });
    for(const [name,base] of saved.foundations)if(typeof name!=='string'||!Number.isSafeInteger(base))invalid();
    for(const [name,seeds] of saved.supportSeeds)if(typeof name!=='string'||!(seeds instanceof Float64Array)||!seeds.every(validKey))invalid();
    const rubble=saved.rubble;
    if(!rubble || !Array.isArray(rubble.slots) || rubble.slots.length>FRAGMENT_LIMIT || !Number.isInteger(rubble.next) ||
      rubble.next<0 || rubble.next>=FRAGMENT_LIMIT || (rubble.slots.length<FRAGMENT_LIMIT && rubble.next!==rubble.slots.length))invalid();
    for(const f of rubble.slots)if(!f || ![f.position,f.velocity,f.size,f.rotation,f.spin,f.tint].every(triple) ||
      !Number.isInteger(f.bounces) || typeof f.asleep!=='boolean' || (f.support!==null && !Number.isSafeInteger(f.support)))invalid();

    for(const chunk of this.chunks.values())if(chunk.mesh){chunk.mesh.removeFromParent();chunk.mesh.geometry.dispose();}
    for(const p of this.falling){p.mesh.removeFromParent();p.mesh.geometry.dispose();}
    this.chunks.clear();this.cells.clear();this.dirty.clear();this.surfaces.clear();this.falling.length=0;
    this.foundations.clear();this.supportSeeds.clear();this.rubbleGroup=saved.rubbleGroup;
    for(const s of palette)this.surfaces.set(`${s.color.getHex()}/${s.material}/${s.group}`,s);
    for(const [name,base] of saved.foundations)this.foundations.set(name,base);
    for(const [name,seeds] of saved.supportSeeds)this.supportSeeds.set(name,new Set(seeds));
    for(const [key,surface] of cells)this.write(xOf(key),yOf(key),zOf(key),surface);
    for(const {snapshot:p,cells:cluster} of sections){
      const origin=new THREE.Vector3(...p.origin);
      const mesh=new THREE.Mesh(this.meshGeometry(cluster.keys(),cluster,origin),this.materials);
      mesh.name='Detached voxel section';mesh.castShadow=mesh.receiveShadow=true;
      mesh.position.set(...p.position);mesh.rotation.set(...p.rotation);
      this.scene.add(mesh);
      this.falling.push({mesh,cells:cluster,origin,velocity:new THREE.Vector3(...p.velocity),spin:new THREE.Vector3(...p.spin),probes:p.probes.map(v=>new THREE.Vector3(...v))});
    }
    this.fragments.restoreCheckpoint(rubble);
    this.flush();
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) {
      if (!chunk.mesh) continue;
      this.scene.remove(chunk.mesh); chunk.mesh.geometry.dispose();
    }
    for (const piece of this.falling) { this.scene.remove(piece.mesh); piece.mesh.geometry.dispose(); }
    this.fragments.dispose();
    this.materials.forEach(m => m.dispose());
    this.cells.clear(); this.chunks.clear(); this.dirty.clear(); this.surfaces.clear(); this.supportSeeds.clear(); this.foundations.clear();
    this.falling.length=0;
  }
}
