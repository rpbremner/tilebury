# Tilebury

A small isometric city-building sandbox that runs in the browser. Shape a procedurally generated landscape of hills, rivers and coastline, lay roads, and build homes, workplaces and public services, then watch the town fill up with residents, traffic, crime and the occasional fire.

**[Play Tilebury in your browser](https://rpbremner.github.io/tilebury/)**

No build step and no dependencies: plain HTML, CSS and JavaScript drawn on a `<canvas>`. All art is generated in code.

## Features

- **Procedural landscapes**: river valley, lakeland, coastline or island, on flat, rolling or hilly terrain, with forests, beaches and rock outcrops, on 48×48, 64×64 or 96×96 maps. Any seed recreates the same map.
- **Building**: roads (drag an L-shaped path; roads climb slopes on ramps and cross water as bridges) and twelve building types from 1×1 to 4×4:
  - homes: house, apartments, tower block (3×3);
  - work: shop, office tower (2×2), shopping mall (3×3), factory (2×2);
  - services: park, town hall (2×2), police station (2×2), fire station (2×2), stadium (4×4).
- **Landscaping**: raise, lower and level the ground (nearby land slopes to meet it), plant trees, dig water, fill land and lay sand. Buildings need fairly level ground.
- **Camera rotation**: turn the view a quarter at a time to see the city from all four sides.
- **Simulation**: buildings need an adjacent road. Homes fill up when residents are happy and there are jobs on the same road network. Parks, shops, civic buildings and views of water or trees raise happiness; pollution, crime, traffic jams and unemployment lower it. R/C/I bars show what the town needs next.
- **Traffic**: residents drive by the quickest route to work, shops and parks, most of all in the morning and evening rush. Cars queue, give way at junctions and back up on busy roads.
- **Crime and police**: crime rises with crowding, joblessness and unhappiness. Police stations cut it nearby and send patrol cars where it is worst.
- **Fires**: buildings now and then catch fire, much less often near a staffed fire station. Fire engines drive out from the nearest station on the same roads; an unattended fire can spread to neighbouring buildings and trees and leaves ruins behind. Fires can be switched off in the menu.
- **Data views**: colour the map by traffic, crime, police cover, fire cover or happiness.
- **Two modes**: Sandbox (unlimited money) or Budget (start with $30,000; taxes and upkeep are settled monthly).
- **Living city**: cars, patrol cars and fire engines with flashing lights, smoke and flames, and a day and night cycle with lit windows and street lights.
- **Music**: three songs that play in turn, set below the sound effects by default. The menu has volume sliders for music and sound effects, and lets you turn the music off or change songs.
- **Quality of life**: undo/redo, building inspector, a minimap that turns with the view, autosave in the browser, screenshots, and mouse, keyboard and touch support. Cities saved by earlier versions still load, on flat ground.

## Controls

| Action | Input |
| --- | --- |
| Move the map | Drag with the Select tool, right- or middle-drag, or `W` `A` `S` `D` / arrow keys |
| Zoom | Mouse wheel, pinch, or `+` / `-` |
| Turn the view | `Q` / `E`, or the turn buttons at the top right |
| Build | Pick a tool, then click or drag on the map. Homes, Work, Services and Landscape on the toolbar open a menu of tools |
| Cancel a drag | `Esc` or right-click |
| Tools | `R` road, `B` bulldoze, `1`–`9` house, apartments, shop, office tower, factory, park, town hall, police station, fire station, `T` trees, `L` level, `Esc` select |
| Data views | `V` steps through them, or use the Data button on the toolbar |
| Undo / redo | `Ctrl`+`Z` / `Ctrl`+`Y` |
| Pause | `Space` |
| Grid lines | `G` |
| Music on or off | `M` (volumes and songs are in the menu) |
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
js/util.js        Seeded random numbers, noise, colour, geometry and view-rotation helpers
js/config.js      Constants, building catalogue, tools, economy and pacing
js/world.js       Map data, landscape generation, placement rules, save format
js/terrain.js     Ground heights: hill generation, landscaping tools and road grading
js/sprites.js     Procedural isometric art for each view direction, and the sprite cache
js/render.js      Camera, view rotation and canvas renderer
js/sim.js         Road networks, population, jobs, happiness, crime, services, demand and budget
js/agents.js      Traffic, police patrols, fire engines and particles
js/fire.js        Fires: outbreaks, spread, fire engine call-outs and ruins
js/audio.js       Synthesised sound effects (Web Audio) and the music player
js/input.js       Mouse, touch and keyboard
js/ui.js          HUD, toolbar and tool menus, data views, inspector, minimap and dialogs
js/main.js        Game state, tools, undo/redo, saving and the main loop
music/            Background music (MP3)
```

Tuning lives in `js/config.js`: building costs, capacities and sizes, tool costs, starting funds, taxes, upkeep and game speed, plus the music's song list and the pause between songs. Traffic and fire settings are at the top of `js/agents.js` and `js/fire.js`; the crime and happiness weights are in `Sim.step` in `js/sim.js`.

The music files are as mastered, about as loud as Spotify plays music; that is 100% on the music slider, and the default is 50%. The sound effects start at 75%. Safari on iPhone ignores the volume of audio elements, so there the music plays at 100% and the menu leaves out its slider.
