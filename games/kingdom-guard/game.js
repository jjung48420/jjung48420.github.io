'use strict';

// ============================================================
//  Config
// ============================================================
const TILE = 40;
const SELL_RATIO = 0.7;
const TARGET_MODES = ['First', 'Last', 'Strong', 'Close'];
// Levels 0–3 are regular upgrades. Upgrading past level 3 picks one of three branches,
// and levels 4, 5, 6 are tiers I, II, III of that branch.
const CHOICE_LEVEL = 3;
const MAX_LEVEL = 6;
const LEVEL_MULT = {
  dmg:   [1, 1.45, 2, 2.8, 3.8, 4.9, 6.4],
  range: [1, 1.07, 1.14, 1.22, 1.3, 1.35, 1.4],
  rate:  [1, 1.08, 1.16, 1.26, 1.36, 1.44, 1.54],
};
const UPGRADE_COST = [0.6, 0.9, 1.3, 2.0, 2.8, 4.0]; // × base cost, indexed by the current level
const SPEC_COLOR = { a: '#4fc3f7', b: '#ff7043', c: '#ce93d8' };
const SPEC_KEYS = ['a', 'b', 'c'];
const ROMAN = ['I', 'II', 'III'];
const MULT_KEYS = new Set(['dmg', 'range', 'rate', 'splash', 'dot', 'burn', 'income', 'slow']);

// unlock = number of maps that must be cleared first.
// Branch tiers: numbers in MULT_KEYS multiply the stat, chainAdd adds, anything else is set.
const TOWER_TYPES = {
  arrow: {
    name: 'Archer', cost: 50, range: 115, rate: 1.6, dmg: 11, projSpeed: 560, unlock: 0, color: '#7bc96f',
    desc: 'Fast, cheap single-target shots.',
    specs: {
      a: { name: 'Ranger', desc: 'Fires at several targets at once.',
           tiers: [{ multishot: 3 }, { multishot: 4 }, { multishot: 6 }] },
      b: { name: 'Marksman', desc: 'Long range and critical hits.',
           tiers: [{ range: 1.25, crit: 0.3 }, { range: 1.35, crit: 0.4 }, { range: 1.5, crit: 0.5, critMul: 4 }] },
      c: { name: 'Fire Archer', desc: 'Flaming arrows set enemies on fire.',
           tiers: [{ ignite: 0.6 }, { ignite: 1, rate: 1.15 }, { ignite: 1.6, rate: 1.3 }] },
    },
  },
  cannon: {
    name: 'Cannon', cost: 90, range: 100, rate: 0.55, dmg: 28, projSpeed: 320, splash: 55, unlock: 0, color: '#e0a050',
    desc: 'Lobbed shells that explode in an area.',
    specs: {
      a: { name: 'Siege Mortar', desc: 'Huge shells with a wider blast and longer range.',
           tiers: [{ dmg: 1.5, splash: 1.3, range: 1.25 }, { dmg: 1.9, splash: 1.45, range: 1.35 }, { dmg: 2.6, splash: 1.6, range: 1.5 }] },
      b: { name: 'Cluster Bombs', desc: 'Shells scatter bomblets on impact.',
           tiers: [{ bomblets: 4 }, { bomblets: 6 }, { bomblets: 9 }] },
      c: { name: 'Shock Shells', desc: 'Blasts can stun every enemy they hit.',
           tiers: [{ stun: 0.3, stunDur: 0.6 }, { stun: 0.4, stunDur: 0.8 }, { stun: 0.55, stunDur: 1 }] },
    },
  },
  frost: {
    name: 'Frost', cost: 70, range: 95, rate: 0.9, dmg: 5, projSpeed: 400, splash: 40, slow: 0.4, slowDur: 1.6, unlock: 0, color: '#7fd3f7',
    desc: 'Chills groups of enemies, slowing them down.',
    specs: {
      a: { name: 'Blizzard', desc: 'Constantly slows every enemy in range.',
           tiers: [{ aura: true }, { aura: true, range: 1.15, slow: 1.1 }, { aura: true, range: 1.3, slow: 1.2 }] },
      b: { name: 'Shatter', desc: 'Enemies hit take extra damage from every tower.',
           tiers: [{ vuln: 0.25 }, { vuln: 0.35 }, { vuln: 0.5 }] },
      c: { name: 'Deep Freeze', desc: 'Hits can freeze enemies solid.',
           tiers: [{ freeze: 0.15, freezeDur: 1 }, { freeze: 0.22, freezeDur: 1.2 }, { freeze: 0.3, freezeDur: 1.5, dmg: 2 }] },
    },
  },
  tesla: {
    name: 'Tesla', cost: 130, range: 105, rate: 0.8, dmg: 20, chain: 3, unlock: 1, color: '#f7d046',
    desc: 'Lightning that arcs between nearby enemies.',
    specs: {
      a: { name: 'Storm Coil', desc: 'Lightning jumps to many more enemies.',
           tiers: [{ chainAdd: 2 }, { chainAdd: 4 }, { chainAdd: 7 }] },
      b: { name: 'Overload', desc: 'Lightning can stun every enemy it hits.',
           tiers: [{ stun: 0.2, stunDur: 0.5 }, { stun: 0.3, stunDur: 0.6 }, { stun: 0.4, stunDur: 0.8 }] },
      c: { name: 'Supercharge', desc: 'Stronger bolts that never weaken as they jump.',
           tiers: [{ dmg: 1.3, chainDecay: 1 }, { dmg: 1.6, chainDecay: 1 }, { dmg: 2.1, chainDecay: 1, rate: 1.2 }] },
    },
  },
  sniper: {
    name: 'Sniper', cost: 150, range: 240, rate: 0.4, dmg: 85, unlock: 2, color: '#b39ddb',
    desc: 'Huge range and damage. Ignores armor.',
    specs: {
      a: { name: 'Assassin', desc: 'Instantly kills non-boss enemies left at low health.',
           tiers: [{ execute: 0.15 }, { execute: 0.22 }, { execute: 0.3 }] },
      b: { name: 'Railgun', desc: 'Shots pierce through every enemy in a line.',
           tiers: [{ pierceLine: true }, { pierceLine: true, dmg: 1.3 }, { pierceLine: true, dmg: 1.7, range: 1.15 }] },
      c: { name: 'Shrapnel', desc: 'Each shot explodes and hits nearby enemies.',
           tiers: [{ shrapnel: 40 }, { shrapnel: 55 }, { shrapnel: 70, dmg: 1.3 }] },
    },
  },
  venom: {
    name: 'Venom', cost: 80, range: 105, rate: 0.9, dmg: 4, dot: 10, dotDur: 3, splash: 26, projSpeed: 330, unlock: 3, color: '#9ccc65',
    desc: 'Poison globs that deal damage over time and mostly ignore armor.',
    specs: {
      a: { name: 'Plague', desc: 'Poison spreads to nearby enemies when a victim dies.',
           tiers: [{ spread: 70 }, { spread: 90, dot: 1.2 }, { spread: 120, dot: 1.5 }] },
      b: { name: 'Acid', desc: 'Much stronger poison that melts armor away.',
           tiers: [{ dot: 1.5, corrode: true }, { dot: 1.9, corrode: true }, { dot: 2.5, corrode: true }] },
      c: { name: 'Toxic Cloud', desc: 'Leaves a lingering poison cloud where it lands.',
           tiers: [{ cloud: 40 }, { cloud: 52 }, { cloud: 65, dot: 1.3 }] },
    },
  },
  flame: {
    name: 'Flame', cost: 110, range: 75, dmg: 30, burn: 8, cone: 0.5, unlock: 4, color: '#ff7043',
    desc: 'Short-range flamethrower that sets enemies on fire.',
    specs: {
      a: { name: 'Inferno', desc: 'Longer reach and much hotter burns.',
           tiers: [{ range: 1.25, burn: 2 }, { range: 1.35, burn: 2.6 }, { range: 1.5, burn: 3.5 }] },
      b: { name: 'Blue Flame', desc: 'Hotter fire that ignores armor.',
           tiers: [{ dmg: 1.4, pierce: true }, { dmg: 1.8, pierce: true }, { dmg: 2.4, pierce: true }] },
      c: { name: 'Napalm', desc: 'Leaves pools of burning fuel on the road.',
           tiers: [{ napalm: 35 }, { napalm: 45 }, { napalm: 58, burn: 1.5 }] },
    },
  },
  mine: {
    name: 'Gold Mine', cost: 120, range: 0, income: 25, unlock: 5, color: '#ffd54f',
    desc: 'Produces gold at the start of every wave.',
    specs: {
      a: { name: 'Bank', desc: 'Also pays interest on the gold you are holding.',
           tiers: [{ interest: 0.05, interestCap: 150 }, { interest: 0.08, interestCap: 250 }, { interest: 0.12, interestCap: 400 }] },
      b: { name: 'Diamond Mine', desc: 'Far more gold every wave.',
           tiers: [{ income: 1.8 }, { income: 2.4 }, { income: 3.2 }] },
      c: { name: 'Bounty Office', desc: 'Every enemy killed anywhere gives extra gold.',
           tiers: [{ bounty: 0.15 }, { bounty: 0.25 }, { bounty: 0.4 }] },
    },
  },
  rocket: {
    name: 'Rocket', cost: 160, range: 200, rate: 0.5, dmg: 45, splash: 40, missiles: 2, projSpeed: 360, unlock: 6, color: '#ef5350',
    desc: 'Long-range homing missiles that hit several targets.',
    specs: {
      a: { name: 'Barrage', desc: 'Fires a swarm of missiles every volley.',
           tiers: [{ missiles: 5, dmg: 0.8 }, { missiles: 7, dmg: 0.85 }, { missiles: 10, dmg: 0.9 }] },
      b: { name: 'Warhead', desc: 'One massive missile with a huge blast.',
           tiers: [{ missiles: 1, dmg: 3, splash: 2 }, { missiles: 1, dmg: 4, splash: 2.3 }, { missiles: 1, dmg: 5.5, splash: 2.6 }] },
      c: { name: 'Sky Hunter', desc: 'Extreme range and faster reloads.',
           tiers: [{ range: 1.5, rate: 1.2 }, { range: 1.8, rate: 1.35 }, { range: 2.2, rate: 1.5, dmg: 1.3 }] },
    },
  },
  laser: {
    name: 'Laser', cost: 180, range: 130, dmg: 30, ramp: 4, unlock: 7, color: '#ff5c8a',
    desc: 'Continuous beam that grows stronger the longer it stays on one target.',
    specs: {
      a: { name: 'Twin Prism', desc: 'Fires several beams at once.',
           tiers: [{ beams: 2 }, { beams: 3 }, { beams: 4 }] },
      b: { name: 'Focus Lens', desc: 'Beam ramps up to far higher damage.',
           tiers: [{ ramp: 8 }, { ramp: 12 }, { ramp: 16 }] },
      c: { name: 'Refractor', desc: 'The beam splits off to burn nearby enemies.',
           tiers: [{ refract: 1 }, { refract: 2 }, { refract: 3 }] },
    },
  },
  beacon: {
    name: 'Beacon', cost: 150, range: 100, buff: 0.15, unlock: 8, color: '#90caf9',
    desc: 'Boosts the damage of every tower in range.',
    specs: {
      a: { name: 'War Drums', desc: 'A much bigger damage boost.',
           tiers: [{ buff: 0.5 }, { buff: 0.65 }, { buff: 0.85 }] },
      b: { name: 'Watchtower', desc: 'Also boosts range and fire rate.',
           tiers: [{ rangeBuff: 0.15, rateBuff: 0.2 }, { rangeBuff: 0.2, rateBuff: 0.3 }, { rangeBuff: 0.25, rateBuff: 0.4 }] },
      c: { name: 'Curse Totem', desc: 'Enemies in range take extra damage from everything.',
           tiers: [{ curse: 0.15 }, { curse: 0.25 }, { curse: 0.35 }] },
    },
  },
};
const TOWER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-'];
Object.keys(TOWER_TYPES).forEach((type, i) => { TOWER_TYPES[type].key = TOWER_KEYS[i]; });

const ENEMY_TYPES = {
  grunt:  { name: 'Grunt',   hp: 32,  speed: 48, reward: 4,   armor: 0, r: 11, color: '#e05d5d', lives: 1 },
  runner: { name: 'Runner',  hp: 20,  speed: 92, reward: 3,   armor: 0, r: 9,  color: '#f0b429', lives: 1 },
  tank:   { name: 'Brute',   hp: 150, speed: 30, reward: 10,  armor: 4, r: 15, color: '#7a8b99', lives: 2 },
  boss:   { name: 'Warlord', hp: 900, speed: 24, reward: 120, armor: 6, r: 22, color: '#9b59b6', lives: 5 },
};

// Visual themes. ground = [hue, sat, light] base, vary = random spread of each.
const THEMES = {
  meadow: {
    ground: [98, 38, 30], vary: [10, 6, 4], light: false,
    tufts: ['rgba(20,50,15,0.45)', 'rgba(140,190,90,0.35)'], dots: ['#f5f0c8', '#f7a8c4', '#c8b4f5', '#ffe07a'],
    pathEdge: '#7d5f38', path: '#c49f68', pebbles: ['rgba(120,90,50,0.5)', 'rgba(230,210,170,0.4)'],
    decor: 'tree', foliage: ['#1f5a2b', '#2f7a3a'], rock: ['#6b6f73', '#8d9296'],
  },
  autumn: {
    ground: [52, 34, 30], vary: [14, 8, 4], light: false,
    tufts: ['rgba(60,40,10,0.45)', 'rgba(200,160,80,0.35)'], dots: ['#e0662c', '#c43d2a', '#f0b429', '#a0521c'],
    pathEdge: '#6e4e2e', path: '#b8915e', pebbles: ['rgba(110,80,45,0.5)', 'rgba(230,200,150,0.4)'],
    decor: 'tree', foliage: ['#8a3412', '#d0702a'], rock: ['#6b6460', '#8d8580'],
  },
  lake: {
    ground: [105, 40, 33], vary: [10, 6, 4], light: false,
    tufts: ['rgba(20,55,15,0.45)', 'rgba(150,200,100,0.35)'], dots: ['#ffffff', '#ffe07a', '#9fd3ff'],
    pathEdge: '#7d6238', path: '#cfae78', pebbles: ['rgba(120,90,50,0.5)', 'rgba(230,210,170,0.4)'],
    decor: 'tree', foliage: ['#1b5230', '#2d7a45'], rock: ['#6b6f73', '#8d9296'],
    water: ['#2f6f9f', '#5fa8d8'], shore: '#d8c08a',
  },
  desert: {
    ground: [40, 50, 62], vary: [6, 8, 5], light: true,
    tufts: ['rgba(150,110,60,0.35)', 'rgba(255,245,215,0.4)'], dots: ['#b08850', '#f0e0b8'],
    pathEdge: '#8a5f3a', path: '#b88a5a', pebbles: ['rgba(110,70,40,0.4)', 'rgba(240,210,160,0.35)'],
    decor: 'cactus', foliage: ['#3f7d3a', '#5fa352'], rock: ['#a08060', '#c4a682'],
  },
  swamp: {
    ground: [78, 26, 22], vary: [12, 8, 4], light: false,
    tufts: ['rgba(10,25,10,0.5)', 'rgba(130,160,70,0.3)'], dots: ['#c5e17a', '#7a9a3a'],
    pathEdge: '#3f3423', path: '#7a6847', pebbles: ['rgba(40,30,20,0.5)', 'rgba(170,150,110,0.35)'],
    decor: 'reed', foliage: ['#4a6a2a', '#7a5a32'], rock: ['#4a4f44', '#6a6f60'],
    water: ['#24402f', '#4a6b45'], shore: '#3a3a22',
  },
  snow: {
    ground: [208, 30, 88], vary: [8, 10, 4], light: true,
    tufts: ['rgba(140,160,185,0.4)', 'rgba(255,255,255,0.7)'], dots: ['#ffffff', '#cfdcea'],
    pathEdge: '#66778a', path: '#a3b2c2', pebbles: ['rgba(80,95,115,0.45)', 'rgba(255,255,255,0.55)'],
    decor: 'pine', foliage: ['#1d4a3a', '#2b6b52'], rock: ['#7d8a96', '#a5b2bd'],
  },
  canyon: {
    ground: [16, 42, 40], vary: [8, 8, 5], light: false,
    tufts: ['rgba(80,30,15,0.4)', 'rgba(240,170,120,0.3)'], dots: ['#e8a06a', '#7a3a22'],
    pathEdge: '#6a3a22', path: '#d9a066', pebbles: ['rgba(100,50,25,0.45)', 'rgba(255,220,180,0.35)'],
    decor: 'mesa', foliage: ['#7a3a22', '#b0603a'], rock: ['#8a4a2a', '#b06a40'],
  },
  volcano: {
    ground: [12, 14, 17], vary: [10, 6, 4], light: false,
    tufts: ['rgba(0,0,0,0.35)', 'rgba(255,100,40,0.22)'], dots: ['#ff6a1a', '#ffb347'],
    pathEdge: '#e8501a', path: '#3d322e', pebbles: ['rgba(0,0,0,0.4)', 'rgba(255,120,40,0.35)'],
    decor: 'spire', foliage: ['#231c1a', '#3e3230'], rock: ['#3a3330', '#5a4f4a'],
  },
  night: {
    ground: [226, 28, 19], vary: [10, 8, 4], light: false,
    tufts: ['rgba(0,0,20,0.4)', 'rgba(120,150,220,0.25)'], dots: ['#9fd3ff', '#fff59d', '#ffffff'],
    pathEdge: '#252a38', path: '#596178', pebbles: ['rgba(20,25,40,0.5)', 'rgba(190,200,230,0.3)'],
    decor: 'ruin', foliage: ['#3a4256', '#5f6a85'], rock: ['#3a4054', '#59617a'],
  },
  void: {
    ground: [268, 26, 13], vary: [12, 8, 4], light: false,
    tufts: ['rgba(0,0,0,0.4)', 'rgba(180,120,255,0.22)'], dots: ['#b388ff', '#7c4dff', '#e1bee7'],
    pathEdge: '#9c6bff', path: '#2a2238', pebbles: ['rgba(0,0,0,0.4)', 'rgba(180,140,255,0.3)'],
    decor: 'crystal', foliage: ['#4527a0', '#9575cd'], rock: ['#2e2640', '#4a3f66'],
    water: ['#050308', '#1c1030'], shore: '#7c4dff',
  },
};

