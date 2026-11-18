import * as THREE from 'three';
import type { VoxelWorld } from './voxel';

const forward = new THREE.Vector3(0, 0, -1);
const up = new THREE.Vector3(0, 1, 0);
const down = new THREE.Vector3(0, -1, 0);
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

function pistol(material: THREE.Material) {
  const m = new BlockModel();
  m.block(0, -.040, .020, .063, .151, .081, 0x364b50);
  for (let i = 0; i < 4; i++) m.block(0, -.093 + i * .023, .021, .068, .008, .082, 0x577075);
  m.block(0, -.121, .024, .076, .021, .091, 0x2b3537);
  m.block(0, .044, -.045, .076, .057, .216, 0x324b55);
  m.block(0, .084, -.055, .077, .045, .259, 0x709199);
  m.block(0, .109, -.055, .058, .012, .246, 0x91aaad);
  m.block(0, .081, -.188, .053, .031, .014, 0x38444b);
  for (let i = 0; i < 4; i++) m.block(0, .083, .023 + i * .011, .080, .032, .004, 0x496773);
  m.block(0, .121, -.156, .011, .018, .015, 0xd6b269);
  m.block(0, .120, .040, .043, .013, .018, 0x38494a);
  m.block(0, -.003, -.104, .029, .045, .011, 0x475759);
  m.block(0, -.028, -.067, .029, .011, .082, 0x475759);
  m.block(.040, .039, .012, .006, .012, .023, 0xc28c58);
  glove(m, .004, -.047, .023);
  return m.finish(material);
}

function huntingRifle(material: THREE.Material) {
  const m = new BlockModel();
  m.block(0, -.02, .083, .084, .078, .196, 0x864d33);
  m.block(0, -.041, .178, .099, .108, .123, 0x9f6340);
  m.block(0, -.041, .244, .102, .111, .017, 0x52504a);
  m.block(0, .011, -.146, .076, .068, .312, 0x9e6641);
  m.block(0, .021, -.278, .066, .047, .097, 0x8a5438);
  m.block(0, .05, -.122, .066, .048, .223, 0x4c5554);
  m.block(0, .055, -.386, .036, .038, .374, 0x62675f);
  m.block(0, .055, -.574, .046, .044, .026, 0x444a49);
  m.block(.045, .042, -.030, .060, .018, .019, 0x7c7c70);
  m.block(.078, .025, -.030, .023, .044, .027, 0x454c49);
  for (const z of [-.162, -.030]) m.block(0, .086, z, .038, .052, .025, 0x4b5250);
  m.block(0, .112, -.098, .061, .055, .215, 0x4b5148);
  m.block(0, .112, -.201, .081, .075, .056, 0x414940);
  m.block(0, .112, .017, .075, .070, .054, 0x485047);
  m.block(0, .112, .046, .054, .047, .005, 0x729994);
  m.block(0, .112, .050, .027, .025, .004, 0x577680);
  m.block(.015, .171, -.10, .037, .020, .030, 0x686b59);
  m.block(0, -.055, -.022, .063, .085, .059, 0x774730);
  glove(m, .003, -.073, -.002);
  return m.finish(material);
}

function bundle(m: BlockModel, y: number, z: number) {
  m.block(0, y, z, .235, .054, .129, 0xded8bc);
  m.block(0, y - .018, z + .006, .236, .009, .143, 0xb9b69f);
  m.block(0, y + .006, z - .004, .239, .009, .140, 0xf0e8ce);
  m.block(-.01, y + .029, z + .004, .208, .008, .118, 0xeee6cb);
  m.block(-.01, y + .035, z - .036, .183, .005, .014, 0x344e59);
  m.block(-.067, y + .035, z + .018, .064, .004, .048, 0x5a6c69);
  for (let i = 0; i < 3; i++) m.block(.032, y + .035, z - .004 + i * .016, .095, .004, .006, 0x7e8071);
  m.block(.035, y + .002, z, .018, .078, .147, 0xb6583c);
}

function paperGun(material: THREE.Material) {
  const m = new BlockModel();
  m.block(0, .004, -.10, .172, .106, .247, 0x467681);
  m.block(0, .012, -.241, .194, .090, .166, 0xd5a34c);
  m.block(0, .040, -.330, .194, .050, .045, 0xd9af61);
  m.block(0, .062, -.308, .150, .018, .128, 0x314e52);
  for (const x of [-.088, .088]) m.block(x, .089, -.260, .021, .099, .150, 0x4b7075);
  m.block(0, .090, -.260, .195, .016, .044, 0xd5a34c);
  m.block(0, -.071, -.024, .067, .141, .075, 0x34595f);
  m.block(0, .015, .048, .140, .092, .096, 0x68949a);
  for (const x of [-.089, .089]) {
    m.block(x, .021, -.102, .008, .054, .120, 0xe9ddbd);
    m.block(x * 1.06, .022, -.097, .003, .011, .084, 0x486570);
  }
  bundle(m, .069, -.095);
  glove(m, .007, -.080, -.016);
  return m.finish(material);
}

