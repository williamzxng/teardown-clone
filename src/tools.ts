import * as THREE from 'three';
import type { VoxelWorld } from './voxel';

const forward = new THREE.Vector3(0, 0, -1);
const outward = new THREE.Vector3(0, 0, 1);
const up = new THREE.Vector3(0, 1, 0);
const ground = 0.015;

// Each prop becomes a single vertex-coloured mesh, including the small paint chips.
class BlockModel {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private unit = new THREE.BoxGeometry();

  block(x: number, y: number, z: number, w: number, h: number, d: number, hex: number) {
    const p = this.unit.getAttribute('position');
    const n = this.unit.getAttribute('normal');
    const offset = this.positions.length / 3;
    const color = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) {
      this.positions.push(x + p.getX(i) * w, y + p.getY(i) * h, z + p.getZ(i) * d);
      this.normals.push(n.getX(i), n.getY(i), n.getZ(i));
      const shade = n.getY(i) < 0 ? 0.81 : n.getY(i) > 0 ? 1.04 : 0.94;
      this.colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
    const indices = this.unit.getIndex()!;
    for (let i = 0; i < indices.count; i++) this.indices.push(indices.getX(i) + offset);
  }

  finish(material: THREE.Material) {
    this.unit.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, material);
  }
}

function glove(m: BlockModel, x: number, y: number, z: number) {
  m.block(x + 0.020, y - 0.015, z + 0.015, 0.105, 0.104, 0.102, 0x635545);
  m.block(x + 0.051, y - 0.008, z + 0.015, 0.054, 0.080, 0.088, 0x88745c);
  m.block(x - 0.021, y + 0.023, z + 0.055, 0.074, 0.032, 0.045, 0x9a8467);
  for (let i = 0; i < 3; i++) {
    m.block(x - 0.026, y + 0.012 - i * 0.027, z - 0.030, 0.048, 0.023, 0.052, 0x84735c);
  }
  m.block(x + 0.040, y - 0.063, z + 0.044, 0.093, 0.042, 0.098, 0x3c4946);
  m.block(x + 0.056, y - 0.119, z + 0.070, 0.115, 0.101, 0.125, 0xbd883c);
  m.block(x + 0.066, y - 0.15, z + 0.080, 0.119, 0.021, 0.129, 0xe8bd6a);
}

function hammer(material: THREE.Material) {
  const m = new BlockModel();
  m.block(0, -0.047, 0, .055, .61, .061, 0xa97842);
  m.block(-.018, -.038, .0308, .009, .27, .002, 0xc99352);
  m.block(.010, .086, .031, .005, .116, .002, 0x855e37);
  m.block(.025, .023, .003, .007, .148, .022, 0xc99253);
  m.block(0, -.232, 0, .064, .209, .071, 0x393e39);
  for (let i = 0; i < 7; i++) m.block(0, -.32 + i * .029, 0, .068, .007, .075, 0x5f6254);
  m.block(0, -.342, 0, .071, .021, .078, 0xc09548);
  m.block(0, .184, 0, .068, .070, .071, 0x57594e);
  m.block(0, .228, 0, .191, .1, .101, 0x46555a);
  m.block(0, .230, 0, .119, .116, .112, 0x485356);
  for (const side of [-1, 1]) {
    m.block(side * .100, .228, 0, .040, .096, .102, 0x576165);
    m.block(side * .133, .228, 0, .037, .113, .119, 0x5f6a6d);
    m.block(side * .155, .228, 0, .012, .102, .105, 0x879091);
    m.block(side * .147, .272, .046, .012, .016, .015, 0x9aa3a1);
    m.block(side * .112, .277, -.025, .011, .006, .026, 0x798487);
  }
  m.block(-.006, .234, .057, .074, .042, .004, 0xc99f4b);
  m.block(-.018, .233, .060, .009, .019, .002, 0x4c5148);
  m.block(.004, .233, .060, .019, .009, .002, 0x4c5148);
  m.block(0, .292, 0, .045, .014, .046, 0x765937);
  m.block(0, .300, 0, .012, .006, .033, 0x889091);
  glove(m, 0, -.183, 0);
  return m.finish(material);
}