// Maps get larger, gain extra roads/structures and scale up enemy strength.
// paths: lists of tile waypoints (first point off-screen). water: unbuildable rectangles [c0, r0, c1, r1].
const MAPS = [
  {
    id: 'meadow', name: 'Green Meadow', theme: 'meadow', difficulty: 1, seed: 11,
    cols: 20, rows: 13, waves: 15, gold: 220, lives: 20, hpMul: 0.8, countMul: 1,
    desc: 'A gentle start. One winding road to defend.',
    paths: [
      [[-1, 2], [4, 2], [4, 9], [9, 9], [9, 3], [15, 3], [15, 10], [19, 10]],
    ],
  },
  {
    id: 'autumn', name: 'Autumn Woods', theme: 'autumn', difficulty: 2, seed: 7,
    cols: 24, rows: 16, waves: 20, gold: 250, lives: 20, hpMul: 1, countMul: 1.1,
    desc: 'A longer march through the forest, with tougher foes.',
    paths: [
      [[-1, 3], [5, 3], [5, 11], [11, 11], [11, 4], [18, 4], [18, 13], [23, 13]],
    ],
  },
  {
    id: 'lakeside', name: 'Lakeside Fork', theme: 'lake', difficulty: 3, seed: 19,
    cols: 26, rows: 17, waves: 20, gold: 280, lives: 20, hpMul: 1.1, countMul: 1.15,
    desc: 'The road splits around a lake. Enemies take either side.',
    paths: [
      [[-1, 8], [5, 8], [5, 3], [19, 3], [19, 8], [25, 8]],
      [[-1, 8], [5, 8], [5, 13], [19, 13], [19, 8], [25, 8]],
    ],
    water: [[8, 6, 16, 10], [21, 11, 23, 14], [1, 12, 3, 15]],
  },
  {
    id: 'desert', name: 'Desert Crossing', theme: 'desert', difficulty: 3, seed: 23,
    cols: 28, rows: 18, waves: 25, gold: 300, lives: 20, hpMul: 1.35, countMul: 1.2,
    desc: 'Two caravan routes that only meet at the gate.',
    paths: [
      [[4, -1], [4, 5], [12, 5], [12, 2], [20, 2], [20, 8], [25, 8], [25, 14], [27, 14]],
      [[-1, 14], [7, 14], [7, 9], [14, 9], [14, 15], [22, 15], [22, 12], [25, 12], [25, 14], [27, 14]],
    ],
  },
  {
    id: 'spiral', name: 'Serpent Bog', theme: 'swamp', difficulty: 4, seed: 41,
    cols: 30, rows: 19, waves: 25, gold: 320, lives: 20, hpMul: 1.5, countMul: 1.4, speedMul: 1.2,
    desc: 'A long road spirals into a castle at the heart of the bog. Enemies move fast.',
    paths: [
      [[-1, 4], [25, 4], [25, 14], [4, 14], [4, 7], [22, 7], [22, 11], [7, 11], [7, 9], [14, 9]],
    ],
    water: [[26, 0, 29, 2], [0, 16, 3, 18], [27, 15, 29, 18]],
  },
  {
    id: 'frost', name: 'Frozen Pass', theme: 'snow', difficulty: 4, seed: 5,
    cols: 32, rows: 20, waves: 30, gold: 350, lives: 20, hpMul: 1.35, countMul: 1.3,
    desc: 'Two long mountain trails that only meet at the very end.',
    paths: [
      [[-1, 3], [8, 3], [8, 8], [16, 8], [16, 2], [24, 2], [24, 10], [31, 10]],
      [[-1, 16], [6, 16], [6, 12], [13, 12], [13, 17], [21, 17], [21, 13], [27, 13], [27, 10], [31, 10]],
    ],
  },
  {
    id: 'canyon', name: 'Canyon Crossroads', theme: 'canyon', difficulty: 4, seed: 13,
    cols: 34, rows: 21, waves: 30, gold: 380, lives: 20, hpMul: 1.45, countMul: 1.35,
    desc: 'Two roads cross three times on their way to two different castles.',
    paths: [
      [[-1, 5], [10, 5], [10, 15], [22, 15], [22, 5], [33, 5]],
      [[6, -1], [6, 10], [16, 10], [16, 2], [27, 2], [27, 20]],
    ],
  },
  {
    id: 'volcano', name: 'Molten Core', theme: 'volcano', difficulty: 5, seed: 31,
    cols: 36, rows: 22, waves: 35, gold: 450, lives: 25, hpMul: 1.5, countMul: 1.4,
    desc: 'Three portals, three roads, one castle.',
    paths: [
      [[-1, 2], [8, 2], [8, 7], [15, 7], [15, 2], [24, 2], [24, 7], [31, 7], [31, 11], [35, 11]],
      [[-1, 11], [10, 11], [10, 14], [20, 14], [20, 11], [35, 11]],
      [[6, 22], [6, 18], [26, 18], [26, 15], [33, 15], [33, 11], [35, 11]],
    ],
  },
  {
    id: 'winds', name: 'Four Winds', theme: 'night', difficulty: 5, seed: 47,
    cols: 38, rows: 23, waves: 35, gold: 500, lives: 25, hpMul: 1.55, countMul: 1.5,
    desc: 'Enemies march from all four directions toward a castle in the center.',
    paths: [
      [[-1, 3], [8, 3], [8, 9], [3, 9], [3, 15], [10, 15], [10, 11], [19, 11]],
      [[38, 19], [29, 19], [29, 13], [34, 13], [34, 7], [27, 7], [27, 11], [19, 11]],
      [[30, -1], [30, 3], [14, 3], [14, 7], [19, 7], [19, 11]],
      [[8, 23], [8, 19], [22, 19], [22, 15], [19, 15], [19, 11]],
    ],
  },
  {
    id: 'abyss', name: 'The Abyss', theme: 'void', difficulty: 5, seed: 59,
    cols: 40, rows: 24, waves: 40, gold: 550, lives: 25, hpMul: 3, countMul: 1.7,
    desc: 'The final land. Three roads wind between bottomless chasms.',
    paths: [
      [[-1, 3], [14, 3], [14, 7], [26, 7], [26, 3], [34, 3], [34, 12], [39, 12]],
      [[-1, 12], [9, 12], [9, 10], [20, 10], [20, 12], [30, 12], [30, 16], [34, 16], [34, 12], [39, 12]],
      [[12, 24], [12, 19], [27, 19], [27, 16], [34, 16], [34, 12], [39, 12]],
    ],
    water: [[2, 5, 6, 9], [15, 13, 18, 16], [28, 8, 32, 10], [36, 15, 38, 20], [21, 21, 25, 23], [17, 0, 23, 4]],
  },
];

