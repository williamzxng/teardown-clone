import type { TankProfile } from './reservoir';

// Partition the stepped interior into rectangles up to one metre across. Edges shared
// with another patch overlap slightly as the water starts to move. The shell sets
// the outer edge and the renderer clips every occupied world voxel as water falls.
export function tankCollapsePatches(profile: TankProfile, cell: number, clear: (ix: number, iz: number) => boolean) {
  const key = (ix: number, iz: number) => ix + 32 * iz;
  const footprint = new Set(profile.interior.filter(([ix, iz]) => clear(ix, iz)).map(([ix, iz]) => key(ix, iz)));
  const remaining = new Set(footprint);
  const patches: { x: number; z: number; width: number; thick: number; cells: number }[] = [];
  for (const [ix, iz] of profile.interior) {
    if (!remaining.has(key(ix, iz))) continue;
    let nx = 1, nz = 1;
    while (nx < 4 && remaining.has(key(ix + nx, iz))) nx++;
    while (nz < 4) {
      let columns = 0;
      while (columns < nx && remaining.has(key(ix + columns, iz + nz))) columns++;
      if (columns < nx) break;
      nz++;
    }
    for (let z = iz; z < iz + nz; z++) {
      for (let x = ix; x < ix + nx; x++) remaining.delete(key(x, z));
    }
    // Sample the outside edges just inside their last voxel. Internal edges meet and
    // interpenetrate by a fraction of a cell, including at the narrow stepped rim.
    const mx = ix + Math.floor(nx / 2), mz = iz + Math.floor(nz / 2);
    const edge = (x: number, z: number) => cell * (footprint.has(key(x, z)) ? .22 : -.16);
    const left = ix * cell - edge(ix - 1, mz), right = (ix + nx) * cell + edge(ix + nx, mz);
    const back = iz * cell - edge(mx, iz - 1), front = (iz + nz) * cell + edge(mx, iz + nz);
    patches.push({ x: (left + right) / 2, z: (back + front) / 2,
      width: (right - left) / 2, thick: (front - back) / 2, cells: nx * nz });
  }
  return patches;
}