type SoundName = 'swing' | 'hit' | 'glass' | 'shot' | 'launch' | 'throw' | 'bounce' | 'blast' | 'bell' | 'pistol' | 'rifle' | 'print' | 'paperHit';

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
      case 'throw': hiss(1460, 480, .20, .34); tone(590, 630, .065, .11, .08); break;
      case 'bounce': tone(184, 84, .11, .23, 0, 'triangle'); hiss(900, 380, .09, .18); break;
      case 'pistol': hiss(8300, 720, .13, .71); tone(244, 85, .095, .41); break;
      case 'rifle': hiss(7200, 200, .39, .88); tone(174, 37, .33, .73); hiss(2250, 260, .24, .34, .14); break;
      case 'print': tone(470, 145, .15, .28, 0, 'triangle'); hiss(3100, 940, .13, .44); hiss(1950, 730, .11, .11, .067); break;
      case 'paperHit': tone(185, 66, .13, .53); hiss(2930, 800, .18, .54); break;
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
type Thrown = {
  kind: 'charge' | 'paper'; mesh: THREE.Mesh; lamp?: THREE.Mesh;
  velocity: THREE.Vector3; age: number; spin: number; resting: boolean; struck: boolean;
};
const cooldowns = [.40, .48, .63, .33, .16, .68, .44];
const animationTimes = [.37, .31, .39, .33, .16, .46, .30];
const rocketBlastRadius = 3.45;
const tntBlastRadius = 4.2;
const surfaces: Record<string, number[]> = {
  brick: [0xbf7f59, 0xb96f4f, 0xc99d81], wood: [0xd3a673, 0xa78051, 0xcc975d],
  glass: [0xabddd6, 0xd1e8df, 0x91c0c4], metal: [0xfad884, 0x9faeab, 0xe9bb68],
  plaster: [0xd7ceb6, 0xc7b79c, 0xe3dabf], stone: [0xa9a99c, 0xb8b5a8, 0xa3a091],
  foliage: [0x899859, 0xa2ae63, 0x778951],
};

export class Toolbelt {
  removed = 0;
  onExplosion?: (position:THREE.Vector3,radius:number)=>void;
  get charges() { return this.thrown.reduce((total, body) => total + Number(body.kind === 'charge'), 0); }