// ============================================================
//  Utilities
// ============================================================
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function mulberry32(seed) {
  return function () {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerpAngle(a, b, t) {
  const d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}
function angleDiff(a, b) { return Math.abs(((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI); }

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
function hexRGB(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${n >> 16},${(n >> 8) & 255},${n & 255}`;
}

function fmtNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return Math.round(n / 1e3) + 'k';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(Math.round(n));
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); }
function ellipse(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); }
function poly(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }

// ============================================================
//  Map building
// ============================================================
const DPR = Math.min(window.devicePixelRatio || 1, 2);

function makeLayer(w, h, scale, draw) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  draw(g);
  return c;
}

function drawDecor(g, t, theme) {
  const s = t.s, [dark, lite] = theme.foliage;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  ellipse(g, t.x + 3, t.y + 12 * s, 15 * s, 6 * s); g.fill();
  switch (theme.decor) {
    case 'tree': {
      g.fillStyle = '#5b3b22';
      g.fillRect(t.x - 2.5 * s, t.y, 5 * s, 12 * s);
      const blobs = [[-7, -4, 10], [7, -4, 10], [0, -12, 11], [0, -2, 11]];
      g.fillStyle = dark;
      for (const [bx, by, br] of blobs) { circle(g, t.x + bx * s, t.y + by * s, br * s); g.fill(); }
      g.fillStyle = lite;
      for (const [bx, by, br] of blobs) { circle(g, t.x + bx * s - 2, t.y + by * s - 2, br * s * 0.75); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,0.12)';
      circle(g, t.x - 3 * s, t.y - 15 * s, 4 * s); g.fill();
      break;
    }
    case 'pine': {
      g.fillStyle = '#4a3322';
      g.fillRect(t.x - 2 * s, t.y + 4 * s, 4 * s, 9 * s);
      for (let i = 0; i < 3; i++) {
        const w = (14 - i * 3.5) * s, top = t.y - (6 + i * 8) * s - 8 * s, base = t.y + (6 - i * 8) * s;
        g.fillStyle = i % 2 ? lite : dark;
        poly(g, [[t.x, top], [t.x + w, base], [t.x - w, base]]); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.9)';
        poly(g, [[t.x, top], [t.x + w * 0.35, top + (base - top) * 0.35], [t.x - w * 0.35, top + (base - top) * 0.35]]); g.fill();
      }
      break;
    }
    case 'cactus': {
      g.lineCap = 'round';
      g.strokeStyle = dark; g.lineWidth = 9 * s;
      g.beginPath(); g.moveTo(t.x, t.y + 10 * s); g.lineTo(t.x, t.y - 14 * s); g.stroke();
      g.lineWidth = 6 * s;
      g.beginPath(); g.moveTo(t.x - 1, t.y); g.lineTo(t.x - 9 * s, t.y); g.lineTo(t.x - 9 * s, t.y - 9 * s); g.stroke();
      g.beginPath(); g.moveTo(t.x + 1, t.y - 4 * s); g.lineTo(t.x + 8 * s, t.y - 4 * s); g.lineTo(t.x + 8 * s, t.y - 12 * s); g.stroke();
      g.strokeStyle = lite; g.lineWidth = 2.5 * s;
      g.beginPath(); g.moveTo(t.x - 1.5 * s, t.y + 8 * s); g.lineTo(t.x - 1.5 * s, t.y - 13 * s); g.stroke();
      g.lineCap = 'butt';
      break;
    }
    case 'spire': {
      g.fillStyle = dark;
      poly(g, [[t.x - 11 * s, t.y + 11 * s], [t.x - 4 * s, t.y - 18 * s], [t.x + s, t.y - 6 * s], [t.x + 5 * s, t.y - 22 * s], [t.x + 12 * s, t.y + 11 * s]]);
      g.fill();
      g.fillStyle = lite;
      poly(g, [[t.x - 4 * s, t.y - 18 * s], [t.x - s, t.y + 11 * s], [t.x - 11 * s, t.y + 11 * s]]); g.fill();
      g.strokeStyle = 'rgba(255,110,30,0.85)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(t.x + 5 * s, t.y - 14 * s); g.lineTo(t.x + 3 * s, t.y - 4 * s); g.lineTo(t.x + 6 * s, t.y + 6 * s); g.stroke();
      break;
    }
    case 'reed': {
      g.strokeStyle = dark; g.lineWidth = 1.6;
      for (const [ox, h] of [[-6, 20], [-1, 26], [4, 22], [8, 16]]) {
        g.beginPath(); g.moveTo(t.x + ox * s, t.y + 10 * s);
        g.quadraticCurveTo(t.x + (ox + 2) * s, t.y - 4 * s, t.x + (ox + 1) * s, t.y + (10 - h) * s); g.stroke();
        g.fillStyle = lite; roundRect(g, t.x + (ox - 0.5) * s, t.y + (10 - h) * s, 3 * s, 7 * s, 1.5); g.fill();
      }
      break;
    }
    case 'mesa': {
      g.fillStyle = dark;
      poly(g, [[t.x - 14 * s, t.y + 11 * s], [t.x - 10 * s, t.y - 10 * s], [t.x + 9 * s, t.y - 12 * s], [t.x + 14 * s, t.y + 11 * s]]); g.fill();
      g.fillStyle = lite;
      poly(g, [[t.x - 10 * s, t.y - 10 * s], [t.x + 9 * s, t.y - 12 * s], [t.x + 10 * s, t.y - 6 * s], [t.x - 11 * s, t.y - 4 * s]]); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(t.x - 12 * s, t.y + 3 * s); g.lineTo(t.x + 12 * s, t.y + 2 * s); g.stroke();
      break;
    }
    case 'ruin': {
      g.fillStyle = dark; g.fillRect(t.x - 6 * s, t.y - 16 * s, 12 * s, 27 * s);
      g.fillStyle = lite; g.fillRect(t.x - 6 * s, t.y - 16 * s, 4 * s, 27 * s);
      g.fillStyle = dark;
      poly(g, [[t.x - 8 * s, t.y - 16 * s], [t.x + 8 * s, t.y - 16 * s], [t.x + 5 * s, t.y - 21 * s], [t.x - 2 * s, t.y - 18 * s], [t.x - 6 * s, t.y - 22 * s]]); g.fill();
      g.fillStyle = lite; g.fillRect(t.x + 8 * s, t.y + 6 * s, 6 * s, 4 * s);
      g.fillStyle = 'rgba(159,211,255,0.5)'; circle(g, t.x + 2 * s, t.y - 4 * s, 1.5); g.fill();
      break;
    }
    case 'crystal': {
      for (const [ox, h, w] of [[-6, 16, 4], [5, 22, 5], [0, 12, 3.5]]) {
        g.fillStyle = dark;
        poly(g, [[t.x + (ox - w) * s, t.y + 10 * s], [t.x + ox * s, t.y + (10 - h) * s], [t.x + (ox + w) * s, t.y + 10 * s]]); g.fill();
        g.fillStyle = lite;
        poly(g, [[t.x + ox * s, t.y + (10 - h) * s], [t.x + (ox + w) * s, t.y + 10 * s], [t.x + ox * s, t.y + 10 * s]]); g.fill();
      }
      g.fillStyle = 'rgba(180,140,255,0.15)'; circle(g, t.x, t.y, 14 * s); g.fill();
      break;
    }
  }
}

function buildMap(def, scale) {
  const cols = def.cols, rows = def.rows, w = cols * TILE, h = rows * TILE;
  const theme = THEMES[def.theme];
  const key = (c, r) => r * cols + c;
  const inB = (c, r) => c >= 0 && c < cols && r >= 0 && r < rows;

  const paths = def.paths.map(tiles => {
    const wps = tiles.map(([c, r]) => ({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 }));
    const segs = [];
    let len = 0;
    for (let i = 0; i < wps.length - 1; i++) {
      const a = wps[i], b = wps[i + 1];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      segs.push({ a, b, len: l, start: len, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l });
      len += l;
    }
    return { wps, segs, len };
  });

  const pathTiles = new Set();
  for (const tiles of def.paths) {
    for (let i = 0; i < tiles.length - 1; i++) {
      let [c, r] = tiles[i];
      const [c1, r1] = tiles[i + 1];
      const sc = Math.sign(c1 - c), sr = Math.sign(r1 - r);
      for (;;) {
        if (inB(c, r)) pathTiles.add(key(c, r));
        if (c === c1 && r === r1) break;
        c += sc; r += sr;
      }
    }
  }
  const isP = (c, r) => inB(c, r) && pathTiles.has(key(c, r));

  const water = new Set();
  for (const [c0, r0, c1, r1] of def.water || []) {
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (inB(c, r) && !pathTiles.has(key(c, r))) water.add(key(c, r));
    }
  }
  const isW = (c, r) => inB(c, r) && water.has(key(c, r));

  // Decorations block building but stay off tiles next to the road so good spots remain.
  const blocked = new Set([...pathTiles, ...water]);
  const decor = [];
  const rng = mulberry32(def.seed);
  const want = Math.round(cols * rows * 0.06);
  for (let tries = 0; decor.length < want && tries < 5000; tries++) {
    const c = Math.floor(rng() * cols), r = Math.floor(rng() * rows);
    if (blocked.has(key(c, r))) continue;
    let near = false;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (isP(c + dc, r + dr)) near = true;
    if (near) continue;
    blocked.add(key(c, r));
    decor.push({ x: c * TILE + TILE / 2 + (rng() - 0.5) * 6, y: r * TILE + TILE / 2 + (rng() - 0.5) * 6, s: 0.85 + rng() * 0.3 });
  }
  decor.sort((a, b) => a.y - b.y);

  // Portals sit at each road's entry edge; castles at each unique road end.
  const portals = [], castles = [], seen = new Set();
  def.paths.forEach((tiles, i) => {
    const p = paths[i], a = p.wps[0], s = p.segs[0];
    const pos = { x: a.x + s.dx * (TILE / 2 + 6), y: a.y + s.dy * (TILE / 2 + 6), angle: Math.atan2(s.dy, s.dx) };
    const pk = `p${Math.round(pos.x)},${Math.round(pos.y)}`;
    if (!seen.has(pk)) { seen.add(pk); portals.push(pos); }
    const end = p.wps[p.wps.length - 1], endTile = tiles[tiles.length - 1];
    const ck = `c${end.x},${end.y}`;
    if (!seen.has(ck)) { seen.add(ck); castles.push({ x: end.x, y: end.y, right: endTile[0] === cols - 1 }); }
  });

  const bg = makeLayer(w, h, scale, g => {
    const r2 = mulberry32(def.seed * 7 + 1);
    const [gh, gs, gl] = theme.ground, [vh, vs, vl] = theme.vary;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.fillStyle = `hsl(${gh + (r2() - 0.5) * vh}, ${gs + (r2() - 0.5) * vs}%, ${gl + (r2() - 0.5) * vl}%)`;
        g.fillRect(c * TILE, r * TILE, TILE + 0.5, TILE + 0.5);
      }
    }
    const area = cols * rows;
    for (let i = 0; i < area * 2.4; i++) {
      const x = r2() * w, y = r2() * h;
      g.strokeStyle = theme.tufts[r2() < 0.5 ? 0 : 1];
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r2() - 0.5) * 4, y - 3 - r2() * 3); g.stroke();
    }
    for (let i = 0; i < area * 0.2; i++) {
      g.fillStyle = theme.dots[Math.floor(r2() * theme.dots.length)];
      circle(g, r2() * w, r2() * h, 1.4); g.fill();
    }
    // Water / chasms
    if (water.size) {
      const [deep, shallow] = theme.water;
      for (const k of water) {
        const c = k % cols, r = Math.floor(k / cols);
        g.fillStyle = deep; g.fillRect(c * TILE, r * TILE, TILE + 0.5, TILE + 0.5);
      }
      for (const k of water) {
        const c = k % cols, r = Math.floor(k / cols), x = c * TILE, y = r * TILE;
        const edges = [[!isW(c, r - 1), x, y, TILE, 1], [!isW(c, r + 1), x, y + TILE, TILE, -1],
                       [!isW(c - 1, r), x, y, 1, TILE], [!isW(c + 1, r), x + TILE, y, -1, TILE]];
        for (const [open, ex, ey, ew, eh] of edges) {
          if (!open) continue;
          // shallow band then shoreline, measured inward from the open edge
          const band = (size, color) => {
            g.fillStyle = color;
            if (Math.abs(ew) === 1) g.fillRect(ew > 0 ? ex : ex - size, ey, size, eh);
            else g.fillRect(ex, eh > 0 ? ey : ey - size, ew, size);
          };
          band(7, shallow);
          band(3, theme.shore);
        }
        g.strokeStyle = hexA(shallow, 0.6); g.lineWidth = 1.2;
        for (let i = 0; i < 2; i++) {
          const wx = x + 8 + r2() * 20, wy = y + 10 + r2() * 20;
          g.beginPath(); g.arc(wx, wy, 5, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        }
      }
    }
    // Draw each road layer across all paths so overlapping sections blend cleanly
    const stroke = (width, color, oy = 0) => {
      g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round';
      for (const p of paths) {
        g.beginPath();
        p.wps.forEach((pt, i) => (i ? g.lineTo(pt.x, pt.y + oy) : g.moveTo(pt.x, pt.y + oy)));
        g.stroke();
      }
    };
    stroke(TILE + 4, 'rgba(0,0,0,0.25)', 3);
    stroke(TILE + 2, theme.pathEdge);
    stroke(TILE - 6, theme.path);
    stroke(TILE - 18, 'rgba(255,240,200,0.08)');
    for (const k of pathTiles) {
      const c = k % cols, r = Math.floor(k / cols);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = theme.pebbles[r2() < 0.5 ? 0 : 1];
        ellipse(g, c * TILE + 6 + r2() * (TILE - 12), r * TILE + 6 + r2() * (TILE - 12), 1.5 + r2() * 1.5, 1 + r2());
        g.fill();
      }
    }
    for (let i = 0; i < area * 0.05; i++) {
      const c = Math.floor(r2() * cols), r = Math.floor(r2() * rows);
      if (blocked.has(key(c, r))) continue;
      const x = c * TILE + 8 + r2() * 24, y = r * TILE + 8 + r2() * 24;
      g.fillStyle = theme.rock[0]; ellipse(g, x, y, 4, 3); g.fill();
      g.fillStyle = theme.rock[1]; ellipse(g, x - 1, y - 1, 2.5, 1.6); g.fill();
    }
    for (const t of decor) drawDecor(g, t, theme);
  });

  const grid = makeLayer(w, h, scale, g => {
    g.strokeStyle = theme.light ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)';
    g.lineWidth = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!blocked.has(key(c, r))) g.strokeRect(c * TILE + 0.5, r * TILE + 0.5, TILE - 1, TILE - 1);
      }
    }
  });

  return { def, theme, cols, rows, w, h, paths, pathTiles, blocked, decor, portals, castles, bg, grid };
}

// Current map globals (set by loadMap)
let MAP, COLS, ROWS, W, H, PATHS, BLOCKED, FS = 1;
const tileKey = (c, r) => r * COLS + c;
const inBounds = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function loadMap(index) {
  MAP = buildMap(MAPS[index], DPR);
  MAP.index = index;
  COLS = MAP.cols; ROWS = MAP.rows; W = MAP.w; H = MAP.h;
  PATHS = MAP.paths; BLOCKED = MAP.blocked;
  FS = Math.max(1, W / 960); // keep text readable as big maps get scaled down
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  canvas.style.aspectRatio = `${W} / ${H}`;
}

function posAt(path, d) {
  for (const s of path.segs) {
    if (d <= s.start + s.len) {
      const t = Math.max(0, d - s.start);
      return { x: s.a.x + s.dx * t, y: s.a.y + s.dy * t, dx: s.dx, dy: s.dy };
    }
  }
  const s = path.segs[path.segs.length - 1];
  return { x: s.b.x, y: s.b.y, dx: s.dx, dy: s.dy };
}

// ============================================================
//  Sound (synthesized with WebAudio, no asset files)
// ============================================================
const Sound = {
  ctx: null, master: null, noiseBuf: null, muted: false, last: {},
  init() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, len);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } catch (e) { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  ok(name, gap) {
    if (this.muted || !this.ctx) return false;
    const now = this.ctx.currentTime;
    if (this.last[name] !== undefined && now - this.last[name] < gap) return false;
    this.last[name] = now;
    return true;
  },
  tone(freq, dur, { type = 'square', vol = 0.1, slide = 0, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, { vol = 0.2, freq = 1000, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur);
  },
  play(name) {
    switch (name) {
      case 'arrow':   if (this.ok(name, 0.06)) this.tone(900, 0.06, { type: 'triangle', vol: 0.05, slide: -500 }); break;
      case 'cannon':  if (this.ok(name, 0.1)) this.noise(0.15, { vol: 0.15, freq: 500 }); break;
      case 'boom':    if (this.ok(name, 0.07)) { this.noise(0.4, { vol: 0.3, freq: 400 }); this.tone(120, 0.3, { type: 'sine', vol: 0.2, slide: -80 }); } break;
      case 'frost':   if (this.ok(name, 0.08)) this.tone(1400, 0.12, { type: 'sine', vol: 0.04, slide: 600 }); break;
      case 'zap':     if (this.ok(name, 0.07)) { this.noise(0.12, { vol: 0.1, freq: 4000 }); this.tone(220, 0.1, { type: 'sawtooth', vol: 0.04, slide: 400 }); } break;
      case 'snipe':   if (this.ok(name, 0.1)) { this.noise(0.15, { vol: 0.25, freq: 3000 }); this.tone(600, 0.15, { vol: 0.05, slide: -500 }); } break;
      case 'venom':   if (this.ok(name, 0.08)) this.tone(320, 0.12, { type: 'sine', vol: 0.06, slide: -200 }); break;
      case 'flame':   if (this.ok(name, 0.12)) this.noise(0.14, { vol: 0.05, freq: 900 }); break;
      case 'rocket':  if (this.ok(name, 0.1)) { this.noise(0.25, { vol: 0.1, freq: 1500 }); this.tone(200, 0.25, { type: 'sawtooth', vol: 0.03, slide: 300 }); } break;
      case 'laser':   if (this.ok(name, 0.25)) this.tone(95, 0.25, { type: 'sawtooth', vol: 0.015 }); break;
      case 'coin':    if (this.ok(name, 0.05)) { this.tone(1200, 0.08, { type: 'triangle', vol: 0.08 }); this.tone(1600, 0.12, { type: 'triangle', vol: 0.08, delay: 0.06 }); } break;
      case 'crit':    if (this.ok(name, 0.08)) this.tone(1500, 0.08, { type: 'square', vol: 0.04, slide: 500 }); break;
      case 'kill':    if (this.ok(name, 0.04)) this.tone(rand(500, 700), 0.08, { vol: 0.035, slide: 300 }); break;
      case 'leak':    if (this.ok(name, 0.1)) this.tone(200, 0.4, { type: 'sawtooth', vol: 0.12, slide: -120 }); break;
      case 'place':   if (this.ok(name, 0)) { this.tone(300, 0.08, { type: 'triangle', vol: 0.15 }); this.tone(450, 0.1, { type: 'triangle', vol: 0.15, delay: 0.06 }); } break;
      case 'upgrade': if (this.ok(name, 0)) [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, { type: 'triangle', vol: 0.12, delay: i * 0.07 })); break;
      case 'spec':    if (this.ok(name, 0)) [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', vol: 0.12, delay: i * 0.07 })); break;
      case 'sell':    if (this.ok(name, 0)) { this.tone(700, 0.1, { type: 'triangle', vol: 0.12 }); this.tone(500, 0.12, { type: 'triangle', vol: 0.12, delay: 0.07 }); } break;
      case 'wave':    if (this.ok(name, 0)) [392, 523, 659].forEach((f, i) => this.tone(f, 0.18, { type: 'square', vol: 0.06, delay: i * 0.12 })); break;
      case 'error':   if (this.ok(name, 0.1)) this.tone(150, 0.15, { vol: 0.06 }); break;
      case 'click':   if (this.ok(name, 0.03)) this.tone(600, 0.05, { type: 'triangle', vol: 0.08 }); break;
      case 'win':     if (this.ok(name, 0)) [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.15, delay: i * 0.15 })); break;
      case 'lose':    if (this.ok(name, 0)) [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, { type: 'sawtooth', vol: 0.08, delay: i * 0.2 })); break;
    }
  },
};

// ============================================================
//  Saved progress & settings
// ============================================================
const Progress = {
  key: 'kingdom-guard-v2',
  data: { unlocked: 1, best: {} },
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(this.key));
      if (d && typeof d.unlocked === 'number') this.data = { unlocked: d.unlocked, best: d.best || {} };
    } catch (e) { /* storage unavailable: play without saving */ }
  },
  save() {
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* ignore */ }
  },
  record(index, wave, won, stars) {
    const id = MAPS[index].id;
    const b = this.data.best[id] || { wave: 0, stars: 0 };
    b.wave = Math.max(b.wave, wave);
    if (won) b.stars = Math.max(b.stars, stars);
    this.data.best[id] = b;
    if (won) this.data.unlocked = Math.min(MAPS.length, Math.max(this.data.unlocked, index + 2));
    this.save();
  },
  recordEndless(index, wave) {
    const b = this.data.best[MAPS[index].id];
    if (!b) return;
    b.endless = Math.max(b.endless || 0, wave);
    this.save();
  },
  reset() { this.data = { unlocked: 1, best: {} }; this.save(); },
  // Number of maps cleared in order (the final map counts once it has stars)
  cleared() {
    const last = this.data.best[MAPS[MAPS.length - 1].id];
    return this.data.unlocked - 1 + (last && last.stars ? 1 : 0);
  },
};

const isUnlocked = type => TOWER_TYPES[type].unlock <= Progress.cleared();

// ============================================================
//  Towers
// ============================================================
function statsFor(type, level, spec) {
  const d = TOWER_TYPES[type];
  const s = {
    dmg: (d.dmg || 0) * LEVEL_MULT.dmg[level],
    range: d.range * LEVEL_MULT.range[level],
    rate: (d.rate || 0) * LEVEL_MULT.rate[level],
    splash: d.splash ? d.splash * (1 + 0.08 * level) : 0,
    slow: d.slow ? d.slow + 0.04 * Math.min(level, 4) : 0,
    chain: d.chain ? d.chain + Math.floor(level / 2) : 0,
    dot: d.dot ? d.dot * LEVEL_MULT.dmg[level] : 0,
    burn: d.burn ? d.burn * LEVEL_MULT.dmg[level] : 0,
    income: d.income ? d.income * [1, 1.6, 2.4, 3.4, 4.6, 5.8, 7.4][level] : 0,
    missiles: d.missiles ? d.missiles + (level >= 2 ? 1 : 0) : 0,
    ramp: d.ramp || 0, beams: d.ramp ? 1 : 0,
    buff: d.buff ? d.buff + 0.05 * level : 0, rangeBuff: 0, rateBuff: 0,
  };
  if (level > CHOICE_LEVEL && spec) {
    for (const [k, v] of Object.entries(d.specs[spec].tiers[level - CHOICE_LEVEL - 1])) {
      if (MULT_KEYS.has(k)) s[k] *= v;
      else if (k === 'chainAdd') s.chain += v;
      else s[k] = v;
    }
  }
  s.slow = Math.min(0.8, s.slow);
  if (s.income) s.income = Math.round(s.income);
  return s;
}

const tierOf = t => (t.spec ? t.level - CHOICE_LEVEL : 0); // 1–3 once a branch is chosen
const towerTitle = t => (t.spec ? `${t.def.specs[t.spec].name} ${ROMAN[tierOf(t) - 1]}` : `Level ${t.level + 1}`);

let towerSeq = 0;
class Tower {
  constructor(type, c, r) {
    this.id = ++towerSeq;
    this.type = type;
    this.def = TOWER_TYPES[type];
    this.c = c; this.r = r;
    this.x = c * TILE + TILE / 2;
    this.y = r * TILE + TILE / 2;
    this.level = 0;
    this.spec = null;
    this.cd = 0;
    this.angle = -Math.PI / 2;
    this.recoil = 0;
    this.spent = this.def.cost;
    this.mode = 0;
    this.kills = 0;
    this.dmgDealt = 0;
    this.goldEarned = 0;
    this.buffDmg = 0; this.buffRange = 0; this.buffRate = 0;
    this.rampT = 0; this.beamTargets = [];
    this.computeStats();
  }
  computeStats() {
    const s = statsFor(this.type, this.level, this.spec);
    const bd = 1 + this.buffDmg;
    s.dmg *= bd; s.dot *= bd; s.burn *= bd;
    s.range *= 1 + this.buffRange;
    s.rate *= 1 + this.buffRate;
    Object.assign(this, s);
  }
  upgradeCost() { return this.level >= MAX_LEVEL ? null : Math.round(this.def.cost * UPGRADE_COST[this.level]); }
  sellValue() { return Math.floor(this.spent * SELL_RATIO); }
  get attacks() { return this.type !== 'mine' && this.type !== 'beacon'; }
}

// Beacons boost towers in range (the strongest beacon wins; they don't stack).
// Also refreshes the global kill bounty from Bounty Office mines.
function recomputeBuffs() {
  const beacons = state.towers.filter(t => t.type === 'beacon');
  for (const b of beacons) b.computeStats();
  state.bounty = 0;
  for (const t of state.towers) if (t.type === 'mine') { t.computeStats(); state.bounty = Math.max(state.bounty, t.bounty || 0); }
  for (const t of state.towers) {
    if (!t.attacks) { t.computeStats(); continue; }
    t.buffDmg = 0; t.buffRange = 0; t.buffRate = 0;
    for (const b of beacons) {
      if (dist2(b, t) <= b.range * b.range) {
        t.buffDmg = Math.max(t.buffDmg, b.buff);
        t.buffRange = Math.max(t.buffRange, b.rangeBuff);
        t.buffRate = Math.max(t.buffRate, b.rateBuff);
      }
    }
    t.computeStats();
  }
}

// ============================================================
//  Enemies
// ============================================================
class Enemy {
  constructor(type, wave, pathIndex) {
    const def = ENEMY_TYPES[type];
    const n = wave - 1;
    this.type = type;
    this.def = def;
    this.path = PATHS[pathIndex];
    // Map difficulty scales how fast enemies grow, so early waves stay fair on every map
    let hp = def.hp * (1 + (0.22 * n + 0.024 * n * n) * MAP.def.hpMul);
    // Endless: health compounds every wave past the map's last wave
    const extra = Math.max(0, wave - MAP.def.waves);
    hp *= Math.pow(1.11, extra);
    this.maxHp = this.hp = Math.round(hp);
    this.reward = Math.round(def.reward * (1 + 0.03 * n));
    this.armor = def.armor ? def.armor + Math.floor(n / 6) + Math.floor(extra / 4) : 0;
    this.speed = def.speed * (1 + Math.min(0.25, n * 0.008) + Math.min(0.4, extra * 0.012)) * (MAP.def.speedMul || 1);
    this.r = def.r;
    this.d = 0;
    this.lateral = type === 'boss' ? 0 : rand(-6, 6);
    this.slowT = 0; this.slowF = 0;
    this.stunT = 0;
    this.vuln = 0; this.vulnT = 0;
    this.poison = null; this.burn = null;
    this.dotAcc = 0; this.dotShow = 0.5;
    this.flash = 0;
    this.anim = Math.random() * TAU;
    const p = posAt(this.path, 0);
    this.x = p.x - p.dy * this.lateral; this.y = p.y + p.dx * this.lateral;
    this.dir = Math.atan2(p.dy, p.dx);
  }
  get remaining() { return this.path.len - this.d; }
  get armorNow() { return this.poison && this.poison.corrode ? 0 : this.armor; }
  update(dt) {
    this.flash = Math.max(0, this.flash - dt);
    if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.slowF = 0; }
    if (this.vulnT > 0) this.vulnT -= dt;
    if (this.poison) {
      const p = this.poison;
      p.t -= dt;
      if (p.t <= 0) this.poison = null;
      damage(this, p.dps * dt, p.src, 'dot');
      if (this.dead) return;
    }
    if (this.burn) {
      const b = this.burn;
      b.t -= dt;
      if (b.t <= 0) this.burn = null;
      damage(this, b.dps * dt, b.src, 'dot');
      if (this.dead) return;
      if (Math.random() < dt * 8) spawnParticle({ x: this.x + rand(-6, 6), y: this.y - 4, vx: rand(-10, 10), vy: rand(-50, -20), life: 0.4, size: 3, color: '#ff9a3c' });
    }
    this.dotShow -= dt;
    if (this.dotShow <= 0) {
      if (this.dotAcc >= 1) floatDmg(this, this.dotAcc, this.poison ? '#b5f07a' : '#ffb067');
      this.dotAcc = 0; this.dotShow = 0.5;
    }
    if (this.stunT > 0) {
      this.stunT -= dt;
      if (this.stunT <= 0) this.frozen = false;
      return;
    }
    const sp = this.speed * (1 - this.slowF);
    this.d += sp * dt;
    this.anim += dt * sp * 0.15;
    if (this.d >= this.path.len) { leak(this); return; }
    const p = posAt(this.path, this.d);
    const tx = p.x - p.dy * this.lateral, ty = p.y + p.dx * this.lateral;
    const k = Math.min(1, dt * 10); // smooth the lateral offset around corners
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    this.dir = lerpAngle(this.dir, Math.atan2(p.dy, p.dx), k);
  }
}

// ============================================================
//  Waves
// ============================================================
function makeWave(n) {
  const list = [];
  // Endless waves get bigger and denser every wave past the map's last one
  const extra = Math.max(0, n - MAP.def.waves);
  const m = MAP.def.countMul * (1 + 0.2 * extra);
  const squeeze = 1 / (1 + 0.06 * extra);
  const add = (type, count, gap, start = 0) => {
    for (let i = 0; i < count; i++) list.push({ type, t: (start + i * gap) * squeeze });
  };
  if (n % 10 === 0) {
    add('grunt', Math.round((6 + n) * m), 0.55);
    add('boss', n / 10, 4, 3);
    if (n >= 20) add('tank', Math.round(n / 5 * m), 1.8, 5);
  } else {
    add('grunt', Math.round((6 + Math.floor(n * 1.5)) * m), Math.max(0.35, 0.9 - n * 0.02));
    if (n >= 3) add('runner', Math.round((3 + n) * m), 0.45, 4);
    if (n >= 5) add('tank', Math.round(Math.floor((n - 3) / 2) * m), 2.2, 6);
  }
  if (extra > 0) {
    add('runner', Math.round(extra * 2 * MAP.def.countMul), 0.12, 1); // a rushing swarm
    if (n % 5 === 0 && n % 10 !== 0) add('boss', 1 + Math.floor(extra / 15), 3, 2);
  }
  // Spread each enemy type evenly across the map's roads
  const counters = {};
  for (const s of list) {
    counters[s.type] = (counters[s.type] || 0) + 1;
    s.path = (counters[s.type] - 1) % PATHS.length;
  }
  return list.sort((a, b) => a.t - b.t);
}

function waveSummary(n) {
  const counts = {};
  for (const s of makeWave(n)) counts[s.type] = (counts[s.type] || 0) + 1;
  return Object.entries(counts).map(([t, c]) => `${c} ${ENEMY_TYPES[t].name}${c > 1 ? 's' : ''}`).join(', ');
}

// ============================================================
//  Game state
// ============================================================
let state;

function newGame() {
  const d = MAP.def;
  state = {
    gold: d.gold, lives: d.lives, startLives: d.lives,
    wave: 0, clearedWave: 0, maxWaves: d.waves, endless: false,
    time: 0, speed: state ? state.speed : 1, paused: false, running: false, over: false,
    autoWave: state ? state.autoWave : false, autoTimer: 0,
    towers: [], enemies: [], projectiles: [], particles: [], effects: [], texts: [],
    spawnQueue: [], towerAt: new Map(),
    build: null, selected: null,
    shake: 0, banner: null, damageFlash: 0,
    dmgByType: {}, mineGold: 0,
    zones: [], bounty: 0, lastWaveAt: 0,
  };
}

function addGold(n) { state.gold += n; }

function startWave() {
  if (!state || !state.running || state.over || state.paused) return;
  if (state.spawnQueue.length || state.wave >= state.maxWaves) return;
  const early = state.enemies.length > 0;
  state.wave++;
  for (const s of makeWave(state.wave)) {
    state.spawnQueue.push({ type: s.type, t: state.time + 0.5 + s.t, wave: state.wave, path: s.path });
  }
  if (early && !state.endless) {
    const bonus = 5 + state.wave * 2;
    addGold(bonus);
    floatText(W / 2, 70 * FS, `Early call +${bonus}`, '#ffd54f', 16);
  }
  payMines();
  state.lastWaveAt = state.time;
  const boss = state.wave % 10 === 0 || (state.endless && state.wave % 5 === 0);
  state.banner = { text: `${state.endless ? 'Endless wave' : 'Wave'} ${state.wave}${boss ? ' — BOSS' : ''}`, life: 2, max: 2 };
  state.autoTimer = 0;
  Sound.play('wave');
}

function payMines() {
  let paid = false;
  for (const t of state.towers) {
    if (t.type !== 'mine') continue;
    let g = t.income;
    if (t.interest) g += Math.min(t.interestCap, Math.floor(state.gold * t.interest));
    addGold(g);
    t.goldEarned += g;
    state.mineGold += g;
    floatText(t.x, t.y - 26, `+${g}`, '#ffd54f', 14);
    burst(t.x, t.y - 10, '#ffd54f', 8, 80, 0.5, 2.5);
    paid = true;
  }
  if (paid) Sound.play('coin');
}

function checkWaveClear(dt) {
  if (state.wave > state.clearedWave && !state.spawnQueue.length && !state.enemies.length) {
    state.clearedWave = state.wave;
    const bonus = 20 + state.wave * 3;
    addGold(bonus);
    state.banner = { text: `Wave ${state.wave} cleared!  +${bonus} gold`, life: 2, max: 2 };
    if (state.wave >= state.maxWaves) { victory(); return; }
    if (state.autoWave) state.autoTimer = 2.5;
  }
  // Endless: the next wave rolls in shortly after the last one finishes spawning, cleared or not
  if (state.endless && !state.spawnQueue.length && state.time - state.lastWaveAt > 4) startWave();
  if (state.autoTimer > 0) {
    state.autoTimer -= dt;
    if (state.autoTimer <= 0) startWave();
  }
}

function leak(e) {
  if (e.leaked || e.dead) return;
  e.leaked = true;
  state.lives = Math.max(0, state.lives - e.def.lives);
  state.shake = Math.max(state.shake, 6);
  state.damageFlash = 0.5;
  floatText(e.x - 20, e.y - 20, `-${e.def.lives} ♥`, '#ef5350', 16);
  Sound.play('leak');
  if (state.lives <= 0) gameOver();
}

// kind: 'hit' (flat armor), 'pierce' (ignores armor),
//       'dot' (armor reduces it by a percentage), 'truedot' (continuous, ignores armor)
function damage(e, amount, src, kind = 'hit', color) {
  if (e.dead || e.leaked || amount <= 0) return 0;
  const armor = e.armorNow;
  let eff = kind === 'pierce' || kind === 'truedot' ? amount
    : kind === 'dot' ? amount * Math.max(0.4, 1 - armor * 0.05)
    : Math.max(amount - armor, amount * 0.25);
  if (e.vulnT > 0) eff *= 1 + e.vuln;
  const dealt = Math.min(eff, e.hp);
  e.hp -= eff;
  if (src) {
    src.dmgDealt += dealt;
    state.dmgByType[src.type] = (state.dmgByType[src.type] || 0) + dealt;
  }
  if (kind === 'dot' || kind === 'truedot') e.dotAcc += eff;
  else { e.flash = 0.07; floatDmg(e, eff, color); }
  if (e.hp <= 0) killEnemy(e, src);
  return eff;
}

function killEnemy(e, src) {
  if (e.dead) return;
  e.dead = true;
  const reward = Math.round(e.reward * (1 + state.bounty));
  addGold(reward);
  if (src) src.kills++;
  const big = e.type === 'boss';
  burst(e.x, e.y, e.def.color, big ? 45 : 12, big ? 220 : 140, 0.6, big ? 5 : 3.5);
  burst(e.x, e.y, '#ffffff', big ? 15 : 4, 90, 0.3, 2);
  floatText(e.x, e.y - e.r - 14, `+${reward}`, '#ffd54f');
  if (e.poison && e.poison.spread) {
    const p = e.poison, r = p.spread;
    for (const o of state.enemies) {
      if (o !== e && !o.dead && !o.leaked && dist2(o, e) < r * r) applyPoison(o, p.dps, 3, p.src, p.spread, p.corrode);
    }
    state.effects.push({ kind: 'ring', x: e.x, y: e.y, r0: 6, r1: r, color: '170,90,220', life: 0.4, max: 0.4 });
  }
  if (big) {
    state.shake = Math.max(state.shake, 12);
    state.effects.push({ kind: 'ring', x: e.x, y: e.y, r0: 10, r1: 90, color: '200,140,255', life: 0.5, max: 0.5 });
    Sound.play('boom');
  }
  Sound.play('kill');
}

function applySlow(e, f, dur) {
  if (e.type === 'boss') { f *= 0.5; dur *= 0.6; }
  e.slowF = Math.max(e.slowF, f);
  e.slowT = Math.max(e.slowT, dur);
}
function applyStun(e, dur, freeze = false) {
  e.stunT = Math.max(e.stunT, e.type === 'boss' ? dur * 0.4 : dur);
  if (freeze) e.frozen = true;
}

// Lingering ground effects (poison clouds, napalm) that keep applying their status
function spawnZone(x, y, r, kind, dps, src, dur) {
  if (state.zones.length > 80) return;
  state.zones.push({ x, y, r, kind, dps, src, t: dur, max: dur });
}
function updateZones(dt) {
  for (const z of state.zones) {
    z.t -= dt;
    const r2 = z.r * z.r;
    for (const e of state.enemies) {
      if (e.dead || e.leaked || dist2(e, z) > r2) continue;
      if (z.kind === 'poison') applyPoison(e, z.dps, 0.6, z.src, 0, false);
      else applyBurn(e, z.dps, 0.6, z.src);
    }
    if (Math.random() < dt * 6) {
      const a = rand(0, TAU), d = rand(0, z.r);
      spawnParticle({ x: z.x + Math.cos(a) * d, y: z.y + Math.sin(a) * d, vx: 0, vy: rand(-30, -10), life: 0.6, size: rand(2, 4),
        color: z.kind === 'poison' ? 'rgba(160,230,90,0.7)' : 'rgba(255,150,40,0.8)' });
    }
  }
  state.zones = state.zones.filter(z => z.t > 0);
}
function applyPoison(e, dps, dur, src, spread, corrode) {
  if (!e.poison || e.poison.dps <= dps) e.poison = { dps, t: dur, src, spread, corrode };
  else e.poison.t = Math.max(e.poison.t, dur);
}
function applyBurn(e, dps, dur, src) {
  if (!e.burn || e.burn.dps <= dps) e.burn = { dps, t: dur, src };
  else e.burn.t = Math.max(e.burn.t, dur);
}

// ============================================================
//  Tower behavior
// ============================================================
function targetScore(t, e, d2) {
  switch (t.mode) {
    case 0: return -e.remaining; // first (closest to a castle)
    case 1: return e.remaining;  // last
    case 2: return e.hp;         // strongest
    default: return -d2;         // closest
  }
}

function findTarget(t) {
  let best = null, bestScore = -Infinity;
  const r2 = t.range * t.range;
  for (const e of state.enemies) {
    if (e.dead || e.leaked) continue;
    const d2 = dist2(e, t);
    if (d2 > r2) continue;
    const s = targetScore(t, e, d2);
    if (s > bestScore) { bestScore = s; best = e; }
  }
  return best;
}

function findTargets(t, n) {
  const r2 = t.range * t.range, list = [];
  for (const e of state.enemies) {
    if (e.dead || e.leaked) continue;
    const d2 = dist2(e, t);
    if (d2 <= r2) list.push({ e, s: targetScore(t, e, d2) });
  }
  list.sort((a, b) => b.s - a.s);
  return list.slice(0, n).map(o => o.e);
}

const AIMING = new Set(['arrow', 'cannon', 'sniper', 'rocket', 'flame', 'laser']);

function updateTower(t, dt) {
  t.cd = Math.max(0, t.cd - dt);
  t.recoil = Math.max(0, t.recoil - dt * 5);
  if (t.type === 'beacon' && t.curse) {
    // Curse Totem: everything in range takes extra damage
    const r2 = t.range * t.range;
    for (const e of state.enemies) {
      if (e.dead || dist2(e, t) > r2) continue;
      e.vuln = Math.max(e.vulnT > 0 ? e.vuln : 0, t.curse);
      e.vulnT = Math.max(e.vulnT, 0.25);
    }
  }
  if (!t.attacks) return;
  if (t.type === 'flame') return updateFlame(t, dt);
  if (t.type === 'laser') return updateLaser(t, dt);
  if (t.type === 'frost' && t.aura) {
    const r2 = t.range * t.range;
    for (const e of state.enemies) if (!e.dead && dist2(e, t) <= r2) applySlow(e, t.slow, 0.3);
  }
  const target = findTarget(t);
  if (!target) return;
  if (AIMING.has(t.type)) t.angle = lerpAngle(t.angle, Math.atan2(target.y - t.y, target.x - t.x), Math.min(1, dt * 15));
  if (t.cd <= 0) {
    fire(t, target);
    t.cd = 1 / t.rate;
  }
}

function fire(t, target) {
  t.recoil = 1;
  const mx = t.x + Math.cos(t.angle) * 18, my = t.y - 4 + Math.sin(t.angle) * 18;
  const base = { target, tx: target.x, ty: target.y, dmg: t.dmg, src: t, travel: 0 };
  switch (t.type) {
    case 'arrow': {
      const targets = t.multishot ? findTargets(t, t.multishot) : [target];
      for (const e of targets) {
        const crit = t.crit && Math.random() < t.crit;
        state.projectiles.push({ ...base, target: e, tx: e.x, ty: e.y, kind: 'arrow', x: mx, y: my, speed: t.def.projSpeed,
          dmg: crit ? t.dmg * (t.critMul || 3) : t.dmg, crit, ignite: t.ignite || 0 });
      }
      Sound.play('arrow');
      break;
    }
    case 'cannon':
      state.projectiles.push({ ...base, kind: 'shell', x: mx, y: my, speed: t.def.projSpeed, splash: t.splash,
        bomblets: t.bomblets || 0, stun: t.stun || 0, stunDur: t.stunDur || 0 });
      for (let i = 0; i < 5; i++) {
        spawnParticle({ x: mx, y: my, vx: Math.cos(t.angle) * rand(20, 60) + rand(-15, 15), vy: Math.sin(t.angle) * rand(20, 60) + rand(-15, 15),
          life: rand(0.3, 0.6), size: rand(3, 5), color: 'rgba(200,200,200,0.6)', grow: true });
      }
      Sound.play('cannon');
      break;
    case 'frost':
      state.projectiles.push({ ...base, kind: 'frost', x: t.x, y: t.y - 16, speed: t.def.projSpeed,
        splash: t.splash, slow: t.slow, slowDur: t.def.slowDur, vuln: t.vuln || 0, freeze: t.freeze || 0, freezeDur: t.freezeDur || 0 });
      Sound.play('frost');
      break;
    case 'venom':
      state.projectiles.push({ ...base, kind: 'venom', x: t.x, y: t.y - 10, speed: t.def.projSpeed,
        splash: t.splash, dot: t.dot, dotDur: t.def.dotDur, spread: t.spread || 0, corrode: !!t.corrode, cloud: t.cloud || 0 });
      Sound.play('venom');
      break;
    case 'tesla':
      chainLightning(t, target);
      break;
    case 'sniper':
      sniperShot(t, target, mx, my);
      break;
    case 'rocket': {
      const targets = findTargets(t, t.missiles);
      for (let i = 0; i < t.missiles; i++) {
        const e = targets[i % targets.length];
        state.projectiles.push({ ...base, target: e, tx: e.x, ty: e.y, kind: 'rocket', x: mx, y: my, angle: t.angle + rand(-0.7, 0.7),
          speed: 90, maxSpeed: t.def.projSpeed * (t.spec === 'c' ? 1.4 : 1), splash: t.splash, life: 4, big: t.spec === 'b' });
      }
      Sound.play('rocket');
      break;
    }
  }
}

function sniperShot(t, target, mx, my) {
  if (t.pierceLine) {
    const a = Math.atan2(target.y - t.y, target.x - t.x);
    const ex = t.x + Math.cos(a) * t.range, ey = t.y + Math.sin(a) * t.range;
    const dx = ex - t.x, dy = ey - t.y, len2 = dx * dx + dy * dy;
    for (const e of state.enemies) {
      if (e.dead || e.leaked) continue;
      const u = Math.max(0, Math.min(1, ((e.x - t.x) * dx + (e.y - t.y) * dy) / len2));
      const px = t.x + dx * u, py = t.y + dy * u;
      if ((e.x - px) ** 2 + (e.y - py) ** 2 <= (e.r + 6) ** 2) {
        damage(e, t.dmg, t, 'pierce');
        burst(e.x, e.y, '#9fe8ff', 5, 110, 0.3, 2);
      }
    }
    state.effects.push({ kind: 'tracer', x1: mx, y1: my, x2: ex, y2: ey, life: 0.3, max: 0.3, color: '120,220,255', width: 4 });
  } else {
    const tx = target.x, ty = target.y;
    damage(target, t.dmg, t, 'pierce');
    if (t.execute && !target.dead && target.type !== 'boss' && target.hp < target.maxHp * t.execute) {
      const left = target.hp;
      t.dmgDealt += left;
      state.dmgByType.sniper = (state.dmgByType.sniper || 0) + left;
      target.hp = 0;
      floatText(target.x, target.y - target.r - 20, 'EXECUTE', '#ff5252', 12);
      killEnemy(target, t);
    }
    if (t.shrapnel) explode(tx, ty, t.shrapnel, t.dmg * 0.5, t, 0.6);
    state.effects.push({ kind: 'tracer', x1: mx, y1: my, x2: tx, y2: ty, life: 0.2, max: 0.2, color: '200,180,255', width: 2 });
    burst(tx, ty, '#e1d5ff', 6, 120, 0.3, 2);
  }
  state.effects.push({ kind: 'flash', x: mx, y: my, life: 0.08, max: 0.08 });
  Sound.play('snipe');
}

function zigzag(a, b) {
  const pts = [{ x: a.x, y: a.y }];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(3, Math.floor(len / 12));
  const nx = -(b.y - a.y) / (len || 1), ny = (b.x - a.x) / (len || 1);
  for (let i = 1; i < n; i++) {
    const t = i / n, o = rand(-7, 7);
    pts.push({ x: a.x + (b.x - a.x) * t + nx * o, y: a.y + (b.y - a.y) * t + ny * o });
  }
  pts.push({ x: b.x, y: b.y });
  return pts;
}

function chainLightning(t, first) {
  const hit = new Set();
  let cur = first, dmg = t.dmg;
  let from = { x: t.x, y: t.y - 26 };
  const color = t.spec === 'b' ? '210,150,255' : t.spec === 'c' ? '140,220,255' : '255,235,120';
  for (let i = 0; i < t.chain && cur; i++) {
    hit.add(cur);
    state.effects.push({ kind: 'bolt', pts: zigzag(from, cur), life: 0.16, max: 0.16, color });
    burst(cur.x, cur.y, '#fff59d', 4, 100, 0.25, 2);
    from = { x: cur.x, y: cur.y };
    if (t.stun && Math.random() < t.stun) applyStun(cur, t.stunDur);
    damage(cur, dmg, t);
    dmg *= t.chainDecay || 0.8;
    let next = null, best = 85 * 85;
    for (const e of state.enemies) {
      if (e.dead || e.leaked || hit.has(e)) continue;
      const d = dist2(e, from);
      if (d < best) { best = d; next = e; }
    }
    cur = next;
  }
  Sound.play('zap');
}

function updateFlame(t, dt) {
  const target = findTarget(t);
  t.firing = !!target;
  if (!target) return;
  t.angle = lerpAngle(t.angle, Math.atan2(target.y - t.y, target.x - t.x), Math.min(1, dt * 10));
  for (const e of state.enemies) {
    if (e.dead || e.leaked) continue;
    if (dist2(e, t) > (t.range + e.r) ** 2) continue;
    if (angleDiff(t.angle, Math.atan2(e.y - t.y, e.x - t.x)) > t.cone) continue;
    damage(e, t.dmg * dt, t, t.pierce ? 'truedot' : 'dot');
    applyBurn(e, t.burn, 2, t);
  }
  if (t.napalm && t.cd <= 0) {
    spawnZone(target.x, target.y, t.napalm, 'fire', t.burn, t, 2.5);
    t.cd = 0.7;
  }
  const nx = t.x + Math.cos(t.angle) * 20, ny = t.y - 4 + Math.sin(t.angle) * 20;
  const cols = t.spec === 'b' ? ['#9fd3ff', '#4f8bff', '#ffffff'] : ['#fff3b0', '#ffc857', '#ff8c42', '#e4572e'];
  for (let i = 0; i < 2; i++) {
    const a = t.angle + rand(-t.cone, t.cone) * 0.8, sp = rand(170, 230);
    spawnParticle({ x: nx, y: ny, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: (t.range / sp) * rand(0.8, 1.1),
      size: rand(3, 6), color: cols[Math.floor(Math.random() * cols.length)], grow: true, noDamp: true });
  }
  Sound.play('flame');
}

function updateLaser(t, dt) {
  const targets = t.beams > 1 ? findTargets(t, t.beams) : [findTarget(t)].filter(Boolean);
  if (targets[0] !== t.lastTarget) { t.rampT = 0; t.lastTarget = targets[0]; }
  t.beamTargets = targets;
  t.splits = [];
  if (!targets.length) { t.power = 0; return; }
  t.angle = lerpAngle(t.angle, Math.atan2(targets[0].y - t.y, targets[0].x - t.x), Math.min(1, dt * 12));
  t.rampT = Math.min(3, t.rampT + dt);
  t.power = t.rampT / 3;
  const mult = 1 + (t.ramp - 1) * t.power;
  for (const e of targets) damage(e, t.dmg * mult * dt, t, 'dot');
  if (t.refract) {
    // Refractor: split beams jump from the main target to the nearest other enemies
    const src = targets[0];
    const near = state.enemies
      .filter(e => e !== src && !e.dead && !e.leaked && dist2(e, src) < 90 * 90)
      .sort((a, b) => dist2(a, src) - dist2(b, src))
      .slice(0, t.refract);
    for (const e of near) {
      damage(e, t.dmg * mult * 0.6 * dt, t, 'dot');
      t.splits.push([src, e]);
    }
  }
  if (Math.random() < dt * 20) burst(targets[0].x, targets[0].y, '#ffffff', 1, 80, 0.2, 2);
  Sound.play('laser');
}

function explode(x, y, radius, dmg, src, scale = 1, onHit = null) {
  for (const e of state.enemies) {
    if (e.dead || e.leaked) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d <= radius + e.r) {
      if (onHit) onHit(e);
      damage(e, dmg * (1 - 0.4 * Math.min(1, d / radius)), src);
    }
  }
  state.effects.push({ kind: 'ring', x, y, r0: 6, r1: radius, color: '255,190,90', life: 0.3, max: 0.3 });
  const fire = ['#fff3b0', '#ffc857', '#ff8c42', '#e4572e'];
  for (let i = 0; i < 18 * scale; i++) {
    const a = rand(0, TAU), s = rand(30, 160) * Math.sqrt(scale);
    spawnParticle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.5), size: rand(2.5, 5), color: fire[i % 4] });
  }
  for (let i = 0; i < 6 * scale; i++) {
    spawnParticle({ x: x + rand(-10, 10), y: y + rand(-10, 10), vx: rand(-20, 20), vy: rand(-40, -10),
      life: rand(0.5, 0.9), size: rand(5, 8), color: 'rgba(90,90,90,0.5)', grow: true });
  }
  state.shake = Math.max(state.shake, 3 * Math.min(2, scale));
  Sound.play('boom');
}

function impact(p) {
  switch (p.kind) {
    case 'arrow':
      if (p.target && !p.target.dead) {
        if (p.ignite) applyBurn(p.target, p.dmg * p.ignite, 3, p.src);
        damage(p.target, p.dmg, p.src, 'hit', p.crit ? '#ffd54f' : undefined);
        if (p.crit) { floatText(p.x, p.y - 22, 'CRIT!', '#ffd54f', 12); Sound.play('crit'); }
      }
      burst(p.x, p.y, p.ignite ? '#ff9a3c' : '#ffe9a8', 3, 80, 0.2, 2);
      break;
    case 'shell': {
      const stun = p.stun ? e => { if (Math.random() < p.stun) applyStun(e, p.stunDur); } : null;
      explode(p.x, p.y, p.splash, p.dmg, p.src, 1, stun);
      if (p.stun) state.effects.push({ kind: 'ring', x: p.x, y: p.y, r0: 4, r1: p.splash * 1.1, color: '140,200,255', life: 0.35, max: 0.35 });
      for (let i = 0; i < p.bomblets; i++) {
        const a = rand(0, TAU), r = rand(25, 65);
        state.projectiles.push({ kind: 'bomblet', x: p.x, y: p.y, tx: p.x + Math.cos(a) * r, ty: p.y + Math.sin(a) * r,
          speed: 150, dmg: p.dmg * 0.4, splash: 30, src: p.src, travel: 0 });
      }
      break;
    }
    case 'bomblet':
      explode(p.x, p.y, p.splash, p.dmg, p.src, 0.4);
      break;
    case 'rocket':
      explode(p.x, p.y, p.splash, p.dmg, p.src, p.big ? 2 : 0.6);
      break;
    case 'frost':
      for (const e of state.enemies) {
        if (e.dead || e.leaked) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= p.splash + e.r) {
          applySlow(e, p.slow, p.slowDur);
          if (p.vuln) { e.vuln = Math.max(e.vulnT > 0 ? e.vuln : 0, p.vuln); e.vulnT = 3; }
          if (p.freeze && Math.random() < p.freeze) applyStun(e, p.freezeDur, true);
          damage(e, p.dmg, p.src);
        }
      }
      state.effects.push({ kind: 'ring', x: p.x, y: p.y, r0: 4, r1: p.splash, color: p.vuln ? '255,140,170' : '150,220,255', life: 0.3, max: 0.3 });
      burst(p.x, p.y, '#d6f3ff', 10, 110, 0.4, 2.5);
      break;
    case 'venom': {
      const col = p.spread ? '#b07ae0' : p.corrode ? '#d4e157' : '#8bd34a';
      for (const e of state.enemies) {
        if (e.dead || e.leaked) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= p.splash + e.r) {
          applyPoison(e, p.dot, p.dotDur, p.src, p.spread, p.corrode);
          damage(e, p.dmg, p.src);
        }
      }
      if (p.cloud) spawnZone(p.x, p.y, p.cloud, 'poison', p.dot, p.src, 3);
      state.effects.push({ kind: 'ring', x: p.x, y: p.y, r0: 4, r1: p.splash, color: p.spread ? '170,90,220' : '140,210,80', life: 0.3, max: 0.3 });
      burst(p.x, p.y, col, 10, 90, 0.45, 3);
      break;
    }
  }
}

function updateProjectiles(dt) {
  // Note: impacts can push new projectiles (bomblets); the loop picks them up this frame.
  for (const p of state.projectiles) {
    if (p.done) continue;
    if (p.target && !p.target.dead && !p.target.leaked) { p.tx = p.target.x; p.ty = p.target.y; }
    const dx = p.tx - p.x, dy = p.ty - p.y;
    const dist = Math.hypot(dx, dy);
    if (p.kind === 'rocket') {
      p.angle = lerpAngle(p.angle, Math.atan2(dy, dx), Math.min(1, dt * 7));
      p.speed = Math.min(p.maxSpeed, p.speed + 500 * dt);
      p.life -= dt;
      const step = p.speed * dt;
      if (dist <= Math.max(step, 8) || p.life <= 0) { impact(p); p.done = true; continue; }
      p.x += Math.cos(p.angle) * step; p.y += Math.sin(p.angle) * step;
      spawnParticle({ x: p.x - Math.cos(p.angle) * 6, y: p.y - Math.sin(p.angle) * 6, vx: rand(-10, 10), vy: rand(-10, 10),
        life: 0.4, size: p.big ? 5 : 3, color: 'rgba(200,200,200,0.5)', grow: true });
      continue;
    }
    const step = p.speed * dt;
    p.angle = Math.atan2(dy, dx);
    p.progress = p.travel / (p.travel + dist || 1);
    if (dist <= step) {
      p.x = p.tx; p.y = p.ty;
      impact(p);
      p.done = true;
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      p.travel += step;
    }
    if (p.kind === 'frost' && Math.random() < 0.5) {
      spawnParticle({ x: p.x, y: p.y, vx: rand(-15, 15), vy: rand(-15, 15), life: 0.3, size: 2, color: '#bfefff' });
    }
  }
  state.projectiles = state.projectiles.filter(p => !p.done);
}

// ============================================================
//  Particles & effects
// ============================================================
function spawnParticle(o) {
  if (state.particles.length > 1500) return;
  const p = Object.assign({ vx: 0, vy: 0, life: 0.5, size: 3, color: '#fff', grav: 0, grow: false }, o);
  p.max = p.life;
  state.particles.push(p);
}

function burst(x, y, color, n, speed = 120, life = 0.5, size = 3) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.3, 1) * speed;
    spawnParticle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.5, 1) * life, size: rand(0.6, 1.2) * size, color });
  }
}

function floatText(x, y, text, color, size = 13) {
  if (state.texts.length > 260) return;
  state.texts.push({ x, y, text, color, size: size * FS, life: 0.9, max: 0.9 });
}

function floatDmg(e, amount, color = '#ffffff') {
  if (state.texts.length > 220 || amount < 0.5) return;
  state.texts.push({ x: e.x + rand(-8, 8), y: e.y - e.r - 6, text: fmtNum(amount), color, size: 11 * FS, life: 0.6, max: 0.6 });
}

function updateFx(dt) {
  const damp = Math.max(0, 1 - 3 * dt);
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (!p.noDamp) { p.vx *= damp; p.vy = p.vy * damp + p.grav * dt; }
    p.life -= dt;
  }
  state.particles = state.particles.filter(p => p.life > 0);
  for (const f of state.effects) f.life -= dt;
  state.effects = state.effects.filter(f => f.life > 0);
  for (const t of state.texts) { t.y -= 28 * dt; t.life -= dt; }
  state.texts = state.texts.filter(t => t.life > 0);
  if (state.banner) { state.banner.life -= dt; if (state.banner.life <= 0) state.banner = null; }
  state.shake = Math.max(0, state.shake - dt * 25);
  state.damageFlash = Math.max(0, state.damageFlash - dt);
}

// ============================================================
//  Update loop
// ============================================================
function update(dt) {
  state.time += dt;
  while (state.spawnQueue.length && state.spawnQueue[0].t <= state.time) {
    const s = state.spawnQueue.shift();
    state.enemies.push(new Enemy(s.type, s.wave, s.path));
  }
  for (const e of state.enemies) e.update(dt);
  if (state.over) return;
  for (const t of state.towers) updateTower(t, dt);
  updateProjectiles(dt);
  updateZones(dt);
  updateFx(dt);
  state.enemies = state.enemies.filter(e => !e.dead && !e.leaked);
  checkWaveClear(dt);
}

// ============================================================
//  Tower drawing (each level and specialization looks different)
// ============================================================
const BASE_STYLES = [
  { side: '#5a3f26', top: '#8a6239', trim: 'rgba(0,0,0,0.4)' },   // Lv1 wood
  { side: '#55585f', top: '#868a93', trim: 'rgba(0,0,0,0.35)' },  // Lv2 stone
  { side: '#4f535b', top: '#8e929c', trim: '#c98f4a' },           // Lv3 stone + bronze
  { side: '#2c303b', top: '#4a5163', trim: '#ffd54f' },           // Lv4 steel + gold
  { side: '#2c303b', top: '#4a5163', trim: '#ffd54f' },           // specialization
];

const TURRETS = {
  arrow(g, t, lvl, spec, rec) {
    g.fillStyle = '#7a4f2a'; circle(g, 0, 0, 10); g.fill();
    g.fillStyle = spec === 'b' ? '#2e6b3a' : '#4e9a4e'; circle(g, 0, 0, 7); g.fill();
    g.rotate(t.angle);
    const offs = spec === 'a' ? [-0.45, 0, 0.45] : [0];
    const limb = spec === 'c' ? '#b03a2e' : lvl >= 3 ? '#a8b0ba' : lvl >= 1 ? '#5a3418' : '#3b2412';
    const R = lvl >= 2 ? 11 : 10, L = spec === 'b' ? 24 : 19;
    for (const o of offs) {
      g.save(); g.rotate(o);
      g.fillStyle = '#5a3a1e'; g.fillRect(-5 - rec, -2, L, 4);
      g.strokeStyle = limb; g.lineWidth = lvl >= 2 ? 3 : 2.5;
      g.beginPath(); g.arc(4 - rec, 0, R, -1.2, 1.2); g.stroke();
      g.strokeStyle = '#eee'; g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(4 - rec + R * Math.cos(-1.2), R * Math.sin(-1.2));
      g.lineTo(-2 - rec * 1.5, 0);
      g.lineTo(4 - rec + R * Math.cos(1.2), R * Math.sin(1.2));
      g.stroke();
      g.fillStyle = '#ddd';
      for (const b of (lvl >= 3 && !spec ? [-2.5, 2.5] : [0])) g.fillRect(-1 - rec, b - 0.6, 18, 1.2);
      if (spec === 'c') {
        g.fillStyle = 'rgba(255,140,40,0.5)'; circle(g, 18 - rec, 0, 4.5); g.fill();
        g.fillStyle = '#ffd54f'; circle(g, 18 - rec, 0, 2); g.fill();
      }
      g.restore();
    }
    if (spec === 'b') { g.fillStyle = '#222'; g.fillRect(2 - rec, -6.5, 10, 3); g.fillStyle = '#e53935'; g.fillRect(-9 - rec, -1.5, 4, 3); }
  },

  cannon(g, t, lvl, spec, rec) {
    g.fillStyle = '#3a3d44'; circle(g, 0, 0, 11); g.fill();
    g.rotate(t.angle);
    if (spec === 'a') {
      g.fillStyle = '#25272c'; roundRect(g, -4 - rec, -8, 19, 16, 4); g.fill();
      g.fillStyle = '#0d0d0f'; ellipse(g, 15 - rec, 0, 3, 7); g.fill();
      g.strokeStyle = '#ffd54f'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(4 - rec, -8); g.lineTo(4 - rec, 8); g.moveTo(10 - rec, -8); g.lineTo(10 - rec, 8); g.stroke();
    } else if (spec === 'b') {
      g.fillStyle = '#25272c';
      for (const oy of [-6, -2, 2, 6]) g.fillRect(-2 - rec, oy - 1.7, 20, 3.4);
      g.fillStyle = '#ff7043';
      for (const oy of [-6, -2, 2, 6]) g.fillRect(16 - rec, oy - 1.7, 2.5, 3.4);
    } else {
      const len = 20 + lvl * 2, w = lvl >= 3 ? 7 : 10;
      for (const oy of (lvl >= 3 ? [-4, 4] : [0])) {
        g.fillStyle = '#25272c'; roundRect(g, -2 - rec, oy - w / 2, len, w, 3); g.fill();
        g.fillStyle = '#d9822b'; g.fillRect(len - 6 - rec, oy - w / 2 - 0.5, 4, w + 1);
        if (lvl >= 2) { g.fillStyle = '#c98f4a'; g.fillRect(6 - rec, oy - w / 2, 2, w); }
        if (spec === 'c') {
          g.fillStyle = '#64b5f6';
          for (const bx of [4, 9, 14]) g.fillRect(bx - rec, oy - w / 2 - 1, 2, w + 2);
        }
      }
      if (spec === 'c') { g.fillStyle = 'rgba(140,200,255,0.6)'; circle(g, len + 1 - rec, 0, 3 + Math.random() * 2); g.fill(); }
    }
    g.fillStyle = '#4a4e57'; circle(g, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.15)'; circle(g, -2, -2, 3); g.fill();
  },

  frost(g, t, lvl, spec, rec, rt) {
    const bob = Math.sin(rt * 3 + t.x) * 2, r = t.recoil || 0;
    const glow = spec === 'b' ? '255,120,150' : spec === 'c' ? '200,230,255' : '120,210,255';
    g.fillStyle = '#2f5d78'; circle(g, 0, 3, 10); g.fill();
    g.fillStyle = `rgba(${glow},0.22)`; circle(g, 0, -9 + bob, 13 + r * 4 + lvl); g.fill();
    if (lvl >= 3) { g.strokeStyle = `rgba(${glow},0.7)`; g.lineWidth = 1.5; ellipse(g, 0, -9 + bob, 14, 4); g.stroke(); }
    const crystal = (cx, top, w, bot, fill) => {
      g.fillStyle = fill;
      poly(g, [[cx, top], [cx + w, (top + bot) / 2 + 2], [cx, bot], [cx - w, (top + bot) / 2 + 2]]);
      g.fill(); g.stroke();
    };
    g.strokeStyle = spec === 'b' ? '#e05570' : '#5bc0eb'; g.lineWidth = 1.2;
    if (lvl >= 2) { crystal(-8, -13 + bob, 3.5, bob, '#a8e4fa'); crystal(8, -13 + bob, 3.5, bob, '#a8e4fa'); }
    const h = 22 + lvl;
    crystal(0, -h + bob, 7, 2 + bob, spec === 'b' ? '#ffd0da' : '#c9f1ff');
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -h + bob); g.lineTo(0, 2 + bob); g.stroke();
    if (spec === 'a') {
      for (let i = 0; i < 6; i++) {
        const a = rt * 2 + i * TAU / 6;
        g.fillStyle = '#ffffff'; circle(g, Math.cos(a) * 16, -8 + Math.sin(a) * 6, 1.8); g.fill();
      }
    }
    if (spec === 'b') { g.fillStyle = '#e05570'; circle(g, 0, -8 + bob, 2.5); g.fill(); }
    if (spec === 'c') {
      // the crystal is encased in an ice block
      g.fillStyle = 'rgba(220,240,255,0.35)'; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.2;
      roundRect(g, -10, -h - 2 + bob, 20, h + 6, 3); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.6)';
      g.beginPath(); g.moveTo(-7, -h + 3 + bob); g.lineTo(-3, -h + 1 + bob); g.stroke();
    }
  },

  tesla(g, t, lvl, spec, rec, rt) {
    const r = t.recoil || 0;
    g.fillStyle = '#5e4128'; circle(g, 0, 3, 10); g.fill();
    const coils = 3 + (lvl >= 2 ? 1 : 0) + (lvl >= 3 ? 1 : 0);
    g.strokeStyle = lvl >= 3 ? '#e0a050' : '#c87533'; g.lineWidth = 2.6;
    for (let i = 0; i < coils; i++) { ellipse(g, 0, 3 - i * 4, 7.5 - i * 0.7, 2.3); g.stroke(); }
    const top = 3 - coils * 4 - 4;
    g.fillStyle = '#8a8d96'; g.fillRect(-1.5, top + 2, 3, 6);
    if (lvl >= 3) {
      g.strokeStyle = '#b0b4bd'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-10, 2); g.lineTo(-10, top + 8); g.moveTo(10, 2); g.lineTo(10, top + 8); g.stroke();
      g.fillStyle = '#fff59d'; circle(g, -10, top + 7, 1.6); g.fill(); circle(g, 10, top + 7, 1.6); g.fill();
    }
    const pulse = 0.5 + 0.5 * Math.sin(rt * 6 + t.x);
    const col = spec === 'b' ? '200,120,255' : spec === 'c' ? '140,220,255' : '255,235,120';
    g.fillStyle = `rgba(${col},${0.2 + 0.25 * pulse + r * 0.4})`;
    circle(g, 0, top, 9 + pulse * 2 + r * 4 + lvl * 0.5); g.fill();
    g.fillStyle = spec === 'b' ? '#efd9ff' : spec === 'c' ? '#e1f5fe' : '#fff7c2'; circle(g, 0, top, 5 + lvl * 0.4); g.fill();
    if (spec === 'c') {
      g.strokeStyle = 'rgba(140,220,255,0.9)'; g.lineWidth = 1.5;
      g.save(); g.translate(0, top); g.rotate(rt * 2); ellipse(g, 0, 0, 13, 4); g.stroke(); g.rotate(Math.PI / 2); ellipse(g, 0, 0, 13, 4); g.stroke(); g.restore();
    }
    if (spec === 'a') {
      for (let i = 0; i < 3; i++) {
        const a = rt * 4 + i * TAU / 3;
        g.fillStyle = '#fff59d'; circle(g, Math.cos(a) * 12, top + Math.sin(a) * 12, 1.8); g.fill();
      }
    }
  },

  sniper(g, t, lvl, spec, rec) {
    g.fillStyle = '#3d3550'; circle(g, 0, 0, 10); g.fill();
    g.rotate(t.angle);
    const L = 30 + lvl * 3;
    if (lvl >= 3) {
      g.strokeStyle = '#1e1a28'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(14 - rec, 0); g.lineTo(19 - rec, -9); g.moveTo(14 - rec, 0); g.lineTo(19 - rec, 9); g.stroke();
    }
    if (spec === 'b') {
      g.fillStyle = '#1e1a28'; g.fillRect(-4 - rec, -5, L, 3); g.fillRect(-4 - rec, 2, L, 3);
      g.fillStyle = `rgba(100,210,255,${0.5 + 0.5 * (t.recoil || 0)})`; g.fillRect(-rec, -2, L - 4, 4);
    } else {
      g.fillStyle = '#1e1a28'; g.fillRect(-4 - rec, -2.5, L, 5);
      if (lvl >= 2) g.fillRect(L - 9 - rec, -4, 5, 8);
    }
    if (spec === 'c') { g.fillStyle = '#e0a050'; g.fillRect(L - 10 - rec, -5, 7, 10); g.fillStyle = '#1e1a28'; g.fillRect(L - 8 - rec, -3, 3, 6); }
    g.fillStyle = spec === 'a' ? '#c62828' : spec === 'c' ? '#e0a050' : '#b39ddb'; g.fillRect(2 - rec, -7, 10, 3);
    if (spec === 'a') {
      g.strokeStyle = 'rgba(255,40,40,0.55)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(L - rec, 0); g.lineTo(L + 70, 0); g.stroke();
    }
    g.fillStyle = '#5a4f73'; circle(g, 0, 0, 6); g.fill();
  },

  venom(g, t, lvl, spec, rec, rt) {
    const liquid = spec === 'a' ? '#a35bd6' : spec === 'b' ? '#d4e157' : spec === 'c' ? '#4caf50' : '#7bd34a';
    if (lvl >= 3) {
      g.strokeStyle = '#6b6f78'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-13, 7); g.lineTo(-13, -4); g.lineTo(-9, -7); g.moveTo(13, 7); g.lineTo(13, -4); g.lineTo(9, -7); g.stroke();
    }
    const w = 11 + lvl * 0.6;
    g.fillStyle = '#2b2b30'; ellipse(g, 0, 1, w, 9); g.fill();
    g.fillStyle = '#3c3c44'; ellipse(g, 0, -5, w, 4); g.fill();
    g.fillStyle = liquid; ellipse(g, 0, -5, w - 2, 3); g.fill();
    for (let i = 0; i < 3; i++) {
      const ph = (rt * 1.3 + i * 0.33 + t.x * 0.01) % 1;
      g.fillStyle = hexA(liquid, 1 - ph); circle(g, (i - 1) * 4, -6 - ph * 12, 1.5 + ph * 1.5); g.fill();
    }
    if (lvl >= 2) {
      g.fillStyle = '#e8e8e8'; circle(g, 0, 3, 3.4); g.fill();
      g.fillStyle = '#222'; circle(g, -1.2, 2.6, 0.9); g.fill(); circle(g, 1.2, 2.6, 0.9); g.fill();
    }
    if (spec === 'a') {
      for (let i = 0; i < 3; i++) {
        const a = rt * 5 + i * 2.1;
        g.fillStyle = '#1a1a1a'; circle(g, Math.cos(a) * 12, -12 + Math.sin(a * 1.3) * 4, 1.2); g.fill();
      }
    }
    if (spec === 'b') { g.fillStyle = 'rgba(212,225,87,0.25)'; circle(g, 0, -6, 13); g.fill(); }
    if (spec === 'c') {
      for (let i = 0; i < 4; i++) {
        const a = rt * 0.8 + i * TAU / 4;
        g.fillStyle = 'rgba(120,200,90,0.35)'; circle(g, Math.cos(a) * 11, -10 + Math.sin(a) * 4, 5); g.fill();
      }
    }
  },

  flame(g, t, lvl, spec, rec, rt) {
    g.fillStyle = '#4a3a30'; circle(g, 0, 0, 10); g.fill();
    g.rotate(t.angle);
    for (const oy of (lvl >= 2 ? [-5, 5] : [0])) {
      g.fillStyle = spec === 'b' ? '#2a5aa8' : spec === 'c' ? '#222' : '#b23a2a'; roundRect(g, -13, oy - 4, 10, 8, 3); g.fill();
      g.fillStyle = spec === 'c' ? '#ffd54f' : 'rgba(255,255,255,0.25)'; g.fillRect(-12, oy - (spec === 'c' ? 1 : 3), 8, spec === 'c' ? 2 : 1.5);
    }
    const L = 16 + lvl * 2;
    g.fillStyle = lvl >= 3 ? '#8a8f99' : '#555a63'; g.fillRect(-2, -3, L, 6);
    if (spec === 'a') { g.fillStyle = '#c0392b'; poly(g, [[L - 4, -4], [L + 5, -8], [L + 5, 8], [L - 4, 4]]); g.fill(); }
    else { g.fillStyle = '#333'; g.fillRect(L - 3, -4, 4, 8); }
    const flick = 0.6 + 0.4 * Math.sin(rt * 30 + t.x);
    g.fillStyle = spec === 'b' ? `rgba(110,170,255,${flick})` : `rgba(255,160,40,${flick})`;
    circle(g, L + (spec === 'a' ? 6 : 2), 0, t.firing ? 4 : 2); g.fill();
  },

  mine(g, t, lvl, spec, rec, rt) {
    g.fillStyle = '#5b3b22';
    g.fillRect(-12, -12, 3, 16); g.fillRect(9, -12, 3, 16); g.fillRect(-13, -15, 26, 4);
    g.fillStyle = '#15110d';
    g.beginPath(); g.moveTo(-9, 4); g.lineTo(-9, -6); g.quadraticCurveTo(0, -13, 9, -6); g.lineTo(9, 4); g.fill();
    // Wheel on top
    g.save(); g.translate(0, -19); g.rotate(rt * 1.5);
    g.strokeStyle = '#8a6239'; g.lineWidth = 1.5; circle(g, 0, 0, 5); g.stroke();
    g.beginPath();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; g.moveTo(-Math.cos(a) * 5, -Math.sin(a) * 5); g.lineTo(Math.cos(a) * 5, Math.sin(a) * 5); }
    g.stroke();
    g.restore();
    // Treasure pile grows with level
    const pts = [[4, 7], [8, 7], [12, 7], [6, 4], [10, 4], [8, 1], [0, 7], [2, 4], [-4, 7], [14, 4]];
    const n = Math.min(pts.length, 3 + lvl * 2);
    for (let i = 0; i < n; i++) {
      const [px, py] = pts[i];
      if (spec === 'b') {
        g.fillStyle = i % 2 ? '#4fc3f7' : '#b3e5fc';
        poly(g, [[px, py - 2.5], [px + 2.2, py], [px, py + 2.5], [px - 2.2, py]]); g.fill();
      } else {
        g.fillStyle = i % 2 ? '#ffd54f' : '#e0a82e'; circle(g, px, py, 2.2); g.fill();
      }
    }
    if (spec === 'c') {
      g.fillStyle = '#5b3b22'; g.fillRect(-14, -4, 1.5, 13);
      g.fillStyle = '#e8d8b0'; g.fillRect(-19, -6, 11, 9);
      g.fillStyle = '#c62828'; g.font = 'bold 6px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('$$', -13.5, -1.5);
    }
    if (spec === 'a') {
      g.fillStyle = '#6d737d'; roundRect(g, -15, -2, 11, 11, 2); g.fill();
      g.fillStyle = '#ffd54f'; g.font = 'bold 8px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('$', -9.5, 3.5);
    }
  },

  rocket(g, t, lvl, spec, rec) {
    g.fillStyle = '#3d4450'; circle(g, 0, 0, 10); g.fill();
    g.rotate(t.angle);
    if (spec === 'b') {
      g.fillStyle = '#2b2f38'; roundRect(g, -9 - rec, -6.5, 22, 13, 3); g.fill();
      g.fillStyle = '#e0e0e0'; g.fillRect(-5 - rec, -3.5, 17, 7);
      g.fillStyle = '#e53935'; poly(g, [[12 - rec, -3.5], [19 - rec, 0], [12 - rec, 3.5]]); g.fill();
      g.fillStyle = '#ffd54f'; g.fillRect(-1 - rec, -3.5, 2, 7);
    } else {
      const n = spec === 'a' ? 6 : 2 + (lvl >= 2 ? 1 : 0) + (lvl >= 3 ? 1 : 0);
      const sp = Math.min(4.4, 22 / n), hgt = n * sp + 3;
      g.fillStyle = lvl >= 3 ? '#4a5163' : '#2b2f38'; roundRect(g, -8 - rec, -hgt / 2, 20, hgt, 3); g.fill();
      for (let i = 0; i < n; i++) {
        const oy = -hgt / 2 + 1.5 + sp * (i + 0.5);
        g.fillStyle = '#111'; circle(g, 12 - rec, oy, sp * 0.42); g.fill();
        g.fillStyle = '#e53935'; circle(g, 12 - rec, oy, sp * 0.22); g.fill();
      }
      if (spec === 'c') {
        g.strokeStyle = '#cfd8dc'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(-6 - rec, 0, 7, Math.PI * 0.6, Math.PI * 1.4); g.stroke();
        g.fillStyle = '#ef5350'; circle(g, -9 - rec, 0, 1.5); g.fill();
      }
    }
  },

  laser(g, t, lvl, spec, rec, rt) {
    g.strokeStyle = '#5a5f6a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -4); g.lineTo(-9, 8); g.moveTo(0, -4); g.lineTo(9, 8); g.moveTo(0, -4); g.lineTo(0, 9); g.stroke();
    g.fillStyle = '#3a3f4a'; circle(g, 0, -4, 6); g.fill();
    g.translate(0, -4);
    g.rotate(t.angle);
    const col = spec === 'a' ? '#4dd0e1' : spec === 'b' ? '#ff80ab' : spec === 'c' ? '#ce93d8' : '#ff5252';
    const prism = (oy, s) => {
      g.fillStyle = hexA(col, 0.85);
      poly(g, [[11 * s, oy], [-4 * s, oy - 6 * s], [-4 * s, oy + 6 * s]]); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1; g.stroke();
    };
    if (spec === 'a') { prism(-5, 0.8); prism(5, 0.8); } else prism(0, 1 + lvl * 0.06);
    if (spec === 'c') {
      for (const oy of [-8, 8]) { g.fillStyle = hexA(col, 0.9); poly(g, [[2, oy], [-4, oy - 3], [-4, oy + 3]]); g.fill(); }
    }
    if (lvl >= 2) { g.strokeStyle = hexA(col, 0.6); g.lineWidth = 1.5; circle(g, 0, 0, 9 + lvl); g.stroke(); }
    if (spec === 'b') { g.strokeStyle = '#ffd54f'; g.lineWidth = 2.5; ellipse(g, 13, 0, 2.5, 8); g.stroke(); }
    const p = t.power || 0;
    if (t.beamTargets && t.beamTargets.length) { g.fillStyle = `rgba(255,255,255,${0.5 + p * 0.5})`; circle(g, 11, 0, 2 + p * 2); g.fill(); }
  },

  beacon(g, t, lvl, spec, rec, rt) {
    const col = spec === 'a' ? '#e53935' : spec === 'b' ? '#1e88e5' : spec === 'c' ? '#7b1fa2' : '#43a047';
    const top = -24 - lvl * 2;
    if (spec === 'a') {
      g.fillStyle = '#8d5524'; ellipse(g, -9, 5, 6, 4); g.fill();
      g.fillStyle = '#e8d8b0'; ellipse(g, -9, 2.5, 6, 2.2); g.fill();
    }
    g.fillStyle = '#5b3b22'; g.fillRect(-1.5, top, 3, 30 + lvl * 2);
    const wave = Math.sin(rt * 4 + t.x) * 2;
    const bw = 12 + lvl * 1.5, bh = 8 + lvl;
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(1.5, top + 1);
    g.quadraticCurveTo(1.5 + bw / 2, top + 1 + wave, 1.5 + bw, top + 2);
    g.lineTo(1.5 + bw, top + 2 + bh);
    g.quadraticCurveTo(1.5 + bw / 2, top + 2 + bh + wave, 1.5, top + 1 + bh);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)'; circle(g, 1.5 + bw / 2, top + 1.5 + bh / 2, 2); g.fill();
    if (lvl >= 2) { g.fillStyle = col; poly(g, [[-1.5, top + 10], [-9, top + 13], [-1.5, top + 16]]); g.fill(); }
    const p = 0.5 + 0.5 * Math.sin(rt * 3 + t.x);
    g.fillStyle = hexA(spec === 'b' ? '#90caf9' : '#ffd54f', 0.35 + 0.3 * p); circle(g, 0, top - 2, 3.5 + p * 1.5 + lvl * 0.3); g.fill();
    if (spec === 'b') { g.fillStyle = '#cfd8dc'; g.save(); g.translate(0, top + 8); g.rotate(-0.5); g.fillRect(-10, -1.5, 9, 3); g.restore(); }
    if (spec === 'c') {
      g.fillStyle = 'rgba(206,147,216,' + (0.3 + 0.3 * p) + ')'; circle(g, 0, top - 2, 7); g.fill();
      g.fillStyle = '#eee'; circle(g, 0, top - 2, 3.2); g.fill();
      g.fillStyle = '#222'; circle(g, -1.1, top - 2.4, 0.8); g.fill(); circle(g, 1.1, top - 2.4, 0.8); g.fill();
    }
  },
};

function drawTower(g, t, rt) {
  const { x, y } = t;
  const lvl = t.level || 0, spec = t.spec || null;
  const rec = (t.recoil || 0) * 4;
  const tier = spec ? lvl - CHOICE_LEVEL : 0;
  const st = BASE_STYLES[Math.min(lvl, 4)];

  g.fillStyle = 'rgba(0,0,0,0.28)'; ellipse(g, x + 2, y + 8, 17, 8); g.fill();
  if (spec) {
    // Branch aura grows with each tier; tier III gets a rotating halo
    const p = 0.5 + 0.5 * Math.sin(rt * 3 + x * 0.05);
    g.fillStyle = hexA(SPEC_COLOR[spec], 0.1 + 0.07 * tier + 0.12 * p);
    circle(g, x, y + 1, 18 + 2 * tier + 2 * p); g.fill();
    if (tier >= 3) {
      g.strokeStyle = hexA(SPEC_COLOR[spec], 0.8); g.lineWidth = 2;
      g.setLineDash([4, 5]); g.lineDashOffset = -rt * 20;
      circle(g, x, y + 1, 24); g.stroke();
      g.setLineDash([]); g.lineDashOffset = 0;
    }
  }
  g.fillStyle = st.side; roundRect(g, x - 16, y - 11, 32, 25, 6); g.fill();
  g.fillStyle = st.top; roundRect(g, x - 16, y - 15, 32, 24, 6); g.fill();
  g.strokeStyle = st.trim; g.lineWidth = lvl >= 2 ? 2 : 1; g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 1;
  g.beginPath();
  if (lvl === 0) { for (const yy of [-9, -3, 3]) { g.moveTo(x - 14, y + yy); g.lineTo(x + 14, y + yy); } }
  else if (lvl === 1) {
    g.moveTo(x - 14, y - 4); g.lineTo(x + 14, y - 4);
    g.moveTo(x - 4, y - 14); g.lineTo(x - 4, y - 4);
    g.moveTo(x + 6, y - 4); g.lineTo(x + 6, y + 7);
  }
  g.stroke();
  if (lvl >= 2) {
    g.fillStyle = st.trim;
    for (const [cx, cy] of [[-12, -11], [12, -11], [-12, 5], [12, 5]]) { circle(g, x + cx, y + cy, 1.8); g.fill(); }
  }

  g.save();
  g.translate(x, y - 4);
  const k = 1 + 0.06 * Math.min(lvl, 4) + 0.03 * tier;
  g.scale(k, k);
  TURRETS[t.type](g, t, Math.min(lvl, 4), spec, rec, rt);
  g.restore();

  if (spec) {
    // one gem per branch tier
    for (let i = 0; i < tier; i++) {
      const gx = x + (i - (tier - 1) / 2) * 9;
      g.fillStyle = SPEC_COLOR[spec];
      poly(g, [[gx, y + 6], [gx + 4, y + 10], [gx, y + 14], [gx - 4, y + 10]]); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1; g.stroke();
    }
  } else {
    for (let i = 0; i < lvl; i++) {
      g.fillStyle = '#ffd54f'; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1;
      circle(g, x + (i - (lvl - 1) / 2) * 8, y + 10, 2.6); g.fill(); g.stroke();
    }
  }
  if (t.buffDmg > 0) {
    g.fillStyle = '#69f0ae'; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1;
    poly(g, [[x + 14, y - 22], [x + 18, y - 17], [x + 10, y - 17]]); g.fill(); g.stroke();
  }
}

// ============================================================
//  Rendering
// ============================================================
function drawEnemy(e, rt) {
  const g = ctx, r = e.r;
  const bob = e.stunT > 0 ? 0 : Math.abs(Math.sin(e.anim)) * 2;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  ellipse(g, e.x, e.y + r * 0.75, r * 0.95, r * 0.4); g.fill();

  g.save();
  g.translate(e.x, e.y - bob);
  const col = e.flash > 0 ? '#ffffff' : e.def.color;
  g.strokeStyle = e.vulnT > 0 ? '#ff6f9a' : 'rgba(0,0,0,0.4)'; g.lineWidth = 2;
  switch (e.type) {
    case 'grunt':
      g.fillStyle = col; circle(g, 0, 0, r); g.fill(); g.stroke();
      break;
    case 'runner':
      g.save(); g.rotate(e.dir);
      g.fillStyle = col; ellipse(g, 0, 0, r * 1.25, r * 0.85); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-r * 1.6, -3); g.lineTo(-r * 2.3, -3); g.moveTo(-r * 1.6, 3); g.lineTo(-r * 2.1, 3); g.stroke();
      g.restore();
      break;
    case 'tank':
      g.save(); g.rotate(e.dir);
      g.fillStyle = col; roundRect(g, -r, -r, r * 2, r * 2, 5); g.fill(); g.stroke();
      if (e.armorNow > 0) {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(-r + 3, -r + 3, r * 2 - 6, 4);
        g.fillRect(-r + 3, r - 7, r * 2 - 6, 4);
      }
      g.restore();
      break;
    case 'boss': {
      g.fillStyle = e.flash > 0 ? '#ffffff' : '#5e2d79';
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8 + rt * 0.6;
        poly(g, [[Math.cos(a - 0.2) * r, Math.sin(a - 0.2) * r], [Math.cos(a) * (r + 8), Math.sin(a) * (r + 8)], [Math.cos(a + 0.2) * r, Math.sin(a + 0.2) * r]]);
        g.fill();
      }
      g.fillStyle = col; circle(g, 0, 0, r); g.fill(); g.stroke();
      g.fillStyle = '#ffd54f';
      poly(g, [[-10, -r + 4], [-10, -r - 6], [-5, -r - 1], [0, -r - 9], [5, -r - 1], [10, -r - 6], [10, -r + 4]]);
      g.fill();
      break;
    }
  }

  // Eyes look where the enemy is heading
  const ex = Math.cos(e.dir), ey = Math.sin(e.dir);
  const eyeR = Math.max(2.2, r * 0.26), sep = r * 0.38;
  for (const s of [-1, 1]) {
    const px = ex * r * 0.35 - ey * sep * s, py = ey * r * 0.35 + ex * sep * s - r * 0.15;
    g.fillStyle = '#fff'; circle(g, px, py, eyeR); g.fill();
    g.fillStyle = '#111'; circle(g, px + ex * eyeR * 0.4, py + ey * eyeR * 0.4, eyeR * 0.55); g.fill();
  }

  if (e.slowF > 0) { g.fillStyle = 'rgba(140,220,255,0.35)'; circle(g, 0, 0, r + 2); g.fill(); }
  if (e.poison) { g.fillStyle = e.poison.spread ? 'rgba(170,90,220,0.3)' : 'rgba(130,220,70,0.3)'; circle(g, 0, 0, r + 1); g.fill(); }
  if (e.burn) { g.fillStyle = `rgba(255,120,30,${0.2 + 0.15 * Math.sin(rt * 20)})`; circle(g, 0, 0, r + 1); g.fill(); }
  if (e.frozen) {
    g.fillStyle = 'rgba(200,235,255,0.55)'; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.5;
    roundRect(g, -r - 3, -r - 3, r * 2 + 6, r * 2 + 6, 4); g.fill(); g.stroke();
  } else if (e.stunT > 0) {
    for (let i = 0; i < 3; i++) {
      const a = rt * 6 + i * TAU / 3;
      g.fillStyle = '#fff59d'; circle(g, Math.cos(a) * (r * 0.8), -r - 4 + Math.sin(a) * 3, 2); g.fill();
    }
  }
  g.restore();

  if (e.hp < e.maxHp) {
    const w = Math.max(20, r * 2), hx = e.x - w / 2, hy = e.y - r - 11 - bob - (e.type === 'boss' ? 8 : 0);
    g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(hx - 1, hy - 1, w + 2, 5);
    const f = Math.max(0, e.hp / e.maxHp);
    g.fillStyle = f > 0.5 ? '#6ee06e' : f > 0.25 ? '#f0c040' : '#ef5350';
    g.fillRect(hx, hy, w * f, 3);
  }
}

function drawProjectile(p) {
  const g = ctx;
  switch (p.kind) {
    case 'arrow':
      g.save(); g.translate(p.x, p.y); g.rotate(p.angle);
      g.strokeStyle = p.crit ? '#ffd54f' : '#6b4423'; g.lineWidth = p.crit ? 2.5 : 2;
      g.beginPath(); g.moveTo(-9, 0); g.lineTo(4, 0); g.stroke();
      g.fillStyle = '#ddd'; poly(g, [[7, 0], [2, -2.5], [2, 2.5]]); g.fill();
      g.restore();
      break;
    case 'shell': case 'bomblet': {
      const big = p.kind === 'shell';
      const h = Math.sin(Math.PI * Math.min(1, p.progress || 0)) * (big ? 26 : 14);
      g.fillStyle = 'rgba(0,0,0,0.25)'; ellipse(g, p.x, p.y + 4, big ? 5 : 3, big ? 2.5 : 1.5); g.fill();
      g.fillStyle = big ? '#222' : '#5a2a1a'; circle(g, p.x, p.y - h, big ? 5 : 3); g.fill();
      if (big) { g.fillStyle = 'rgba(255,255,255,0.35)'; circle(g, p.x - 1.5, p.y - h - 1.5, 1.6); g.fill(); }
      break;
    }
    case 'frost':
      g.fillStyle = 'rgba(120,210,255,0.35)'; circle(g, p.x, p.y, 8); g.fill();
      g.fillStyle = '#e6f8ff'; circle(g, p.x, p.y, 4); g.fill();
      break;
    case 'venom': {
      const h = Math.sin(Math.PI * Math.min(1, p.progress || 0)) * 18;
      const col = p.spread ? '#b07ae0' : p.corrode ? '#d4e157' : '#8bd34a';
      g.fillStyle = 'rgba(0,0,0,0.2)'; ellipse(g, p.x, p.y + 3, 4, 2); g.fill();
      g.fillStyle = col; circle(g, p.x, p.y - h, 4.5); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)'; circle(g, p.x - 1.5, p.y - h - 1.5, 1.4); g.fill();
      break;
    }
    case 'rocket':
      g.save(); g.translate(p.x, p.y); g.rotate(p.angle);
      if (p.big) g.scale(1.8, 1.8);
      g.fillStyle = `rgba(255,170,60,${0.6 + Math.random() * 0.4})`; circle(g, -6, 0, 2.5 + Math.random()); g.fill();
      g.fillStyle = '#e0e0e0'; g.fillRect(-5, -2, 9, 4);
      g.fillStyle = '#e53935'; poly(g, [[4, -2], [8, 0], [4, 2]]); g.fill();
      g.restore();
      break;
  }
}

function drawEffect(f) {
  const g = ctx, a = f.life / f.max;
  switch (f.kind) {
    case 'bolt': {
      g.lineJoin = 'round';
      for (const [w, c] of [[6, `rgba(${f.color},${a * 0.35})`], [2, `rgba(255,255,255,${a})`]]) {
        g.strokeStyle = c; g.lineWidth = w;
        g.beginPath();
        f.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
      }
      break;
    }
    case 'tracer':
      g.strokeStyle = `rgba(${f.color},${a * 0.35})`; g.lineWidth = f.width * 3;
      g.beginPath(); g.moveTo(f.x1, f.y1); g.lineTo(f.x2, f.y2); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = f.width * 0.75;
      g.stroke();
      break;
    case 'ring': {
      const t = 1 - a;
      g.strokeStyle = `rgba(${f.color},${a})`; g.lineWidth = 3;
      circle(g, f.x, f.y, f.r0 + (f.r1 - f.r0) * t); g.stroke();
      g.fillStyle = `rgba(${f.color},${a * 0.15})`; g.fill();
      break;
    }
    case 'flash':
      g.fillStyle = `rgba(255,250,220,${a})`;
      circle(g, f.x, f.y, 8 * a + 3); g.fill();
      break;
  }
}

function drawLaserBeams() {
  const g = ctx;
  g.lineCap = 'round';
  for (const t of state.towers) {
    if (t.type !== 'laser' || !t.beamTargets || !t.beamTargets.length) continue;
    const col = t.spec === 'a' ? '77,208,225' : t.spec === 'b' ? '255,128,171' : '255,82,82';
    const p = t.power || 0;
    const k = 1 + 0.06 * t.level;
    const ox = t.x + Math.cos(t.angle) * 11 * k, oy = t.y - 4 - 4 * k + Math.sin(t.angle) * 11 * k;
    for (const e of t.beamTargets) {
      if (e.dead || e.leaked) continue;
      const flick = 0.85 + Math.random() * 0.15;
      g.strokeStyle = `rgba(${col},${0.3 * flick})`; g.lineWidth = 5 + p * 7;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(e.x, e.y); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${0.7 + 0.3 * p})`; g.lineWidth = 1.5 + p * 2;
      g.stroke();
      g.fillStyle = `rgba(${col},0.5)`; circle(g, e.x, e.y, 4 + p * 5); g.fill();
    }
    for (const [a, b] of t.splits || []) {
      if (a.dead || b.dead || b.leaked) continue;
      g.strokeStyle = `rgba(${col},0.35)`; g.lineWidth = 3 + p * 3;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1 + p;
      g.stroke();
    }
  }
  g.lineCap = 'butt';
}

function drawPortal(g, p, rt) {
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.angle);
  g.fillStyle = 'rgba(120,40,160,0.35)'; ellipse(g, 0, 0, 16, 28); g.fill();
  g.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    g.strokeStyle = `rgba(${200 - i * 30},${120 - i * 30},255,${0.8 - i * 0.2})`;
    g.beginPath();
    g.ellipse(0, 0, 12 - i * 3, 24 - i * 6, 0, rt * (2 + i), rt * (2 + i) + 4.2);
    g.stroke();
  }
  g.restore();
}

