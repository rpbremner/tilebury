'use strict';
/* Game constants, the building catalogue and the tool list. */

const GAME_TITLE = 'Tilebury';
const SAVE_KEY = 'tilebury.save.v1';
const SETTINGS_KEY = 'tilebury.settings.v1';

// 2:1 dimetric projection (camera 30 degrees above the ground): one world unit of
// height is ZK x the tile width on screen.
const ZK = 0.6124;
const LAND_Z = 0.12;     // land at height step 0, just above the water surface
const WATER_Z = 0;
const SEABED_Z = -0.3;
const BASE_Z = -0.8;     // underside of the map "diorama" block

// Terrain relief. Corner heights are whole steps and the corners of a tile differ by at most one
// step. A step must stay below 1 / (4 * ZK) = 0.41 of a tile: then no slope can hide anything
// behind it, which lets the renderer draw all of the ground before any object.
const HEIGHT_STEP = 0.3;
const MAX_HEIGHT = 8;
const RELIEF = { flat: 'Flat', rolling: 'Rolling', hilly: 'Hilly' };
const RELIEF_TOP = { flat: 0, rolling: 4, hilly: 8 };

const TERRAIN = { GRASS: 0, SAND: 1, WATER: 2 };

// Per-tile decorations: tree clusters and rock outcrops.
const DECO_TREE_MIN = 1, DECO_TREE_MAX = 32;
const DECO_ROCK_MIN = 40, DECO_ROCK_MAX = 43;
function isTreeDeco(d) { return d >= DECO_TREE_MIN && d <= DECO_TREE_MAX; }
function isRockDeco(d) { return d >= DECO_ROCK_MIN && d <= DECO_ROCK_MAX; }

// Never renumber: saves store these ids.
const BT = {
  HOUSE: 1, APARTMENT: 2, SHOP: 3, OFFICE: 4, FACTORY: 5, PARK: 6, TOWNHALL: 7,
  POLICE: 8, FIRE: 9, TOWER: 10, MALL: 11, STADIUM: 12, RUINS: 13,
};