function shotgun(material: THREE.Material) {
  const m = new BlockModel();
  m.block(0, -.018, .072, .09, .081, .244, 0x895836);
  m.block(0, -.043, .162, .102, .091, .110, 0x9d6c40);
  m.block(0, -.045, .224, .112, .105, .022, 0x414844);
  m.block(0, .013, -.088, .105, .093, .176, 0x586267);
  m.block(0, .056, -.104, .084, .019, .149, 0x697478);
  m.block(0, .027, -.303, .064, .060, .345, 0x424e51);
  m.block(0, .027, -.456, .074, .071, .046, 0x687476);
  m.block(0, -.018, -.265, .042, .040, .22, 0x68716d);
  m.block(0, -.013, -.265, .089, .066, .143, 0xa87645);
  for (let i = 0; i < 6; i++) m.block(0, -.009, -.328 + i * .024, .094, .062, .009, 0x714d33);
  m.block(.054, .020, -.090, .004, .031, .07, 0x323e40);
  m.block(.058, .019, -.078, .004, .016, .042, 0xc3a265);
  m.block(0, .071, -.425, .019, .023, .017, 0xd79b49);
  m.block(0, .065, -.114, .047, .013, .019, 0x343e3d);
  m.block(0, -.063, -.016, .065, .095, .054, 0x765139);
  glove(m, 0, -.075, -.014);
  return m.finish(material);
}

function launcher(material: THREE.Material) {
  const m = new BlockModel();
  const tube = (z: number, depth: number, width: number, h: number, color: number) => {
    m.block(0, .012, z, width, h * .62, depth, color);
    m.block(0, .012, z, width * .68, h, depth, color);
    m.block(0, .012, z, width * .87, h * .85, depth, color);
  };
  tube(-.093, .575, .205, .204, 0x667862);
  tube(.165, .060, .225, .222, 0x48564e);
  tube(.122, .017, .219, .216, 0xa89a64);
  tube(-.177, .030, .210, .212, 0x45544b);
  tube(-.355, .047, .224, .223, 0x44524b);
  tube(-.298, .021, .213, .213, 0xd3ac54);
  m.block(-.064, .100, -.204, .023, .070, .063, 0x485954);
  m.block(-.064, .143, -.203, .040, .022, .055, 0xc2b074);
  m.block(.094, .018, -.065, .017, .057, .122, 0xd0b97f);
  for (let i = 0; i < 3; i++) m.block(.104, .02, -.103 + i * .027, .008, .031, .012, 0x59665a);
  m.block(0, -.098, -.037, .066, .115, .069, 0x47544a);
  m.block(0, -.094, .145, .101, .05, .080, 0x644f3a);
  glove(m, .012, -.127, -.014);
  return m.finish(material);
}

function tnt(material: THREE.Material, hand: boolean) {
  const m = new BlockModel();
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * .063;
    m.block(x, 0, 0, .064, .203, .064, i === 1 ? 0xbd533b : 0xa74432);
    m.block(x, .009, .033, .044, .178, .008, i === 1 ? 0xd7704a : 0xc45b40);
    m.block(x, .105, 0, .051, .011, .053, 0xc89764);
  }
  for (const y of [-.063, .061]) m.block(0, y, 0, .201, .026, .084, 0x665c47);
  m.block(0, .004, .052, .108, .076, .027, 0xd4b880);
  m.block(0, .013, .069, .067, .027, .007, 0x3e4943);
  m.block(.017, .013, .074, .018, .011, .005, 0xe8b65f);
  m.block(-.041, .126, 0, .014, .035, .015, 0xcba954);
  m.block(-.020, .144, 0, .054, .014, .015, 0xe4be65);
  m.block(.010, .123, 0, .014, .042, .015, 0xcba954);
  if (hand) glove(m, .062, -.064, -.006);
  return m.finish(material);
}

type SoundName = 'swing' | 'hit' | 'glass' | 'shot' | 'launch' | 'plant' | 'blast' | 'bell';

class WorkshopAudio {
  private context?: AudioContext;
  private noise?: AudioBuffer;
  private master?: GainNode;
  muted = false;

