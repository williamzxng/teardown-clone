# Minor Renovations

[**Play Minor Renovations**](https://williamzxng.github.io/teardown-clone/) · [Gameplay preview](#gameplay-preview)

Minor Renovations is a first-person demolition sandbox in Waiver Bay. The first work order asks you to make a walk-up window at the Permit Office. Pick a tool and cut the opening yourself. The main engineering problem is keeping a large, editable town responsive as walls are damaged and disconnected pieces fall.

**Stack** · TypeScript, Three.js, Vite, Web Audio, IndexedDB, GitHub Pages.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Walk, look, and sprint | WASD, mouse, and Shift |
| Jump or brake the loader | Space |
| Select and use a tool | 1–4 or mouse wheel to select, left click to use |
| Detonate the in-game charge | Right click or F |
| Ring the service bell or enter/exit the loader | E |
| Quick save, quick load, and pause | F5, F9, and Esc |

Touch controls include a movement stick, drag-to-look, and on-screen tool and vehicle actions. Controls are also available from the game’s help panel.

## How the destructible world works

1. **Represent the town as cells.** Buildings use 0.25-metre voxels with material types such as brick, wood, glass, and metal. The world indexes occupied cells into chunks. Chunk meshing emits exposed faces, so solid interiors do not generate visible geometry.
2. **Turn a tool action into voxel edits.** The tool logic resolves hits against the world and removes affected cells. The voxel engine marks relevant chunks for mesh updates and keeps the renderer in sync with collision queries. This lets the rest of the town stay in place when a small area changes.
3. **Find and simulate unsupported pieces.** After a cut, a connectivity search traces support through the remaining cells and down toward the ground. Disconnected sections can detach and move. Smaller fragments have their own collision and settling logic. This is a local game simulation for the sandbox.
4. **Save the local sandbox state.** The checkpoint store keeps a quick-save in IndexedDB and can fall back to memory when browser storage is unavailable. For a restore change, test both the player state and the damaged world.

## Find your way around the code

| File | Responsibility |
| --- | --- |
| [src/main.ts](src/main.ts) | Scene lifecycle, input, tool selection, checkpoints, and update loop |
| [src/voxel.ts](src/voxel.ts) | Cell storage, chunk meshes, support detection, collisions, and fragments |
| [src/tools.ts](src/tools.ts) | Tool actions, hit handling, and associated effects |
| [src/town.ts](src/town.ts) and [src/truck.ts](src/truck.ts) | Town construction and the driveable loader |
| [src/checkpoint.ts](src/checkpoint.ts) | Local checkpoint storage and memory fallback |

## Run and check a change

Use Node.js 22.12 or newer and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the Vite development URL after starting the server. Run `npm run build` in a separate shell. The build runs TypeScript checking and produces `dist/` with relative asset paths. Use `npm run preview` to serve that build locally. The [Pages workflow](.github/workflows/pages.yml) publishes from `master`.

For manual QA, start the work order, cut an opening and walk through it, remove support beneath a section, then save and reload the changed scene. Test the loader and touch interface separately if your change touches input or collisions.

## Gameplay preview

[![Minor Renovations gameplay preview](https://pbs.twimg.com/amplify_video_thumb/2123816466407653376/img/XdgB5TsOUd8ueoxP.jpg)](https://x.com/willz4400/status/2123817402840515039)

[Watch the original recording on X](https://x.com/willz4400/status/2123817402840515039).