// kind: res = homes, com = shops and offices, ind = industry, park, civic, service (police and
// fire stations) or ruins. size: footprint in tiles (1 to 4). height: tallest point of any
// variant in tiles, which sizes the sprite canvas. fireRisk scales how often it catches fire.
// Ruins take the size of the building that burned down.
const BUILDINGS = {
  [BT.HOUSE]: {
    key: 'house', name: 'House', size: 1, cost: 120, kind: 'res', residents: 6, variants: 6, height: 1.0, fireRisk: 1,
    desc: 'A family home for up to 6 residents.'
  },
  [BT.APARTMENT]: {
    key: 'apartment', name: 'Apartments', size: 1, cost: 600, kind: 'res', residents: 60, variants: 4, height: 2.75, fireRisk: 1.5,
    desc: 'Mid-rise flats for up to 60 residents.'
  },
  [BT.TOWER]: {
    key: 'tower', name: 'Tower Block', size: 3, cost: 6000, kind: 'res', residents: 360, variants: 2, height: 4.6, fireRisk: 2,
    desc: 'Two residential towers on a podium, for up to 360 residents.'
  },
  [BT.SHOP]: {
    key: 'shop', name: 'Shop', size: 1, cost: 250, kind: 'com', jobs: 8, variants: 5, height: 1.0, fireRisk: 1.2,
    desc: '8 jobs. Homes close to shops are happier.'
  },
  [BT.OFFICE]: {
    key: 'office', name: 'Office Tower', size: 2, cost: 2000, kind: 'com', jobs: 120, variants: 4, height: 6.6, fireRisk: 1,
    desc: '120 jobs in a glass tower.'
  },
  [BT.MALL]: {
    key: 'mall', name: 'Shopping Mall', size: 3, cost: 8000, kind: 'com', jobs: 240, variants: 2, height: 1.5, fireRisk: 1.5,
    desc: '240 jobs, and homes for miles around love it.'
  },
  [BT.FACTORY]: {
    key: 'factory', name: 'Factory', size: 2, cost: 1500, kind: 'ind', jobs: 80, variants: 3, height: 2.6, fireRisk: 4,
    desc: '80 jobs, but its pollution upsets nearby homes.'
  },
  [BT.PARK]: {
    key: 'park', name: 'Park', size: 1, cost: 150, kind: 'park', upkeep: 10, variants: 4, height: 1.0, fireRisk: 0,
    desc: 'Green space that lifts the mood of nearby homes.'
  },
  [BT.POLICE]: {
    key: 'police', name: 'Police Station', size: 2, cost: 2500, kind: 'service', jobs: 20, upkeep: 80, variants: 1, height: 1.7, fireRisk: 0.5,
    radius: 14, desc: 'Cuts crime within about 14 tiles. Needs a road and staff.'
  },
  [BT.FIRE]: {
    key: 'fire', name: 'Fire Station', size: 2, cost: 2500, kind: 'service', jobs: 20, upkeep: 80, variants: 1, height: 1.7, fireRisk: 0,
    radius: 14, desc: 'Makes fires rarer within about 14 tiles and sends engines to put them out.'
  },
  [BT.TOWNHALL]: {
    key: 'townhall', name: 'Town Hall', size: 2, cost: 5000, kind: 'civic', jobs: 20, upkeep: 50, variants: 1, height: 1.8, fireRisk: 0.5,
    desc: 'Civic landmark that lifts happiness across a wide area.'
  },
  [BT.STADIUM]: {
    key: 'stadium', name: 'Stadium', size: 4, cost: 20000, kind: 'civic', jobs: 60, upkeep: 200, variants: 1, height: 2.0, fireRisk: 0.5,
    desc: 'A crowd-pleaser that lifts happiness across a very wide area.'
  },
  [BT.RUINS]: {
    key: 'ruins', name: 'Ruins', size: 1, cost: 0, kind: 'ruins', variants: 4, height: 0.6, fireRisk: 0,
    desc: 'What is left after a fire. Bulldoze to clear.'
  },
};