function drawCastle(g, c, rt) {
  const x = c.x - (c.right ? 6 : 0), y = c.y;
  g.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(g, x, y + 18, 30, 8); g.fill();
  for (const sx of [-18, 18]) {
    g.fillStyle = '#7d7f88'; g.fillRect(x + sx - 7, y - 26, 14, 44);
    g.fillStyle = '#9a9ca6';
    for (let i = 0; i < 3; i++) g.fillRect(x + sx - 7 + i * 5, y - 31, 4, 5);
    g.fillStyle = '#b5434b';
    poly(g, [[x + sx - 9, y - 31], [x + sx, y - 44], [x + sx + 9, y - 31]]); g.fill();
  }
  g.fillStyle = '#8f929b'; g.fillRect(x - 13, y - 14, 26, 32);
  g.fillStyle = '#a7aab3';
  for (let i = 0; i < 4; i++) g.fillRect(x - 13 + i * 7, y - 19, 5, 5);
  g.fillStyle = '#3b2a1c';
  g.beginPath(); g.moveTo(x - 7, y + 18); g.lineTo(x - 7, y + 2); g.arc(x, y + 2, 7, Math.PI, 0); g.lineTo(x + 7, y + 18); g.fill();
  const wave = Math.sin(rt * 5) * 2;
  g.strokeStyle = '#444'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x, y - 19); g.lineTo(x, y - 40); g.stroke();
  g.fillStyle = '#ffd54f';
  g.beginPath(); g.moveTo(x, y - 40); g.quadraticCurveTo(x + 7, y - 38 + wave, x + 14, y - 36); g.lineTo(x, y - 31); g.fill();
}

