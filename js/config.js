'use strict';
/* Game constants, the building catalogue and the tool list. */

const GAME_TITLE = 'Tilebury';
const SAVE_KEY = 'tilebury.save.v1';
const SETTINGS_KEY = 'tilebury.settings.v1';

// 2:1 dimetric projection (camera 30 degrees above the ground): one world unit of
// height is ZK x the tile width on screen.
const ZK = 0.6124;
const LAND_Z = 0.12;     // land surface, above the water surface
const WATER_Z = 0;
const SEABED_Z = -0.3;
const BASE_Z = -0.8;     // underside of the map "diorama" block

const TERRAIN = { GRASS: 0, SAND: 1, WATER: 2 };

// Per-tile decorations: tree clusters and rock outcrops.
const DECO_TREE_MIN = 1, DECO_TREE_MAX = 32;
const DECO_ROCK_MIN = 40, DECO_ROCK_MAX = 43;
function isTreeDeco(d) { return d >= DECO_TREE_MIN && d <= DECO_TREE_MAX; }
function isRockDeco(d) { return d >= DECO_ROCK_MIN && d <= DECO_ROCK_MAX; }

const BT = { HOUSE: 1, APARTMENT: 2, SHOP: 3, OFFICE: 4, FACTORY: 5, PARK: 6, TOWNHALL: 7 };

// kind: res = homes, com = commercial jobs, ind = industrial jobs.
// height: tallest point of any variant, in world units (sizes the sprite canvas).
const BUILDINGS = {
  [BT.HOUSE]: {
    key: 'house', name: 'House', size: 1, cost: 120, kind: 'res', residents: 6, variants: 6, height: 1.0,
    desc: 'A family home for up to 6 residents.'
  },
  [BT.APARTMENT]: {
    key: 'apartment', name: 'Apartments', size: 1, cost: 600, kind: 'res', residents: 60, variants: 4, height: 2.75,
    desc: 'Mid-rise flats for up to 60 residents.'
  },
  [BT.SHOP]: {
    key: 'shop', name: 'Shop', size: 1, cost: 250, kind: 'com', jobs: 8, variants: 5, height: 1.0,
    desc: '8 jobs. Homes close to shops are happier.'
  },
  [BT.OFFICE]: {
    key: 'office', name: 'Office Tower', size: 2, cost: 2000, kind: 'com', jobs: 120, variants: 4, height: 6.6,
    desc: '120 jobs in a glass tower.'
  },
  [BT.FACTORY]: {
    key: 'factory', name: 'Factory', size: 2, cost: 1500, kind: 'ind', jobs: 80, variants: 3, height: 2.6,
    desc: '80 jobs, but its pollution upsets nearby homes.'
  },
  [BT.PARK]: {
    key: 'park', name: 'Park', size: 1, cost: 150, kind: 'park', upkeep: 10, variants: 4, height: 1.0,
    desc: 'Green space that lifts the mood of nearby homes.'
  },
  [BT.TOWNHALL]: {
    key: 'townhall', name: 'Town Hall', size: 2, cost: 5000, kind: 'civic', jobs: 20, upkeep: 50, variants: 1, height: 1.8,
    desc: 'Civic landmark that lifts happiness across a wide area.'
  },
};

// mode: pan = drag moves the camera, line = drag an L-shaped path,
// rect = drag a rectangle, single = click to place one 2x2 building.
const TOOLS = [
  { id: 'inspect', name: 'Select', icon: 'cursor', group: 'tools', mode: 'pan', key: 'Esc',
    hint: 'Drag to move the map. Click a building to inspect it.' },
  { id: 'road', name: 'Road', icon: 'road', group: 'tools', mode: 'line', key: 'R',
    hint: 'Drag to lay a road. Roads across water become bridges.' },
  { id: 'bulldoze', name: 'Bulldoze', icon: 'bulldoze', group: 'tools', mode: 'rect', key: 'B',
    hint: 'Drag over an area to clear buildings, roads, trees and rocks.' },
  { id: 'house', building: BT.HOUSE, group: 'build', mode: 'rect', key: '1' },
  { id: 'apartment', building: BT.APARTMENT, group: 'build', mode: 'rect', key: '2' },
  { id: 'shop', building: BT.SHOP, group: 'build', mode: 'rect', key: '3' },
  { id: 'office', building: BT.OFFICE, group: 'build', mode: 'single', key: '4' },
  { id: 'factory', building: BT.FACTORY, group: 'build', mode: 'single', key: '5' },
  { id: 'park', building: BT.PARK, group: 'build', mode: 'rect', key: '6' },
  { id: 'townhall', building: BT.TOWNHALL, group: 'build', mode: 'single', key: '7' },
  { id: 'trees', name: 'Plant Trees', icon: 'trees', group: 'land', mode: 'rect', cost: 5, key: '8',
    hint: 'Drag to plant trees on open land.' },
  { id: 'water', name: 'Water', icon: 'water', group: 'land', mode: 'rect', cost: 50, key: '9',
    hint: 'Drag to dig lakes and canals. Roads on water become bridges.' },
  { id: 'grass', name: 'Land', icon: 'land', group: 'land', mode: 'rect', cost: 50, key: '0',
    hint: 'Drag to fill in water or turn sand into grass.' },
  { id: 'sand', name: 'Sand', icon: 'sand', group: 'land', mode: 'rect', cost: 20, key: '',
    hint: 'Drag to lay sandy beaches.' },
];
const TOOL_BY_ID = Object.fromEntries(TOOLS.map(t => [t.id, t]));

// Economy and pacing.
const ROAD_COST = 10;
const BRIDGE_COST = 40;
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
