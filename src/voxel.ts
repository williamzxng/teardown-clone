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
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number; life: number; color: THREE.Color; }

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
  private readonly chipMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), 288);
  private readonly chips: Chip[] = [];
  private readonly temp = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private rubbleGroup = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.chipMesh.name = 'Flying voxel fragments';
    this.chipMesh.frustumCulled = false;
    this.chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chipMesh.count = 0;
    scene.add(this.chipMesh);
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
    const chipCount = Math.min(54, Math.ceil(6 + radius * 13));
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
    for (const {k, surface} of chipCandidates) {
      const x = (xOf(k)+.5)*SIZE, y = (yOf(k)+.5)*SIZE, z = (zOf(k)+.5)*SIZE;
      const scale = (1.8 + Math.random()*2.5) / Math.max(.2, Math.hypot(x-center.x,y-center.y,z-center.z));
      this.chips.push({ x,y,z, vx: (x-center.x)*scale, vy: 1.6+Math.random()*3+Math.max(0,(y-center.y)*scale), vz:(z-center.z)*scale,
        size: SIZE*(.20+Math.random()*.55), age:0, life:.55+Math.random()*1.2, color:surface.color });
    }
    if (this.chips.length > 288) this.chips.splice(0, this.chips.length - 288);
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
    if (this.chips.length || this.chipMesh.count) {
      for (let i = this.chips.length-1; i >= 0; i--) {
        const p = this.chips[i];
        p.age += dt;
        if (p.age >= p.life) { this.chips.splice(i,1); continue; }
        p.vy -= 14*dt; p.x += p.vx*dt; p.y += p.vy*dt; p.z += p.vz*dt;
        if (p.y < p.size*.5) { p.y=p.size*.5; p.vy=Math.abs(p.vy)*.23; p.vx*=.77; p.vz*=.77; }
      }
      for (let i=0; i<this.chips.length; i++) {
        const p=this.chips[i];
        this.dummy.position.set(p.x,p.y,p.z);
        this.dummy.rotation.set(p.age*p.vx,p.age*p.vz,p.age*2);
        this.dummy.scale.setScalar(p.size*Math.min(1,(p.life-p.age)*5)); this.dummy.updateMatrix();
        this.chipMesh.setMatrixAt(i,this.dummy.matrix); this.chipMesh.setColorAt(i,p.color);
      }
      this.chipMesh.count=this.chips.length; this.chipMesh.instanceMatrix.needsUpdate=true;
      if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate=true;
    }
    if (this.dirty.size) this.flush();
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) {
      if (!chunk.mesh) continue;
      this.scene.remove(chunk.mesh); chunk.mesh.geometry.dispose();
    }
    for (const piece of this.falling) { this.scene.remove(piece.mesh); piece.mesh.geometry.dispose(); }
    this.scene.remove(this.chipMesh);
    this.chipMesh.geometry.dispose(); (this.chipMesh.material as THREE.Material).dispose(); this.chipMesh.dispose();
    this.materials.forEach(m => m.dispose());
    this.cells.clear(); this.chunks.clear(); this.dirty.clear(); this.surfaces.clear(); this.supportSeeds.clear(); this.foundations.clear();
    this.chips.length=0; this.falling.length=0;
  }
}