  play(name: SoundName, volume = 1) {
    if (this.muted || typeof AudioContext === 'undefined') return;
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = 0.44;
      this.master.connect(this.context.destination);
      const sampleCount = this.context.sampleRate;
      this.noise = this.context.createBuffer(1, sampleCount, sampleCount);
      const samples = this.noise.getChannelData(0);
      let seed = 311;
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[i] = seed / 2147483648 - 1;
      }
    }
    const ctx = this.context;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const start = ctx.currentTime;
    const fade = (t: number, duration: number, gain: number) => {
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, t);
      envelope.gain.exponentialRampToValueAtTime(Math.max(.0002, gain * volume), t + .006);
      envelope.gain.exponentialRampToValueAtTime(.0001, t + duration);
      envelope.connect(this.master!);
      return envelope;
    };
    const tone = (frequency: number, end: number, duration: number, gain: number, delay = 0, wave: OscillatorType = 'sine') => {
      const t = start + delay;
      const oscillator = ctx.createOscillator();
      const envelope = fade(t, duration, gain);
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, t);
      oscillator.frequency.exponentialRampToValueAtTime(end, t + duration);
      oscillator.connect(envelope);
      oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
      oscillator.start(t); oscillator.stop(t + duration);
    };
    const hiss = (hz: number, end: number, duration: number, gain: number, delay = 0) => {
      const t = start + delay;
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const envelope = fade(t, duration, gain);
      source.buffer = this.noise!;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(hz, t);
      filter.frequency.exponentialRampToValueAtTime(end, t + duration);
      source.connect(filter); filter.connect(envelope);
      source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
      source.start(t); source.stop(t + duration);
    };
    switch (name) {
      case 'swing': hiss(1300, 470, .13, .28); break;
      case 'hit': tone(150, 45, .19, .75); hiss(3100, 360, .17, .58); break;
      case 'glass': hiss(8900, 2500, .22, .48); tone(2020, 1490, .13, .17); tone(3140, 2560, .15, .12, .043); break;
      case 'shot': hiss(7900, 250, .34, .93); tone(142, 39, .22, .74); hiss(2700, 800, .11, .33, .28); break;
      case 'launch': tone(171, 58, .27, .50, 0, 'triangle'); hiss(5000, 320, .48, .65); break;
      case 'plant': hiss(1900, 490, .12, .36); tone(590, 630, .065, .11, .08); break;
      case 'blast': tone(109, 32, .62, .84); hiss(5400, 170, .72, .98); hiss(1550, 330, .28, .26, .11); break;
      case 'bell': tone(1060, 1055, .87, .30); tone(1665, 1658, .56, .17); tone(2763, 2750, .35, .10); break;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.context) this.master.gain.setTargetAtTime(muted ? 0 : .44, this.context.currentTime, .025);
  }

  dispose() { if (this.context) void this.context.close().catch(() => {}); }
}

interface Particle {
  position: THREE.Vector3; velocity: THREE.Vector3; color: THREE.Color;
  lifetime: number; age: number; size: number; spin: number;
}

class Bits {
  private entries: Particle[] = [];
  private next = 0;
  private transform = new THREE.Object3D();
  private mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;

  constructor(scene: THREE.Scene, private capacity: number, private smoke: boolean) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({
      transparent: smoke, opacity: smoke ? .43 : 1, depthWrite: !smoke, toneMapped: true,
    }), capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = smoke ? 'Tool dust' : 'Tool sparks';
    scene.add(this.mesh);
  }

  emit(position: THREE.Vector3, velocity: THREE.Vector3, hex: number, lifetime: number, size: number, spin: number) {
    const particle = {position: position.clone(), velocity, color: new THREE.Color(hex), lifetime, age: 0, size, spin};
    if (this.entries.length < this.capacity) this.entries.push(particle);
    else { this.entries[this.next] = particle; this.next = (this.next + 1) % this.capacity; }
  }

  update(dt: number) {
    let write = 0;
    for (const p of this.entries) {
      p.age += dt;
      if (p.age >= p.lifetime) continue;
      this.entries[write] = p;
      p.position.addScaledVector(p.velocity, dt);
      p.velocity.y += (this.smoke ? 1.2 : -6.4) * dt;
      p.velocity.multiplyScalar(Math.exp(-dt * (this.smoke ? 2.7 : 1.1)));
      const t = p.age / p.lifetime;
      const size = p.size * (this.smoke ? (.5 + t) : 1) * Math.min(1, (1 - t) * 4);
      this.transform.position.copy(p.position);
      this.transform.scale.setScalar(size);
      this.transform.rotation.set(p.spin + p.age, p.spin * p.age, .3 * p.spin + p.age);
      this.transform.updateMatrix();
      this.mesh.setMatrixAt(write, this.transform.matrix);
      this.mesh.setColorAt(write, p.color);
      write++;
    }
    this.entries.length = write;
    this.mesh.count = write;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent(); this.mesh.dispose();
    this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}

