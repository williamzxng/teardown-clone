# Minor Renovations

[Play Minor Renovations](https://williamzxng.github.io/teardown-clone/) · [Watch the demo clip on X](https://x.com/willz4400/status/2123817402840515039)

A first-person demolition sandbox in the coastal town of Waiver Bay. Your first work order is to install a walk-up window at the Permit Office. Pick a tool and make the opening yourself.

## How it works

The town is built from quarter-metre blocks of brick, wood, glass, and other materials. The TypeScript voxel engine groups blocks into chunks so it can rebuild the affected area when a tool breaks a wall. Three.js draws the result. Start with `src/voxel.ts` for the buildings and `src/tools.ts` for the tools.

## Run locally

```sh
npm ci
npm run dev
```
