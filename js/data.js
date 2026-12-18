// Garden Defence Lab: the rule book. Every number the simulation uses lives here, so a level or
// an experiment can change one value without touching the engine. Rows and columns are 0-based
// inside the engine and 1-based on screen. Distances are in tiles, times in milliseconds.

export const ENGINE_VERSION = 'garden-v1.0';

export const TICK_MS = 50; // 20 ticks a second, always
export const ROWS = 5;
export const COLS = 9;

export const GEOMETRY = {
  spawnX: 9.4, // invaders appear just past the right edge of the lawn
  visibleX: 9.2, // shooters start firing once an invader is this far in
  breachX: -0.3, // an invader this far left has reached the house
  contact: 0.55, // an invader stops this far right of a plant's centre and bites it
  halfWidth: 0.3, // half the width of an invader's body
  projectileStartOffset: 0.3,
};

// Plants. `order` is the palette order; `role` is the one-word job shown on the card.
export const PLANTS = {
  sunbloom: {
    id: 'sunbloom',
    name: 'Sunbloom',
    role: 'Economy',
    cost: 50,
    hp: 300,
    cooldownMs: 7500,
    ability: { type: 'producer', amount: 25, intervalMs: 24000 },
    blurb: 'Makes 25 sun every 24 seconds after it is planted.',
  },
  spitter: {
    id: 'spitter',
    name: 'Seed Spitter',
    role: 'Attack',
    cost: 100,
    hp: 300,
    cooldownMs: 7500,
    ability: { type: 'shooter', damage: 20, intervalMs: 1500, speed: 6 },
    blurb: 'Spits a seed along its row every 1.5 seconds: 20 damage a hit.',
  },
  hedge: {
    id: 'hedge',
    name: 'Hedge',
    role: 'Defence',
    cost: 50,
    hp: 3600,
    cooldownMs: 30000,
    ability: { type: 'blocker' },
    blurb: 'Very tough. Invaders have to chew through it, which takes a long time.',
  },
  puffball: {
    id: 'puffball',
    name: 'Puffball',
    role: 'Trap',
    cost: 25,
    hp: 300,
    cooldownMs: 30000,
    ability: { type: 'mine', armMs: 15000, damage: 1800, reachBack: 0.6, reachFront: 1.25 },
    blurb: 'Takes 15 seconds to get ready, then bursts on the first invader to touch it: 1800 damage.',
  },
  boomberry: {
    id: 'boomberry',
    name: 'Boom Berry',
    role: 'Blast',
    cost: 150,
    hp: 300,
    cooldownMs: 50000,
    ability: { type: 'bomb', fuseMs: 1000, damage: 1800, rowsEachSide: 1, reach: 1.5 },
    blurb: 'Bursts 1 second after planting: 1800 damage to every invader in the 3 x 3 square around it.',
  },
  frost: {
    id: 'frost',
    name: 'Frost Spitter',
    role: 'Slow',
    cost: 175,
    hp: 300,
    cooldownMs: 7500,
    ability: {
      type: 'shooter',
      damage: 20,
      intervalMs: 1500,
      speed: 6,
      slow: { factor: 0.5, ms: 10000 },
    },
    blurb: 'Like a Seed Spitter, and each hit makes the invader walk and bite at half speed for 10 seconds.',
  },
};

export const PLANT_ORDER = ['sunbloom', 'spitter', 'hedge', 'puffball', 'boomberry', 'frost'];

// Invaders: garden pests. `armour` is how much of their health is shell (shown as a shell that
// cracks and falls off), so a Snail with its shell gone looks like a Slug.
export const INVADERS = {
  slug: {
    id: 'slug',
    name: 'Slug',
    plural: 'Slugs',
    hp: 200,
    armour: 0,
    speed: 0.25,
    bite: 100,
    blurb: 'The plain one. 200 health.',
  },
  snail: {
    id: 'snail',
    name: 'Snail',
    plural: 'Snails',
    hp: 560,
    armour: 360,
    speed: 0.25,
    bite: 100,
    blurb: 'A slug with a shell for armour. 560 health.',
  },
  beetle: {
    id: 'beetle',
    name: 'Beetle',
    plural: 'Beetles',
    hp: 1300,
    armour: 1100,
    speed: 0.25,
    bite: 100,
    blurb: 'Heavy armour. 1300 health: a Seed Spitter needs 65 hits.',
  },
};

export const INVADER_ORDER = ['slug', 'snail', 'beetle'];

// Blocks a program may use, by level mode.
export const MODE_BLOCKS = {
  formation: ['plant'],
  queue: ['plant'],
  program: ['plant', 'wait', 'waitUntil', 'if'],
};

export const MODES = {
  formation: {
    name: 'Formation',
    short: 'Everything is planted at the start, with a fixed amount of sun.',
  },
  queue: {
    name: 'Planting queue',
    short: 'Plants are bought one by one, in order, as soon as there is enough sun.',
  },
  program: {
    name: 'Program',
    short: 'Use WAIT, WAIT UNTIL and IF to decide when and where to plant.',
  },
};

export const msToTicks = (ms) => Math.round(ms / TICK_MS);
export const ticksToMs = (t) => t * TICK_MS;

export function formatTime(ms) {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m + ':' + (r < 10 ? '0' : '') + r.toFixed(0);
}

export function formatTimePrecise(ms) {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m + ':' + (r < 10 ? '0' : '') + r.toFixed(2);
}
