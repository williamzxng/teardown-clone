import * as THREE from 'three';

export const pelletCount = 9;
const lifetime = .09;

export class ShotgunTracers extends THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
  private muzzle = new THREE.Vector3();
  private ends = Array.from({length: pelletCount}, () => new THREE.Vector3());
  private positions = new THREE.BufferAttribute(new Float32Array(pelletCount * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private age = 0;
  private presented = false;

  constructor() {
    super(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
      color: 0xffe1ab, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
    }));
    const colors = new Float32Array(pelletCount * 4 * 4);
    for (let i = 0; i < pelletCount; i++) {
      const strength = i % 3 === 0 ? .85 : .60;
      for (const [j, alpha] of [.09, strength, strength, strength * .64].entries()) {
        colors.set([1, 1, 1, alpha], (i * 4 + j) * 4);
      }
    }
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.name = 'Shotgun pellet streaks';
    this.frustumCulled = false;
    this.visible = false;
    // Several simulation steps can run before one display frame on slower devices.
    this.onAfterRender = () => { this.presented = true; };
  }

  mark(index: number, end: THREE.Vector3) { this.ends[index].copy(end); }

  fire(muzzle: THREE.Vector3) {
    this.muzzle.copy(muzzle);
    this.age = 0;
    this.presented = false;
    this.visible = true;
    this.drawStreaks(0);
  }

  update(dt: number) {
    if (!this.visible || !this.presented) return;
    this.age += dt;
    if (this.age >= lifetime) this.visible = false;
    else this.drawStreaks(this.age / lifetime);
  }

  private drawStreaks(phase: number) {
    this.material.opacity = 1 - phase;
    for (let i = 0; i < pelletCount; i++) {
      const stagger = (i * 5 % pelletCount) / (pelletCount - 1);
      const tail = phase * .89 + stagger * .055;
      const head = Math.min(1, .55 + stagger * .40 + phase * .97);
      const middle = tail + (head - tail) * .66;
      const p = this.muzzle, end = this.ends[i];
      const dx = end.x - p.x, dy = end.y - p.y, dz = end.z - p.z;
      for (let j = 0; j < 4; j++) {
        const f = j === 0 ? tail : j === 3 ? head : middle;
        this.positions.setXYZ(i * 4 + j, p.x + dx * f, p.y + dy * f, p.z + dz * f);
      }
    }
    this.positions.needsUpdate = true;
  }

  dispose() {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