// mode: pan = drag moves the camera, line = drag an L-shaped path,
// rect = drag a rectangle, single = click to place one building larger than 1x1.
// group: tools are shown directly; the others open from a toolbar category.
const TOOLS = [
  { id: 'inspect', name: 'Select', icon: 'cursor', group: 'tools', mode: 'pan', key: 'Esc',
    hint: 'Drag to move the map. Click a building to inspect it.' },
  { id: 'road', name: 'Road', icon: 'road', group: 'tools', mode: 'line', key: 'R',
    hint: 'Drag to lay a road. It follows the slope and crosses water as a bridge.' },
  { id: 'bulldoze', name: 'Bulldoze', icon: 'bulldoze', group: 'tools', mode: 'rect', key: 'B',
    hint: 'Drag over an area to clear buildings, ruins, roads, trees and rocks.' },
  { id: 'house', building: BT.HOUSE, group: 'homes', mode: 'rect', key: '1' },
  { id: 'apartment', building: BT.APARTMENT, group: 'homes', mode: 'rect', key: '2' },
  { id: 'tower', building: BT.TOWER, group: 'homes', mode: 'single', key: '' },
  { id: 'shop', building: BT.SHOP, group: 'work', mode: 'rect', key: '3' },
  { id: 'office', building: BT.OFFICE, group: 'work', mode: 'single', key: '4' },
  { id: 'mall', building: BT.MALL, group: 'work', mode: 'single', key: '' },
  { id: 'factory', building: BT.FACTORY, group: 'work', mode: 'single', key: '5' },
  { id: 'park', building: BT.PARK, group: 'services', mode: 'rect', key: '6' },
  { id: 'townhall', building: BT.TOWNHALL, group: 'services', mode: 'single', key: '7' },
  { id: 'police', building: BT.POLICE, group: 'services', mode: 'single', key: '8' },
  { id: 'fire', building: BT.FIRE, group: 'services', mode: 'single', key: '9' },
  { id: 'stadium', building: BT.STADIUM, group: 'services', mode: 'single', key: '' },
  { id: 'trees', name: 'Plant Trees', icon: 'trees', group: 'land', mode: 'rect', cost: 5, key: 'T',
    hint: 'Drag to plant trees on open land.' },
  { id: 'raise', name: 'Raise', icon: 'raise', group: 'land', mode: 'rect', cost: 20, key: '',
    hint: 'Drag to raise the ground a step. Nearby land slopes to meet it.' },
  { id: 'lower', name: 'Lower', icon: 'lower', group: 'land', mode: 'rect', cost: 20, key: '',
    hint: 'Drag to lower the ground a step. Nearby land slopes to meet it.' },
  { id: 'level', name: 'Level', icon: 'level', group: 'land', mode: 'rect', cost: 20, key: 'L',
    hint: 'Drag to flatten an area to the height of the tile you start on.' },
  { id: 'water', name: 'Water', icon: 'water', group: 'land', mode: 'rect', cost: 50, key: '',
    hint: 'Drag to dig lakes and canals on low ground. Roads on water become bridges.' },
  { id: 'grass', name: 'Land', icon: 'land', group: 'land', mode: 'rect', cost: 50, key: '',
    hint: 'Drag to fill in water or turn sand into grass.' },
  { id: 'sand', name: 'Sand', icon: 'sand', group: 'land', mode: 'rect', cost: 20, key: '',
    hint: 'Drag to lay sandy beaches.' },
];
const TOOL_BY_ID = Object.fromEntries(TOOLS.map(t => [t.id, t]));
const TOOL_GROUPS = [
  { id: 'homes', name: 'Homes', icon: 'home' },
  { id: 'work', name: 'Work', icon: 'jobs' },
  { id: 'services', name: 'Services', icon: 'shield' },
  { id: 'land', name: 'Landscape', icon: 'land' },
];

// Economy and pacing.
const ROAD_COST = 10;
const BRIDGE_COST = 40;
const TERRAFORM_COST = 20;    // per corner step of ground moved
const START_FUNDS = 30000;
const TAX_PER_RESIDENT = 2;
const TAX_PER_WORKER = 1.5;
const ROAD_UPKEEP = 0.5;
const BRIDGE_UPKEEP = 2;
const SIM_STEP = 0.5;         // game seconds per simulation tick
const TICKS_PER_MONTH = 16;   // one month every 8 s at 1x
const DAY_LENGTH = 240;       // seconds per day/night cycle at 1x
const SPEEDS = [0, 1, 2, 4];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const POP_MILESTONES = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];

const MAP_SIZES = { small: 48, medium: 64, large: 96 };
const LANDSCAPES = {
  river: 'River valley',
  lakes: 'Lakeland',
  coast: 'Coastline',
  island: 'Island',
};

// Data views: the ground is tinted by a value from the simulation.
const OVERLAYS = [
  { id: 'none', name: 'Off' },
  { id: 'traffic', name: 'Traffic' },
  { id: 'crime', name: 'Crime' },
  { id: 'police', name: 'Police cover' },
  { id: 'fire', name: 'Fire cover' },
  { id: 'happy', name: 'Happiness' },
];

// Background music, played in this order. The files are as mastered (about -15 LUFS, close to the
// level Spotify plays at), which is the music at 100% volume; the default is 50%, 10 dB lower.
const MUSIC_TRACKS = [
  { name: 'Meditative Drift', src: 'music/meditative-drift.mp3' },
  { name: 'Liminal Drift', src: 'music/liminal-drift.mp3' },
  { name: 'Gentle Drift', src: 'music/gentle-drift.mp3' },
];
const MUSIC_GAP = 4;          // seconds of silence between songs
