# Tilebury

A small isometric city-building sandbox that runs in the browser. Shape a procedurally generated landscape, lay roads, and place homes, shops, offices, factories, parks and a town hall, then watch the town fill up with residents and traffic.

**[Play Tilebury in your browser](https://rpbremner.github.io/tilebury/)**

No build step and no dependencies: plain HTML, CSS and JavaScript drawn on a `<canvas>`. All art is generated in code.

## Features

- **Procedural landscapes**: river valley, lakeland, coastline or island, with forests, beaches and rock outcrops, on 48×48, 64×64 or 96×96 maps. Any seed recreates the same map.
- **Building**: roads (drag an L-shaped path; roads across water become bridges) plus seven building types: house, apartments, shop, office tower, factory, park and town hall.
- **Landscaping**: plant trees, dig water, fill land, lay sand.
- **Simulation**: buildings need an adjacent road. Homes fill up when residents are happy and there are jobs. Parks, shops, a town hall and views of water or trees raise happiness; factory pollution and unemployment lower it. R/C/I bars show what the town needs next.
- **Two modes**: Sandbox (unlimited money) or Budget (start with $30,000; taxes and upkeep are settled monthly).
- **Living city**: cars, factory smoke, a day and night cycle with lit windows and street lights.
- **Quality of life**: undo/redo, building inspector, minimap, autosave in the browser, screenshots, mouse, keyboard and touch support.

## Controls

| Action | Input |
| --- | --- |
| Move the map | Drag with the Select tool, right- or middle-drag, or `W` `A` `S` `D` / arrow keys |
| Zoom | Mouse wheel, pinch, or `+` / `-` |
| Build | Pick a tool, then click or drag on the map |
| Cancel a drag | `Esc` or right-click |
| Tools | `R` road, `B` bulldoze, `1`–`7` buildings, `8` trees, `9` water, `0` land, `Esc` select |
| Undo / redo | `Ctrl`+`Z` / `Ctrl`+`Y` |
| Pause | `Space` |
| Grid lines | `G` |
| Demolish selected building | `Delete` |
| Help | `H` |

## Publish on GitHub Pages

1. Create a new repository on GitHub (for example `tilebury`) and push the contents of this folder to it, keeping `index.html` at the repository root:
   ```sh
   git init
   git add .
   git commit -m "Tilebury city sandbox"
   git branch -M main
   git remote add origin https://github.com/<your-username>/tilebury.git
   git push -u origin main
   ```
2. On GitHub, open the repository's **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose `main` and `/ (root)`, then **Save**.
4. After a minute or so the game is live at `https://<your-username>.github.io/tilebury/`.

The empty `.nojekyll` file tells GitHub Pages to serve the files as they are, without Jekyll processing.

## Run locally

Open `index.html` in a browser; the scripts are plain (non-module) scripts, so this works straight from the file system. Alternatively, serve the folder with any static server, for example `python -m http.server`, and visit `http://localhost:8000`.

Saves are kept in the browser's `localStorage`, separately for each site (so the GitHub Pages copy and a local copy have separate saves).

## Project layout

```
index.html        Page structure and script order
css/style.css     Interface styling
js/util.js        Seeded random numbers, noise, colour and geometry helpers
js/config.js      Constants, building catalogue, tools, economy and pacing
js/world.js       Map data, landscape generation, placement rules, save format
js/sprites.js     Procedural isometric art and the sprite cache
js/render.js      Camera and canvas renderer
js/sim.js         Population, jobs, happiness, demand and budget
js/agents.js      Cars and particles
js/audio.js       Synthesised sound effects (Web Audio)
js/input.js       Mouse, touch and keyboard
js/ui.js          HUD, toolbar, inspector, minimap and dialogs
js/main.js        Game state, tools, undo/redo, saving and the main loop
```

Tuning lives in `js/config.js`: building costs, capacities and sizes, tool costs, starting funds, taxes, upkeep and game speed.