type Rocket = {mesh: THREE.Mesh; direction: THREE.Vector3; age: number; trail: number};
type Charge = {mesh: THREE.Mesh; lamp: THREE.Mesh; anchor: THREE.Vector3; falling: boolean; vy: number};
const surfaces: Record<string, number[]> = {
  brick: [0xbf7f59, 0xb96f4f, 0xc99d81], wood: [0xd3a673, 0xa78051, 0xcc975d],
  glass: [0xabddd6, 0xd1e8df, 0x91c0c4], metal: [0xfad884, 0x9faeab, 0xe9bb68],
  plaster: [0xd7ceb6, 0xc7b79c, 0xe3dabf], stone: [0xa9a99c, 0xb8b5a8, 0xa3a091],
  foliage: [0x899859, 0xa2ae63, 0x778951],
};

export class Toolbelt {
  removed = 0;
  get charges() { return this.planted.length; }

  private active = 0;
  private mount = new THREE.Group();
  private material = new THREE.MeshLambertMaterial({vertexColors: true, emissive: 0x181911, emissiveIntensity: .28});
  private models: THREE.Mesh[];
  private rocketPrototype: THREE.Mesh;
  private chargePrototype: THREE.Mesh;
  private lampMaterial = new THREE.MeshBasicMaterial({color: 0xffb946, toneMapped: false});
  private lampGeometry = new THREE.BoxGeometry(.036, .019, .010);
  private rockets: Rocket[] = [];
  private planted: Charge[] = [];
  private dust: Bits;
  private sparks: Bits;
  private sound = new WorkshopAudio();
  private timer = 0;
  private motion = 0;
  private bob = 0;
  private action = 0;
  private swap = 0;
  private cooldown = 0;
  private seed = 90475;

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private world: VoxelWorld) {
    this.models = [hammer(this.material), shotgun(this.material), launcher(this.material), tnt(this.material, true)];
    this.models.forEach((model, i) => { model.visible = !i; this.mount.add(model); });
    this.mount.name = 'First-person tool';
    this.camera.add(this.mount);
    this.dust = new Bits(scene, 160, true);
    this.sparks = new Bits(scene, 160, false);
    const rocket = new BlockModel();
    rocket.block(0, 0, 0, .14, .14, .44, 0x7f8969);
    rocket.block(0, 0, -.236, .122, .122, .086, 0xc57c43);
    rocket.block(0, 0, -.297, .075, .075, .052, 0xd7ac69);
    rocket.block(0, 0, .165, .27, .036, .125, 0x5b695e);
    rocket.block(0, 0, .165, .035, .27, .125, 0x5b695e);
    rocket.block(0, 0, .236, .100, .100, .10, 0xffb65d);
    this.rocketPrototype = rocket.finish(this.material);
    this.chargePrototype = tnt(this.material, false);
    this.update(0, false);
  }

  setVisible(visible: boolean) { this.mount.visible = visible; }
  setMuted(muted: boolean) { this.sound.setMuted(muted); }
  ringBell() { this.sound.play('bell'); }

  select(index: number) {
    if (!Number.isInteger(index) || index < 0 || index > 3 || index === this.active) return;
    this.active = index;
    this.models.forEach((model, i) => { model.visible = i === index; });
    this.action = 0; this.swap = 1;
    this.cooldown = Math.min(this.cooldown, .12);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private trace(origin: THREE.Vector3, dir: THREE.Vector3, range: number) {
    const hit = this.world.raycast(origin, dir, range);
    if (dir.y < -.0001) {
      const distance = (ground - origin.y) / dir.y;
      if (distance >= 0 && distance < range && (!hit || distance < origin.distanceTo(hit.point))) {
        return {point: origin.clone().addScaledVector(dir, distance), normal: up.clone(), material: 'stone'};
      }
    }
    return hit;
  }

  use() {
    if (this.cooldown > 0) return;
    const position = this.camera.getWorldPosition(new THREE.Vector3());
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    this.cooldown = [.40, .48, .63, .24][this.active];
    this.action = 1;
    switch (this.active) {
      case 0: {
        const hit = this.trace(position, direction, 3.1);
        this.sound.play('swing');
        if (hit) {
          this.removed += this.world.damage(hit.point.clone().addScaledVector(hit.normal, -.10), .56, 1);
          this.impact(hit.point, hit.normal, hit.material, 9);
          this.sound.play(hit.material === 'glass' ? 'glass' : 'hit', .87);
        }
        break;
      }
      case 1: {
        this.sound.play('shot');
        const rotation = this.camera.getWorldQuaternion(new THREE.Quaternion());
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation);
        const vertical = up.clone().applyQuaternion(rotation);
        const muzzle = new THREE.Vector3(0, .03, -.49).applyMatrix4(this.models[1].matrixWorld);
        this.sparks.emit(muzzle, direction.clone().multiplyScalar(1.5), 0xffda88, .055, .15, this.timer);
        this.dust.emit(muzzle, direction.clone().multiplyScalar(1.7), 0xc3b79a, .36, .12, this.timer);
        // Resolve a single spread against the pre-shot scene before removing any cells.
        const hits = [];
        for (let i = 0; i < 9; i++) {
          const angle = i * 2.39996 + this.timer * .31;
          const spread = .071 * Math.sqrt(i / 8);
          const ray = direction.clone().addScaledVector(right, Math.cos(angle) * spread)
            .addScaledVector(vertical, Math.sin(angle) * spread).normalize();
          const hit = this.trace(position, ray, 47);
          if (hit) hits.push(hit);
        }
        for (const hit of hits) {
          this.removed += this.world.damage(hit.point.clone().addScaledVector(hit.normal, -.085), .34, .81);
          this.impact(hit.point, hit.normal, hit.material, 3);
        }
        if (hits.some(hit => hit.material === 'glass')) this.sound.play('glass', .65);
        break;
      }
      case 2: {
        this.sound.play('launch');
        const initial = this.trace(position, direction, .65);
        if (initial) { this.explode(initial.point, 2.8); break; }
        const mesh = this.rocketPrototype.clone();
        mesh.position.copy(position).addScaledVector(direction, .65);
        mesh.quaternion.setFromUnitVectors(forward, direction);
        this.scene.add(mesh);
        this.rockets.push({mesh, direction, age: 0, trail: 0});
        break;
      }
      case 3: {
        const hit = this.trace(position, direction, 4.0);
        if (!hit) break;
        const mesh = this.chargePrototype.clone();
        mesh.scale.setScalar(1.45);
        mesh.position.copy(hit.point).addScaledVector(hit.normal, .088);
        mesh.quaternion.setFromUnitVectors(outward, hit.normal);
        const lamp = new THREE.Mesh(this.lampGeometry, this.lampMaterial);
        lamp.position.set(-.014, .011, .076); mesh.add(lamp);
        this.scene.add(mesh);
        this.planted.push({mesh, lamp, anchor: hit.point.clone().addScaledVector(hit.normal, -.04), falling: false, vy: 0});
        this.sound.play('plant');
        break;
      }
    }
  }

  detonate() {
    if (!this.planted.length) return;
    const pending = this.planted.splice(0);
    for (let i = 0; i < pending.length; i++) {
      this.explode(pending[i].mesh.position, 3.35, i < 2);
      pending[i].mesh.removeFromParent();
    }
  }

  private impact(point: THREE.Vector3, normal: THREE.Vector3, material: string, count: number) {
    const palette = surfaces[material] || surfaces.stone;
    for (let i = 0; i < count; i++) {
      const velocity = new THREE.Vector3(this.random() - .5, this.random() * .95, this.random() - .5)
        .multiplyScalar(2.7).addScaledVector(normal, 1.6 * this.random());
      if (i % 3 === 0) this.dust.emit(point, velocity, palette[i % 3], .45 + this.random() * .30, .12 + this.random() * .15, i);
      else this.sparks.emit(point, velocity, palette[i % 3], .16 + this.random() * .21, .035 + this.random() * .06, i);
    }
  }

  private explode(position: THREE.Vector3, radius: number, audible = true) {
    this.removed += this.world.damage(position, radius, 1);
    if (audible) {
      const distance = this.camera.getWorldPosition(new THREE.Vector3()).distanceTo(position);
      this.sound.play('blast', Math.max(.19, 1 / (1 + distance * .053)));
    }
    const fire = [0xffbf58, 0xffce71, 0xeb8b43, 0xffde98];
    const dust = [0x978b74, 0xa99c86, 0x827966, 0xaca593];
    for (let i = 0; i < 42; i++) {
      const direction = new THREE.Vector3(this.random() - .5, this.random() * 1.25 - .37, this.random() - .5).normalize();
      const start = position.clone().addScaledVector(direction, this.random() * radius * .45);
      const speed = 1 + this.random();
      if (i < 22) this.dust.emit(start, direction.clone().multiplyScalar(speed * 3.3), dust[i % 4], .6 + this.random() * .7, .45 + this.random() * .44, i);
      else this.sparks.emit(start, direction.multiplyScalar(speed * 5.7), fire[i % 4], .15 + this.random() * .3, .12 + this.random() * .26, i);
    }
  }

  update(dt: number, moving: boolean) {
    this.timer += dt;
    this.motion += dt * (moving ? 9.4 : 2.1);
    this.bob += ((moving ? 1 : 0) - this.bob) * Math.min(1, dt * 8);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.action = Math.max(0, this.action - dt / [.37, .31, .39, .23][this.active]);
    this.swap = Math.max(0, this.swap - dt * 5);
    const motionX = Math.sin(this.motion) * .012 * this.bob;
    const motionY = Math.cos(this.motion * 2) * .009 * this.bob;
    const widthAtTool = .65 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * .5) * this.camera.aspect;
    const kick = Math.sin(this.action * Math.PI) * this.action;
    if (this.active === 0) {
      this.mount.position.set(widthAtTool * .60 + motionX - kick * .205, -.243 + motionY - this.swap * .22 - kick * .024, -.65 - kick * .12);
      this.mount.rotation.set(-.12 - kick * .92, -.51 + kick * .24, .26 + kick * .83);
    } else {
      const isCharge = this.active === 3;
      const x = widthAtTool * (isCharge ? .51 : .43);
      this.mount.position.set(x + motionX, -.207 + motionY - this.swap * .19 + kick * .025, -.48 + kick * .12);
      this.mount.rotation.set(.035 + kick * .18, isCharge ? -.32 : .075, isCharge ? -.14 : -.055);
    }
    this.mount.updateWorldMatrix(true, true);

    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt; r.trail -= dt;
      const step = dt * 19;
      const hit = this.trace(r.mesh.position, r.direction, step);
      if (hit || r.age > 5) {
        if (hit) this.explode(hit.point, 2.8);
        r.mesh.removeFromParent(); this.rockets.splice(i, 1); continue;
      }
      r.mesh.position.addScaledVector(r.direction, step);
      if (r.trail <= 0) {
        r.trail = .037;
        this.dust.emit(r.mesh.position, new THREE.Vector3(0, .55, 0), 0xd9cbb4, .49, .22, this.timer);
      }
    }
    for (const charge of this.planted) {
      charge.lamp.visible = Math.sin(this.timer * 9) > -.25;
      const p = charge.mesh.position;
      if (!charge.falling && charge.anchor.y > ground && !this.world.solidAt(charge.anchor.x, charge.anchor.y, charge.anchor.z)) charge.falling = true;
      if (charge.falling && p.y > .14) {
        charge.vy -= 9.8 * dt;
        const next = Math.max(.14, p.y + charge.vy * dt);
        if (this.world.solidAt(p.x, next - .10, p.z)) charge.vy = 0;
        else p.y = next;
      }
    }
    this.dust.update(dt); this.sparks.update(dt);
  }

  dispose() {
    this.mount.removeFromParent();
    this.models.forEach(model => model.geometry.dispose());
    this.rocketPrototype.geometry.dispose(); this.chargePrototype.geometry.dispose();
    this.rockets.forEach(rocket => rocket.mesh.removeFromParent());
    this.planted.forEach(charge => charge.mesh.removeFromParent());
    this.material.dispose(); this.lampGeometry.dispose(); this.lampMaterial.dispose();
    this.dust.dispose(); this.sparks.dispose(); this.sound.dispose();
  }
}