  private active = 0;
  private mount = new THREE.Group();
  private material = new THREE.MeshLambertMaterial({vertexColors: true, emissive: 0x181911, emissiveIntensity: .28});
  private models: THREE.Mesh[];
  private rocketPrototype: THREE.Mesh;
  private chargePrototype: THREE.Mesh;
  private paperPrototype: THREE.Mesh;
  private lampMaterial = new THREE.MeshBasicMaterial({color: 0xffb946, toneMapped: false});
  private lampGeometry = new THREE.BoxGeometry(.036, .019, .010);
  private rockets: Rocket[] = [];
  private thrown: Thrown[] = [];
  private streakGeometry = new THREE.BoxGeometry(1, 1, 1);
  private streakMaterials = [0xc6f0f0, 0xfde3a4].map(color => new THREE.MeshBasicMaterial({color, toneMapped: false}));
  private streaks: {mesh: THREE.Mesh; life: number}[] = [];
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
  private flash=new THREE.PointLight(0xffbc6a,0,14,2);

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private world: VoxelWorld) {
    this.models = [hammer(this.material), shotgun(this.material), launcher(this.material), tnt(this.material, true),
      pistol(this.material), huntingRifle(this.material), paperGun(this.material)];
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
    scene.add(this.flash);
    const newspaper = new BlockModel();
    bundle(newspaper, 0, 0);
    this.paperPrototype = newspaper.finish(this.material);
    this.update(0, false);
  }

  setVisible(visible: boolean) { this.mount.visible = visible; }
  setMuted(muted: boolean) { this.sound.setMuted(muted); }
  ringBell() { this.sound.play('bell'); }

  saveState(){
    return {
      cooldown:this.cooldown,seed:this.seed,
      rockets:this.rockets.map(r=>({position:r.mesh.position.toArray(),direction:r.direction.toArray(),age:r.age,trail:r.trail})),
      thrown:this.thrown.map(b=>({kind:b.kind,position:b.mesh.position.toArray(),rotation:b.mesh.quaternion.toArray(),
        velocity:b.velocity.toArray(),age:b.age,spin:b.spin,resting:b.resting,struck:b.struck}))
    };
  }

  restoreState(data:ReturnType<Toolbelt['saveState']>){
    if(!Array.isArray(data.rockets)||data.rockets.length>32||!Array.isArray(data.thrown)||data.thrown.length>86)throw Error('Invalid equipment checkpoint');
    for(const r of this.rockets)r.mesh.removeFromParent();
    for(const b of this.thrown)b.mesh.removeFromParent();
    this.rockets.length=0;this.thrown.length=0;
    this.cooldown=data.cooldown;this.seed=data.seed;
    for(const saved of data.rockets){
      const mesh=this.rocketPrototype.clone(),direction=new THREE.Vector3().fromArray(saved.direction);
      mesh.position.fromArray(saved.position);mesh.quaternion.setFromUnitVectors(forward,direction);
      this.scene.add(mesh);this.rockets.push({mesh,direction,age:saved.age,trail:saved.trail});
    }
    for(const saved of data.thrown){
      const body=this.createThrownBody(saved.kind);
      body.mesh.position.fromArray(saved.position);body.mesh.quaternion.fromArray(saved.rotation);
      body.velocity.fromArray(saved.velocity);body.age=saved.age;body.spin=saved.spin;
      body.resting=saved.resting;body.struck=saved.struck;
      this.thrown.push(body);this.scene.add(body.mesh);
    }
  }

  select(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.models.length || index === this.active) return;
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
    this.cooldown = cooldowns[this.active];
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
        if (initial) { this.explode(initial.point, rocketBlastRadius); break; }
        const mesh = this.rocketPrototype.clone();
        mesh.position.copy(position).addScaledVector(direction, .65);
        mesh.quaternion.setFromUnitVectors(forward, direction);
        this.scene.add(mesh);
        this.rockets.push({mesh, direction, age: 0, trail: 0});
        break;
      }
      case 3: {
        this.launchBody('charge', position, direction);
        break;
      }
      case 4:
      case 5: {
        this.firePrecision(position, direction, this.active === 5);
        break;
      }
      case 6: {
        this.launchBody('paper', position, direction);
        break;
      }
    }
  }

  detonate() {
    let count = 0;
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const body = this.thrown[i];
      if (body.kind !== 'charge') continue;
      this.explode(body.mesh.position, tntBlastRadius, count++ < 2);
      body.mesh.removeFromParent();
      this.thrown.splice(i, 1);
    }
  }

  private firePrecision(position: THREE.Vector3, direction: THREE.Vector3, rifle: boolean) {
    this.sound.play(rifle ? 'rifle' : 'pistol');
    const muzzle = new THREE.Vector3(0, rifle ? .055 : .081, rifle ? -.59 : -.20)
      .applyMatrix4(this.models[this.active].matrixWorld);
    this.sparks.emit(muzzle, direction.clone().multiplyScalar(2), rifle ? 0xffc26a : 0xffe9aa, .045, rifle ? .13 : .072, this.timer);
    this.dust.emit(muzzle, direction.clone(), 0xbeb7a4, rifle ? .36 : .16, rifle ? .14 : .073, this.timer);
    const range = rifle ? 115 : 42;
    const origin = position.clone();
    const endpoint = position.clone().addScaledVector(direction, range);
    let limit = range;
    for (let step = 0; step < (rifle ? 4 : 1); step++) {
      const hit = this.trace(origin, direction, limit);
      if (!hit) break;
      endpoint.copy(hit.point);
      const center = hit.point.clone().addScaledVector(hit.normal, -.105);
      const removed = this.world.damage(center, rifle ? .29 : .237, rifle ? 1 : .88);
      this.removed += removed;
      this.impact(hit.point, hit.normal, hit.material, rifle ? 5 : 3);
      if (hit.material === 'glass' && step === 0) this.sound.play('glass', .45);
      if (!rifle || removed === 0) break;
      origin.copy(hit.point).addScaledVector(direction, .019);
      limit = range - position.distanceTo(origin);
      if (limit <= 0) break;
    }
    const delta = endpoint.clone().sub(muzzle);
    const length = delta.length();
    if (length < .05) return;
    const mesh = new THREE.Mesh(this.streakGeometry, this.streakMaterials[rifle ? 1 : 0]);
    mesh.position.copy(muzzle).lerp(endpoint, .5);
    mesh.quaternion.setFromUnitVectors(forward, delta.divideScalar(length));
    const width = rifle ? .016 : .009;
    mesh.scale.set(width, width, length);
    this.scene.add(mesh);
    this.streaks.push({mesh, life: rifle ? .065 : .038});
  }

  private createThrownBody(kind:Thrown['kind']):Thrown {
    const isCharge = kind === 'charge';
    const mesh = (isCharge ? this.chargePrototype : this.paperPrototype).clone();
    mesh.name = isCharge ? 'Armed TNT' : 'Waiver Bay Gazette';
    mesh.scale.setScalar(isCharge ? 1.55 : 1.84);
    const body:Thrown={kind,mesh,velocity:new THREE.Vector3(),age:0,spin:0,resting:false,struck:false};
    if (isCharge) {
      const lamp = new THREE.Mesh(this.lampGeometry, this.lampMaterial);
      lamp.position.set(-.014, .011, .076); mesh.add(lamp); body.lamp = lamp;
    }
    return body;
  }
  private launchBody(kind: Thrown['kind'], origin: THREE.Vector3, direction: THREE.Vector3) {
    const isCharge=kind==='charge',body=this.createThrownBody(kind);
    const {mesh,velocity}=body;
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
    const release = direction.clone().multiplyScalar(.52).addScaledVector(side, .12).addScaledVector(up, -.11);
    const reach = release.length();
    release.normalize();
    const obstacle = this.trace(origin, release, reach + .13);
    const offset = obstacle ? Math.max(0, origin.distanceTo(obstacle.point) - .16) : reach;
    mesh.position.copy(origin).addScaledVector(release, offset);
    mesh.rotation.set(.3, this.random() * .5, -.2);
    velocity.copy(direction).multiplyScalar(isCharge ? 10.1 : 17.7);
    velocity.y += isCharge ? 3.25 : .98;
    body.spin=5+this.random()*4;
    const limit = isCharge ? 64 : 22;
    let matching = 0;
    let oldest = -1;
    for (let i = 0; i < this.thrown.length; i++) {
      if (this.thrown[i].kind !== kind) continue;
      if (oldest < 0) oldest = i;
      matching++;
    }
    if (matching >= limit) {
      const retired = this.thrown.splice(oldest, 1)[0];
      retired.mesh.removeFromParent();
    }
    this.thrown.push(body);
    this.scene.add(mesh);
    this.sound.play(isCharge ? 'throw' : 'print');
  }

  private updateBody(body: Thrown, dt: number) {
    const {mesh, velocity} = body;
    const paper = body.kind === 'paper';
    const radius = paper ? .091 : .135;
    if (body.resting) {
      if (mesh.position.y <= ground + radius + .012 || this.trace(mesh.position, down, radius + .027)) return;
      body.resting = false;
    }
    velocity.y -= (paper ? 11.5 : 13.8) * dt;
    const speed = velocity.length();
    if (speed < .001) return;
    const unit = velocity.clone().divideScalar(speed);
    const step = speed * dt;
    const hit = this.trace(mesh.position, unit, step + radius);
    mesh.rotation.x += body.spin * dt;
    mesh.rotation.z += body.spin * dt * .69;
    if (!hit) {
      mesh.position.addScaledVector(unit, step);
      return;
    }
    if (paper && !body.struck) {
      body.struck = true;
      this.sound.play('paperHit', .77);
      this.impact(hit.point, hit.normal, hit.material, 6);
      if (hit.material === 'glass' || hit.material === 'wood' || hit.material === 'foliage') {
        const center = hit.point.clone().addScaledVector(hit.normal, -.09);
        this.removed += this.world.damage(center, hit.material === 'glass' ? .79 : .56, .88);
        if (hit.material === 'glass') this.sound.play('glass', .67);
        if (!this.world.solidAt(center.x, center.y, center.z)) {
          mesh.position.copy(hit.point).addScaledVector(unit, .055);
          velocity.multiplyScalar(.58);
          return;
        }
      }
    }
    const normalSpeed = velocity.dot(hit.normal);
    mesh.position.copy(hit.point).addScaledVector(hit.normal, radius + .002);
    if (normalSpeed < 0) {
      const rebound = -normalSpeed * (paper ? .25 : .32);
      velocity.addScaledVector(hit.normal, -normalSpeed).multiplyScalar(hit.normal.y > .5 ? .62 : .82);
      velocity.addScaledVector(hit.normal, rebound);
      if (!paper && -normalSpeed > 2.5) this.sound.play('bounce', Math.min(.75, -normalSpeed * .075));
    }
    body.spin *= .61;
    if (hit.normal.y > .5 && Math.abs(velocity.y) < .85 && velocity.lengthSq() < 1.7) {
      body.resting = true;
      velocity.set(0, 0, 0);
      mesh.rotation.set(paper ? 0 : Math.PI / 2, mesh.rotation.y, 0);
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
    this.onExplosion?.(position,radius);
    this.flash.position.copy(position);
    this.flash.intensity=32*radius;
    if (audible) {
      const distance = this.camera.getWorldPosition(new THREE.Vector3()).distanceTo(position);
      this.sound.play('blast', Math.max(.19, 1 / (1 + distance * .053)));
    }
    const fire = [0xffbf58, 0xffce71, 0xeb8b43, 0xffde98];
    const dust = [0x978b74, 0xa99c86, 0x827966, 0xaca593];
    for (let i = 0; i < 58; i++) {
      const direction = new THREE.Vector3(this.random() - .5, this.random() * 1.25 - .37, this.random() - .5).normalize();
      const start = position.clone().addScaledVector(direction, this.random() * radius * .45);
      const speed = 1 + this.random();
      if (i < 32) this.dust.emit(start, direction.clone().multiplyScalar(speed * 4.8), dust[i % 4], .75 + this.random() * .9, .58 + this.random() * .64, i);
      else this.sparks.emit(start, direction.multiplyScalar(speed * 7.5), fire[i % 4], .19 + this.random() * .34, .18 + this.random() * .34, i);
    }
    for(let i=0;i<14;i++){
      const angle=(i+this.random()*.6)*Math.PI*2/14;
      const lateral=new THREE.Vector3(Math.cos(angle),.10+this.random()*.18,Math.sin(angle));
      const start=position.clone().addScaledVector(lateral,radius*.58);
      this.dust.emit(start,lateral.multiplyScalar(4+this.random()*3),dust[i%4],1.05+this.random()*.5,.55+this.random()*.35,angle);
    }
  }

  update(dt: number, moving: boolean) {
    this.flash.intensity=Math.max(0,this.flash.intensity-dt*510);
    this.timer += dt;
    this.motion += dt * (moving ? 9.4 : 2.1);
    this.bob += ((moving ? 1 : 0) - this.bob) * Math.min(1, dt * 8);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.action = Math.max(0, this.action - dt / animationTimes[this.active]);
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
      this.mount.position.set(x + motionX, -.207 + motionY - this.swap * .19 + kick * (isCharge ? .075 : .025), -.48 + kick * (isCharge ? -.17 : .12));
      this.mount.rotation.set(.035 + kick * (isCharge ? -.67 : .18), isCharge ? -.32 : .075, isCharge ? -.14 : -.055);
    }
    this.mount.updateWorldMatrix(true, true);

    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt; r.trail -= dt;
      const step = dt * 19;
      const hit = this.trace(r.mesh.position, r.direction, step);
      if (hit || r.age > 5) {
        if (hit) this.explode(hit.point, rocketBlastRadius);
        r.mesh.removeFromParent(); this.rockets.splice(i, 1); continue;
      }
      r.mesh.position.addScaledVector(r.direction, step);
      if (r.trail <= 0) {
        r.trail = .037;
        this.dust.emit(r.mesh.position, new THREE.Vector3(0, .55, 0), 0xd9cbb4, .49, .22, this.timer);
      }
    }
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const streak = this.streaks[i];
      streak.life -= dt;
      if (streak.life > 0) continue;
      streak.mesh.removeFromParent();
      this.streaks.splice(i, 1);
    }
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const body = this.thrown[i];
      body.age += dt;
      if (body.kind === 'paper' && body.age > 7) {
        body.mesh.removeFromParent(); this.thrown.splice(i, 1); continue;
      }
      if (body.lamp) body.lamp.visible = Math.sin(body.age * 9) > -.25;
      this.updateBody(body, dt);
    }
    this.dust.update(dt); this.sparks.update(dt);
  }

  dispose() {
    this.flash.removeFromParent();
    this.flash.dispose();
    this.mount.removeFromParent();
    this.models.forEach(model => model.geometry.dispose());
    this.rocketPrototype.geometry.dispose(); this.chargePrototype.geometry.dispose();
    this.paperPrototype.geometry.dispose();
    this.rockets.forEach(rocket => rocket.mesh.removeFromParent());
    this.thrown.forEach(body => body.mesh.removeFromParent());
    this.streaks.forEach(streak => streak.mesh.removeFromParent());
    this.streakGeometry.dispose();
    this.streakMaterials.forEach(material => material.dispose());
    this.material.dispose(); this.lampGeometry.dispose(); this.lampMaterial.dispose();
    this.dust.dispose(); this.sparks.dispose(); this.sound.dispose();
  }
}