function drawRange(x, y, r, ok, color) {
  const g = ctx, light = MAP.theme.light;
  circle(g, x, y, r);
  g.fillStyle = color ? hexA(color, 0.1) : ok ? (light ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)') : 'rgba(255,60,60,0.12)';
  g.fill();
  g.setLineDash([6, 5]);
  g.strokeStyle = color ? hexA(color, 0.7) : ok ? (light ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.5)') : 'rgba(255,90,90,0.8)';
  g.lineWidth = 1.5 * FS;
  g.stroke();
  g.setLineDash([]);
}

function render(rt) {
  const g = ctx;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.save();
  if (state.shake > 0) g.translate(rand(-1, 1) * state.shake, rand(-1, 1) * state.shake);

  g.drawImage(MAP.bg, 0, 0, W, H);
  if (state.build) g.drawImage(MAP.grid, 0, 0, W, H);
  for (const p of MAP.portals) drawPortal(g, p, rt);
  for (const z of state.zones) {
    const a = Math.min(1, z.t / 0.5) * (0.85 + 0.15 * Math.sin(rt * 6 + z.x));
    g.fillStyle = z.kind === 'poison' ? `rgba(120,200,80,${0.28 * a})` : `rgba(255,110,30,${0.32 * a})`;
    circle(g, z.x, z.y, z.r); g.fill();
    g.strokeStyle = z.kind === 'poison' ? `rgba(170,240,110,${0.5 * a})` : `rgba(255,200,80,${0.55 * a})`;
    g.lineWidth = 1.5; g.stroke();
  }

  const sel = state.selected;
  if (sel && sel.range > 0) drawRange(sel.x, sel.y, sel.range, true, sel.type === 'beacon' ? '#69f0ae' : null);

  const hoverC = Math.floor(mouse.x / TILE), hoverR = Math.floor(mouse.y / TILE);
  const hoverTower = mouse.in && !state.build ? state.towerAt.get(tileKey(hoverC, hoverR)) : null;
  if (hoverTower && hoverTower !== sel) {
    g.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(g, hoverTower.x - 19, hoverTower.y - 19, 38, 38, 8); g.fill();
  }
  canvas.style.cursor = hoverTower ? 'pointer' : 'crosshair';

  for (const t of state.towers) drawTower(g, t, rt);
  const sorted = state.enemies.slice().sort((a, b) => a.y - b.y);
  for (const e of sorted) drawEnemy(e, rt);
  for (const c of MAP.castles) drawCastle(g, c, rt);
  drawLaserBeams();
  for (const p of state.projectiles) drawProjectile(p);
  for (const f of state.effects) drawEffect(f);

  for (const p of state.particles) {
    const a = p.life / p.max;
    g.globalAlpha = a;
    g.fillStyle = p.color;
    const s = p.grow ? p.size * (2 - a) : p.size * (0.4 + 0.6 * a);
    g.fillRect(p.x - s / 2, p.y - s / 2, s, s);
  }
  g.globalAlpha = 1;

  // Placement ghost
  if (state.build && mouse.in && inBounds(hoverC, hoverR)) {
    const def = TOWER_TYPES[state.build];
    const ok = canBuild(hoverC, hoverR) && state.gold >= def.cost;
    const x = hoverC * TILE + TILE / 2, y = hoverR * TILE + TILE / 2;
    if (def.range > 0) drawRange(x, y, def.range, ok, ok && state.build === 'beacon' ? '#69f0ae' : null);
    g.fillStyle = ok ? 'rgba(120,255,140,0.2)' : 'rgba(255,60,60,0.25)';
    g.fillRect(hoverC * TILE, hoverR * TILE, TILE, TILE);
    g.globalAlpha = 0.65;
    drawTower(g, { type: state.build, x, y, angle: -Math.PI / 2, level: 0 }, rt);
    g.globalAlpha = 1;
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const t of state.texts) {
    g.globalAlpha = Math.min(1, t.life / t.max * 2);
    g.font = `bold ${t.size}px system-ui, sans-serif`;
    g.lineWidth = 3 * FS; g.strokeStyle = 'rgba(0,0,0,0.7)';
    g.strokeText(t.text, t.x, t.y);
    g.fillStyle = t.color;
    g.fillText(t.text, t.x, t.y);
  }
  g.globalAlpha = 1;
  g.restore();

  // Screen-space overlays (not shaken)
  if (state.damageFlash > 0) {
    const grad = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
    grad.addColorStop(0, 'rgba(255,0,0,0)');
    grad.addColorStop(1, `rgba(255,0,0,${state.damageFlash * 0.6})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  }

  if (state.banner) {
    const b = state.banner, t = 1 - b.life / b.max;
    const a = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
    const by = (110 - (1 - a) * 10) * FS;
    g.globalAlpha = a;
    g.font = `bold ${34 * FS}px system-ui, sans-serif`;
    g.lineWidth = 6 * FS; g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.strokeText(b.text, W / 2, by);
    g.fillStyle = '#fff';
    g.fillText(b.text, W / 2, by);
    g.globalAlpha = 1;
  }

  if (state.paused && state.running && !state.over && els.overlay.classList.contains('hidden')) {
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(0, 0, W, H);
    g.font = `bold ${44 * FS}px system-ui, sans-serif`;
    g.fillStyle = '#fff';
    g.fillText('Paused', W / 2, H / 2);
  }
}

// ============================================================
//  Player actions
// ============================================================
function canBuild(c, r) {
  return inBounds(c, r) && !BLOCKED.has(tileKey(c, r)) && !state.towerAt.has(tileKey(c, r));
}

function chooseBuild(type) {
  if (!state || !state.running || state.over) return;
  Sound.init();
  if (!isUnlocked(type)) { Sound.play('error'); return; }
  state.build = state.build === type ? null : type;
  state.selected = null;
}

function tryBuild(c, r, keepBuilding) {
  const def = TOWER_TYPES[state.build];
  if (!canBuild(c, r)) { Sound.play('error'); return; }
  if (state.gold < def.cost) {
    floatText(c * TILE + TILE / 2, r * TILE, 'Not enough gold', '#ef5350');
    Sound.play('error');
    return;
  }
  const t = new Tower(state.build, c, r);
  state.gold -= def.cost;
  state.towers.push(t);
  state.towers.sort((a, b) => a.y - b.y);
  state.towerAt.set(tileKey(c, r), t);
  recomputeBuffs();
  burst(t.x, t.y + 8, 'rgba(200,180,140,0.8)', 10, 70, 0.4, 3);
  Sound.play('place');
  if (!keepBuilding) state.build = null;
}

function selectTower(t) {
  state.selected = t;
  if (t) state.build = null;
}

function upgradeSelected(spec) {
  const t = state && state.selected;
  if (!t || state.over) return;
  const cost = t.upgradeCost();
  if (cost === null || state.gold < cost) { Sound.play('error'); return; }
  if (t.level === CHOICE_LEVEL && !SPEC_KEYS.includes(spec)) return; // needs a branch choice
  state.gold -= cost;
  t.spent += cost;
  t.level++;
  if (t.level === CHOICE_LEVEL + 1) t.spec = spec;
  recomputeBuffs();
  const col = t.spec ? SPEC_COLOR[t.spec] : '#ffd54f';
  burst(t.x, t.y - 4, col, t.spec ? 30 : 16, t.spec ? 160 : 120, 0.6, 3);
  state.effects.push({ kind: 'ring', x: t.x, y: t.y, r0: 10, r1: t.spec ? 50 : 34, color: hexRGB(col), life: 0.4, max: 0.4 });
  if (t.spec) floatText(t.x, t.y - 30, towerTitle(t) + '!', col, 14);
  Sound.play(t.spec ? 'spec' : 'upgrade');
}

function sellSelected() {
  const t = state && state.selected;
  if (!t || state.over) return;
  const value = t.sellValue();
  addGold(value);
  floatText(t.x, t.y - 20, `+${value}`, '#ffd54f');
  burst(t.x, t.y, '#aaa', 14, 100, 0.5, 3);
  state.towers = state.towers.filter(o => o !== t);
  state.towerAt.delete(tileKey(t.c, t.r));
  state.selected = null;
  recomputeBuffs();
  Sound.play('sell');
}

function cycleTarget() {
  const t = state && state.selected;
  if (t && t.attacks) t.mode = (t.mode + 1) % TARGET_MODES.length;
}

function togglePause() {
  if (!state || !state.running || state.over) return;
  state.paused = !state.paused;
  if (!state.paused) hideOverlay();
}

const SPEEDS = [1, 2, 4];
function cycleSpeed() { if (state) state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]; }

function toggleAuto() {
  if (!state) return;
  state.autoWave = !state.autoWave;
  if (state.autoWave && state.running && !state.spawnQueue.length && !state.enemies.length) startWave();
}

function toggleMute() { Sound.muted = !Sound.muted; }

// ============================================================
//  Input
// ============================================================
const mouse = { x: -1, y: -1, in: false };

function toGame(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * W / rect.width, y: (e.clientY - rect.top) * H / rect.height };
}

canvas.addEventListener('mousemove', e => Object.assign(mouse, toGame(e), { in: true }));
canvas.addEventListener('mouseleave', () => { mouse.in = false; });
canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (!state) return;
  state.build = null;
  state.selected = null;
});
canvas.addEventListener('click', e => {
  Sound.init();
  if (!state || !state.running || state.over || state.paused) return;
  const p = toGame(e);
  const c = Math.floor(p.x / TILE), r = Math.floor(p.y / TILE);
  if (state.build) tryBuild(c, r, e.shiftKey);
  else selectTower(state.towerAt.get(tileKey(c, r)) || null);
});

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!els.menu.hidden || !state) return;
  const k = e.key.toLowerCase();
  for (const [type, d] of Object.entries(TOWER_TYPES)) {
    if (k === d.key) { chooseBuild(type); return; }
  }
  switch (k) {
    case ' ': e.preventDefault(); startWave(); break;
    case 'escape': state.build = null; state.selected = null; break;
    case 'u': if (state.selected && state.selected.level !== CHOICE_LEVEL) upgradeSelected(); break;
    case 'x': case 'delete': sellSelected(); break;
    case 't': cycleTarget(); break;
    case 'p': togglePause(); break;
    case 'f': cycleSpeed(); break;
    case 'a': toggleAuto(); break;
    case 'm': toggleMute(); break;
  }
});

// Don't let keyboard shortcuts (e.g. Space) re-trigger the last clicked button
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) b.blur();
});

// ============================================================
//  UI (HTML side panel & top bar)
// ============================================================
const $ = id => document.getElementById(id);
const els = {
  menu: $('menu'), app: $('app'), mapGrid: $('mapGrid'), menuProgress: $('menuProgress'), btnResetProgress: $('btnResetProgress'),
  towerRoster: $('towerRoster'),
  mapName: $('mapName'), btnMenu: $('btnMenu'),
  gold: $('goldVal'), lives: $('livesVal'), wave: $('waveVal'),
  btnWave: $('btnWave'), btnAuto: $('btnAuto'), btnSpeed: $('btnSpeed'), btnPause: $('btnPause'), btnMute: $('btnMute'), dmgTotal: $('dmgTotal'),
  shop: $('shop'), infoTitle: $('infoTitle'), infoSub: $('infoSub'), infoStats: $('infoStats'), infoActions: $('infoActions'),
  btnTarget: $('btnTarget'), btnUpgrade: $('btnUpgrade'), btnSell: $('btnSell'), nextWave: $('nextWave'),
  specChoice: $('specChoice'), btnSpecA: $('btnSpecA'), btnSpecB: $('btnSpecB'), btnSpecC: $('btnSpecC'), dmgMeter: $('dmgMeter'),
  overlay: $('overlay'), overlayTitle: $('overlayTitle'), overlayText: $('overlayText'), overlayButtons: $('overlayButtons'),
};

function setText(el, v) {
  v = String(v);
  if (el._v !== v) { el._v = v; el.textContent = v; }
}
function setHTML(el, v) {
  if (el._h !== v) { el._h = v; el.innerHTML = v; }
}
function setAttr(el, name, v) {
  if (el['_a' + name] !== v) { el['_a' + name] = v; el.setAttribute(name, v); }
}

function towerIcon(type, size = 72, level = 0, spec = null) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const s = size / 40;
  g.setTransform(s, 0, 0, s, 0, 0);
  drawTower(g, { type, x: 20, y: 25, angle: -Math.PI / 4, level, spec }, 0.3);
  return c;
}

const shopButtons = {};
for (const [type, d] of Object.entries(TOWER_TYPES)) {
  const b = document.createElement('button');
  b.className = 'shop-btn';
  b.append(towerIcon(type));
  const txt = document.createElement('span');
  txt.className = 'txt';
  txt.innerHTML = `<span class="name">${d.name} <span class="key">[${d.key}]</span></span><span class="cost">${d.cost}</span>`;
  b.append(txt);
  b.addEventListener('click', () => chooseBuild(type));
  els.shop.appendChild(b);
  shopButtons[type] = { btn: b, cost: txt.querySelector('.cost') };
}

els.btnMenu.addEventListener('click', openPauseMenu);
els.btnWave.addEventListener('click', () => { Sound.init(); startWave(); });
els.btnAuto.addEventListener('click', toggleAuto);
els.btnSpeed.addEventListener('click', cycleSpeed);
els.btnPause.addEventListener('click', togglePause);
// mousedown (not click) because the meter re-renders a few times a second
els.dmgMeter.addEventListener('mousedown', e => {
  const row = e.target.closest('[data-id]');
  if (!row || !state) return;
  const t = state.towers.find(o => o.id === Number(row.dataset.id));
  if (t) { selectTower(t); lastMeter = -Infinity; }
});
els.btnMute.addEventListener('click', () => { Sound.init(); toggleMute(); });
els.btnTarget.addEventListener('click', cycleTarget);
els.btnUpgrade.addEventListener('click', () => upgradeSelected());
els.btnSpecA.addEventListener('click', () => upgradeSelected('a'));
els.btnSpecB.addEventListener('click', () => upgradeSelected('b'));
els.btnSpecC.addEventListener('click', () => upgradeSelected('c'));
els.btnSell.addEventListener('click', sellSelected);
els.btnResetProgress.addEventListener('click', () => {
  if (confirm('Reset all progress? Maps and towers will be locked again.')) { Progress.reset(); renderMenu(); }
});

function fmt(v, dec) { return dec ? v.toFixed(dec) : String(Math.round(v)); }

const STAT_ROWS = [
  // [key, label, decimals, suffix, multiplier]
  ['dmg', 'Damage', 0, '', 1],
  ['range', 'Range', 0, '', 1],
  ['rate', 'Shots / sec', 2, '', 1],
  ['splash', 'Blast radius', 0, '', 1],
  ['slow', 'Slow', 0, '%', 100],
  ['chain', 'Chain targets', 0, '', 1],
  ['dot', 'Poison / sec', 0, '', 1],
  ['burn', 'Burn / sec', 0, '', 1],
  ['missiles', 'Missiles', 0, '', 1],
  ['ramp', 'Max ramp', 0, '×', 1],
  ['income', 'Gold / wave', 0, '', 1],
  ['buff', 'Damage boost', 0, '%', 100],
  ['rangeBuff', 'Range boost', 0, '%', 100],
  ['rateBuff', 'Fire-rate boost', 0, '%', 100],
  // branch abilities
  ['multishot', 'Arrows per shot', 0, '', 1],
  ['crit', 'Crit chance', 0, '%', 100],
  ['critMul', 'Crit damage', 0, '×', 1],
  ['ignite', 'Burn (of hit / sec)', 0, '%', 100],
  ['bomblets', 'Bomblets', 0, '', 1],
  ['stun', 'Stun chance', 0, '%', 100],
  ['freeze', 'Freeze chance', 0, '%', 100],
  ['vuln', 'Enemies take', 0, '% more', 100],
  ['curse', 'Enemies take', 0, '% more', 100],
  ['execute', 'Execute below', 0, '% HP', 100],
  ['shrapnel', 'Shrapnel radius', 0, '', 1],
  ['spread', 'Spread radius', 0, '', 1],
  ['cloud', 'Cloud radius', 0, '', 1],
  ['napalm', 'Napalm radius', 0, '', 1],
  ['beams', 'Beams', 0, '', 1],
  ['refract', 'Split beams', 0, '', 1],
  ['interest', 'Interest', 0, '%', 100],
  ['interestCap', 'Interest cap', 0, '', 1],
  ['bounty', 'Kill bounty', 0, '%', 100],
];
const STAT_FLAGS = [
  ['aura', 'Slows everything in range'],
  ['pierceLine', 'Pierces through a line'],
  ['pierce', 'Ignores armor'],
  ['corrode', 'Melts armor'],
];

function statsHTML(type, cur, next) {
  const continuous = type === 'flame' || type === 'laser';
  let html = '';
  for (const [key, label0, dec, suf, mul] of STAT_ROWS) {
    if (!cur[key] && !(next && next[key])) continue;
    if (key === 'beams' && cur.beams <= 1 && !(next && next.beams > 1)) continue;
    const label = key === 'dmg' && continuous ? 'Damage / sec' : label0;
    const nv = next && next[key] !== cur[key] ? ` <em>→ ${fmt((next[key] || 0) * mul, dec)}${suf}</em>` : '';
    html += `<li><span>${label}</span><b>${fmt((cur[key] || 0) * mul, dec)}${suf}${nv}</b></li>`;
  }
  for (const [key, text] of STAT_FLAGS) if (cur[key]) html += `<li><span>Special</span><b>${text}</b></li>`;
  if (type === 'sniper') html += `<li><span>Special</span><b>Ignores armor</b></li>`;
  return html;
}

function towerStatsHTML(t) {
  const next = t.level < MAX_LEVEL && t.level !== CHOICE_LEVEL ? statsFor(t.type, t.level + 1, t.spec) : null;
  const cur = statsFor(t.type, t.level, t.spec);
  let html = '';
  // This tower's own results come first so they're visible as soon as it's clicked
  if (t.type === 'mine') {
    html += `<li class="headline"><span>Gold earned</span><b>${fmtNum(t.goldEarned)}</b></li>`;
  } else if (t.attacks) {
    const total = Object.values(state.dmgByType).reduce((a, b) => a + b, 0);
    const share = total >= 1 ? ` <small>(${Math.round(t.dmgDealt / total * 100)}% of all)</small>` : '';
    html += `<li class="headline"><span>Damage dealt</span><b>${fmtNum(t.dmgDealt)}${share}</b></li>`;
    html += `<li class="headline sub"><span>Kills</span><b>${t.kills}</b></li>`;
  }
  html += statsHTML(t.type, cur, next);
  if (t.buffDmg > 0) {
    const parts = [`+${Math.round(t.buffDmg * 100)}% dmg`];
    if (t.buffRange) parts.push(`+${Math.round(t.buffRange * 100)}% range`);
    if (t.buffRate) parts.push(`+${Math.round(t.buffRate * 100)}% rate`);
    html += `<li><span>Beacon boost</span><b class="boost">${parts.join(', ')}</b></li>`;
  }
  return html;
}

const towerLabel = t => `${t.def.name} <small>${t.spec ? towerTitle(t) : 'Lv' + (t.level + 1)}</small>`;

// One row per tower on the map, strongest first
function towerDamageRowsHTML() {
  const list = state.towers.filter(t => t.attacks).sort((a, b) => b.dmgDealt - a.dmgDealt);
  if (!list.length) return '<div class="dm-empty">Build a tower to see its damage here.</div>';
  const max = Math.max(1, list[0].dmgDealt);
  let html = list.map(t =>
    `<div class="dm-row${t === state.selected ? ' sel' : ''}" data-id="${t.id}"><span class="dm-name">${towerLabel(t)}</span><span class="dm-bar"><i style="width:${(t.dmgDealt / max * 100).toFixed(1)}%;background:${t.def.color}"></i></span><span class="dm-val">${fmtNum(t.dmgDealt)}</span></div>`).join('');
  for (const t of state.towers) {
    if (t.type === 'mine') html += `<div class="dm-row${t === state.selected ? ' sel' : ''}" data-id="${t.id}"><span class="dm-name">${towerLabel(t)}</span><span class="dm-gold">+${fmtNum(t.goldEarned)} gold</span></div>`;
  }
  return html;
}

// Totals per tower type (includes towers that were sold)
function damageRowsHTML() {
  const entries = Object.entries(state.dmgByType).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]);
  const max = entries.length ? entries[0][1] : 1;
  let html = entries.map(([type, v]) =>
    `<div class="dm-row"><span class="dm-name">${TOWER_TYPES[type].name}</span><span class="dm-bar"><i style="width:${(v / max * 100).toFixed(1)}%;background:${TOWER_TYPES[type].color}"></i></span><span class="dm-val">${fmtNum(v)}</span></div>`).join('');
  if (state.mineGold) html += `<div class="dm-row"><span class="dm-name">Gold Mine</span><span class="dm-gold">+${fmtNum(state.mineGold)} gold</span></div>`;
  return html || '<div class="dm-empty">No damage yet. Start a wave!</div>';
}

function summaryHTML() {
  const mvp = state.towers.filter(t => t.attacks).sort((a, b) => b.dmgDealt - a.dmgDealt)[0];
  const lvl = towerTitle;
  const top = state.towers.filter(t => t.attacks && t.dmgDealt >= 1).sort((a, b) => b.dmgDealt - a.dmgDealt).slice(0, 5);
  const topMax = top.length ? top[0].dmgDealt : 1;
  const topRows = top.map(t =>
    `<div class="dm-row"><span class="dm-name">${towerLabel(t)}</span><span class="dm-bar"><i style="width:${(t.dmgDealt / topMax * 100).toFixed(1)}%;background:${t.def.color}"></i></span><span class="dm-val">${fmtNum(t.dmgDealt)}</span></div>`).join('');
  return `<div class="summary"><h4>Damage by tower type</h4>${damageRowsHTML()}
    ${topRows ? `<h4 style="margin-top:10px">Top towers</h4>${topRows}` : ''}
    ${mvp && mvp.dmgDealt > 0 ? `<div class="mvp">MVP: <b>${mvp.def.name}</b> (${lvl(mvp)}): ${fmtNum(mvp.dmgDealt)} damage, ${mvp.kills} kills</div>` : ''}</div>`;
}

let lastMeter = -Infinity;
function refreshUI() {
  setText(els.mapName, MAP.def.name);
  setText(els.gold, state.gold);
  setText(els.lives, state.lives);
  setText(els.wave, `${state.wave} / ${state.endless ? '∞' : state.maxWaves}`);

  const spawning = state.spawnQueue.length > 0;
  els.btnWave.disabled = !state.running || state.over || state.paused || spawning || state.wave >= state.maxWaves;
  setText(els.btnWave, state.wave === 0 ? 'Start Wave 1' : spawning ? 'Wave incoming…' : `Next Wave (${state.wave + 1})`);
  els.btnAuto.classList.toggle('on', state.autoWave);
  setText(els.btnSpeed, `${state.speed}×`);
  setText(els.btnPause, state.paused ? 'Resume' : 'Pause');
  setText(els.btnMute, Sound.muted ? 'Sound: Off' : 'Sound: On');

  for (const [type, { btn, cost }] of Object.entries(shopButtons)) {
    const d = TOWER_TYPES[type], locked = !isUnlocked(type);
    btn.classList.toggle('locked', locked);
    btn.classList.toggle('cant', !locked && state.gold < d.cost);
    btn.classList.toggle('active', state.build === type);
    setText(cost, locked ? `🔒 Map ${d.unlock}` : d.cost);
    setAttr(btn, 'title', locked ? `Unlocks after clearing ${MAPS[d.unlock - 1].name}` : d.desc);
  }

  const t = state.selected, build = state.build;
  if (t) {
    setText(els.infoTitle, t.spec ? `${t.def.name}: ${towerTitle(t)}` : `${t.def.name} — Level ${t.level + 1}`);
    setText(els.infoSub, t.spec ? t.def.specs[t.spec].desc : t.def.desc);
    setHTML(els.infoStats, towerStatsHTML(t));
    els.infoActions.classList.remove('hidden');
    els.infoActions.classList.toggle('no-target', !t.attacks);
    setText(els.btnTarget, `Target: ${TARGET_MODES[t.mode]}`);
    const cost = t.upgradeCost();
    const choosing = t.level === CHOICE_LEVEL;
    // The upgrade button always keeps its place so Sell never moves under the cursor
    setText(els.btnUpgrade, cost === null ? 'Max level' : choosing ? 'Pick branch ↓' : t.spec ? `Tier ${ROMAN[tierOf(t)]} (${cost})` : `Upgrade (${cost})`);
    els.btnUpgrade.disabled = choosing || cost === null || state.gold < cost;
    els.specChoice.classList.toggle('hidden', !choosing);
    if (choosing) {
      for (const [key, btn] of [['a', els.btnSpecA], ['b', els.btnSpecB], ['c', els.btnSpecC]]) {
        const sp = t.def.specs[key];
        setText(btn.querySelector('b'), `${sp.name} (${cost})`);
        setText(btn.querySelector('span'), sp.desc);
        btn.disabled = state.gold < cost;
      }
    }
    setText(els.btnSell, `Sell (+${t.sellValue()})`);
  } else if (build) {
    const d = TOWER_TYPES[build];
    setText(els.infoTitle, `${d.name} — ${d.cost} gold`);
    setText(els.infoSub, `${d.desc} Click an open tile to build (Shift+click to build more).`);
    setHTML(els.infoStats, statsHTML(build, statsFor(build, 0, null), null));
    els.infoActions.classList.add('hidden');
    els.specChoice.classList.add('hidden');
  } else {
    setText(els.infoTitle, 'No tower selected');
    setText(els.infoSub, 'Pick a tower from the shop and click an open tile to build it. Click a built tower to upgrade it. After level 4 you pick one of three branches, each with three tiers.');
    setHTML(els.infoStats, '');
    els.infoActions.classList.add('hidden');
    els.specChoice.classList.add('hidden');
  }

  const now = performance.now();
  if (now - lastMeter > 400) {
    lastMeter = now;
    setHTML(els.dmgMeter, towerDamageRowsHTML());
    const total = Object.values(state.dmgByType).reduce((a, b) => a + b, 0);
    setText(els.dmgTotal, total >= 1 ? `total ${fmtNum(total)}` : '');
  }

  const next = state.wave + 1;
  const roads = PATHS.length > 1 ? ` <span>(split across ${PATHS.length} roads)</span>` : '';
  setHTML(els.nextWave, next <= state.maxWaves ? `<b>Next wave ${next}:</b> ${waveSummary(next)}${roads}` : '');
}

function showOverlay(title, html, buttons) {
  els.overlayTitle.textContent = title;
  els.overlayText.innerHTML = html;
  els.overlayButtons.innerHTML = '';
  for (const { label, fn, primary } of buttons) {
    const b = document.createElement('button');
    b.textContent = label;
    if (primary) b.className = 'primary';
    b.addEventListener('click', () => { Sound.init(); fn(); });
    els.overlayButtons.appendChild(b);
  }
  els.overlay.classList.remove('hidden');
}
function hideOverlay() { els.overlay.classList.add('hidden'); }

// ============================================================
//  Screens: main menu, map start, results
// ============================================================
function starsHTML(n) {
  return [0, 1, 2].map(i => (i < n ? '★' : '<span class="off">★</span>')).join('');
}

const thumbCache = {};
function mapThumbnail(i) {
  if (thumbCache[i]) return thumbCache[i];
  const def = MAPS[i];
  const scale = 400 / (def.cols * TILE);
  const m = buildMap(def, scale);
  const c = document.createElement('canvas');
  c.width = m.bg.width; c.height = m.bg.height;
  const g = c.getContext('2d');
  g.drawImage(m.bg, 0, 0);
  g.scale(scale, scale);
  for (const p of m.portals) drawPortal(g, p, 0.5);
  for (const cs of m.castles) drawCastle(g, cs, 0);
  return (thumbCache[i] = c);
}

function renderMenu() {
  els.towerRoster.innerHTML = '';
  for (const [type, d] of Object.entries(TOWER_TYPES)) {
    const locked = !isUnlocked(type);
    const item = document.createElement('div');
    item.className = 'roster-item' + (locked ? ' locked' : '');
    item.title = locked ? `Unlocks after clearing ${MAPS[d.unlock - 1].name}` : d.desc;
    item.append(towerIcon(type, 80, locked ? 0 : 3));
    const label = document.createElement('span');
    label.textContent = locked ? `🔒 Map ${d.unlock}` : d.name;
    item.append(label);
    els.towerRoster.append(item);
  }

  els.mapGrid.innerHTML = '';
  const unlocked = Progress.data.unlocked;
  let totalStars = 0;
  MAPS.forEach((def, i) => {
    const best = Progress.data.best[def.id];
    totalStars += best ? best.stars : 0;
    const locked = i + 1 > unlocked;
    const card = document.createElement('button');
    card.className = 'map-card';
    card.disabled = locked;
    const thumb = mapThumbnail(i);
    const cv = document.createElement('canvas');
    cv.width = thumb.width; cv.height = thumb.height;
    cv.getContext('2d').drawImage(thumb, 0, 0);
    const diff = [1, 2, 3, 4, 5].map(n => (n <= def.difficulty ? '⚔' : '<span class="off">⚔</span>')).join('');
    const bestLine = best && best.stars
      ? `<span class="stars">${starsHTML(best.stars)}</span>`
      : best && best.wave ? `<span class="best">Best: wave ${best.wave}</span>` : '<span class="best" style="color:var(--muted)">Not played</span>';
    const reward = Object.values(TOWER_TYPES).find(d => d.unlock === i + 1);
    const earned = Progress.cleared() >= i + 1;
    const endlessLine = best && best.endless ? `<div class="reward" style="color:#ef9a9a">♾ Endless best: wave ${best.endless}</div>` : '';
    const rewardLine = reward ? `<div class="reward ${earned ? 'done' : ''}">${earned ? '✓' : '🎁'} Reward: ${reward.name} tower</div>` : '';
    card.innerHTML = `
      <div class="body" style="order:2">
        <div class="row"><span class="title"><span class="num">${i + 1}.</span>${def.name}</span><span class="diff" title="Difficulty">${diff}</span></div>
        <div class="desc">${def.desc}</div>
        <div class="row"><span class="meta">${def.cols}×${def.rows} · ${def.paths.length} road${def.paths.length > 1 ? 's' : ''} · ${def.waves} waves</span>${bestLine}</div>
        ${rewardLine}${endlessLine}
      </div>
      ${locked ? `<div class="lock"><b>🔒</b>Clear ${MAPS[i - 1].name} to unlock</div>` : ''}`;
    card.prepend(cv);
    if (!locked) card.addEventListener('click', () => { Sound.init(); Sound.play('click'); startMap(i); });
    els.mapGrid.appendChild(card);
  });
  setText(els.menuProgress, `★ ${totalStars} / ${MAPS.length * 3} stars earned`);
}

function showMenu() {
  if (state) { state.running = false; state.build = null; state.selected = null; }
  hideOverlay();
  els.app.hidden = true;
  els.menu.hidden = false;
  renderMenu();
  window.scrollTo(0, 0);
}

function startMap(i) {
  loadMap(i);
  newGame();
  state.running = true;
  els.menu.hidden = true;
  els.app.hidden = false;
  hideOverlay();
  lastMeter = -Infinity;
  state.banner = { text: MAP.def.name, life: 2.5, max: 2.5 };
}

function openPauseMenu() {
  if (!state || state.over) return;
  state.paused = true;
  showOverlay('Paused', `<p>${MAP.def.name} — wave ${state.wave}</p>${summaryHTML()}`, [
    { label: 'Resume', primary: true, fn: () => { state.paused = false; hideOverlay(); } },
    { label: 'Restart', fn: () => startMap(MAP.index) },
    { label: 'Main menu', fn: showMenu },
  ]);
}

function gameOver() {
  state.over = true;
  state.build = null;
  Progress.record(MAP.index, state.clearedWave, false, 0);
  if (state.endless) Progress.recordEndless(MAP.index, state.wave);
  Sound.play('lose');
  const msg = state.endless
    ? `<p>Endless mode ended on wave <b>${state.wave}</b> of ${MAP.def.name}.</p>`
    : `<p>The castle has fallen on wave <b>${state.wave}</b> of ${MAP.def.name}.</p>`;
  showOverlay(state.endless ? 'Overrun!' : 'Defeat', `${msg}${summaryHTML()}`, [
    { label: 'Try again', fn: () => startMap(MAP.index), primary: true },
    { label: 'Main menu', fn: showMenu },
  ]);
}

function victory() {
  state.over = true;
  state.build = null;
  const ratio = state.lives / state.startLives;
  const stars = ratio >= 0.9 ? 3 : ratio >= 0.5 ? 2 : 1;
  const before = Progress.cleared();
  Progress.record(MAP.index, state.wave, true, stars);
  const after = Progress.cleared();
  const newTowers = Object.values(TOWER_TYPES).filter(d => d.unlock > before && d.unlock <= after);
  Sound.play('win');
  const hasNext = MAP.index + 1 < MAPS.length;
  const buttons = [];
  if (hasNext) buttons.push({ label: `Next: ${MAPS[MAP.index + 1].name}`, primary: true, fn: () => startMap(MAP.index + 1) });
  buttons.push({ label: 'Endless mode', primary: !hasNext, fn: () => {
    state.maxWaves = Infinity; state.endless = true; state.over = false; state.lastWaveAt = state.time - 2; hideOverlay();
  } });
  buttons.push({ label: 'Main menu', fn: showMenu });
  showOverlay('Victory!',
    `<p style="font-size:30px;color:var(--gold);margin:0">${starsHTML(stars)}</p>
     <p>You held ${MAP.def.name} through all ${state.wave} waves with <b>${state.lives}</b> lives left.</p>
     ${newTowers.map(d => `<p style="color:#9fd3ff">🎁 New tower unlocked: <b>${d.name}</b>. ${d.desc}</p>`).join('')}
     ${hasNext ? `<p><b>${MAPS[MAP.index + 1].name}</b> is now unlocked.</p>` : '<p>You have conquered every land!</p>'}
     ${summaryHTML()}`,
    buttons);
}

// ============================================================
//  Main loop
// ============================================================
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (MAP && state && !els.app.hidden) {
    if (state.running && !state.paused && !state.over) {
      for (let i = 0; i < state.speed; i++) update(dt);
    }
    render(now / 1000);
    refreshUI();
  }
  requestAnimationFrame(frame);
}

Progress.load();
showMenu();
requestAnimationFrame(frame);
