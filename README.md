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

## Build process

I wanted to make a browser game where you could cut an opening in a wall and walk through it. The town is built from 25 cm voxels, grouped into chunks. A tool hit removes cells, and the game updates the mesh and collision data for the affected area.

A connectivity search checks whether the surrounding blocks still have a path to a foundation. Sections that lose support can break away and fall, with smaller fragments handled separately. That lets a cut in the wall turn into a larger collapse when it removes the right support.

## What I learned

I learned that destruction has three jobs: changing the world's data, finding what still has support, and updating what the player can see and collide with. Dividing the world into chunks makes it practical to rebuild a small area each time something breaks.

## Gameplay preview

https://github.com/user-attachments/assets/3ba0e9dc-6275-4063-a84a-946c8797f608
