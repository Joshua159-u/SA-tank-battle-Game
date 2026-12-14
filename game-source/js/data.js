import flagZA from '../assets/flags/za.svg';
import flagRU from '../assets/flags/ru.svg';
import flagUK from '../assets/flags/uk.svg';
import flagUSA from '../assets/flags/usa.svg';
import flagFR from '../assets/flags/fr.svg';

// ─────────────────────────────────────────────────────────────
//  Vehicle database. All gameplay numbers live here.
//  Speeds are km/h, armor is mm, mass is tonnes. Model sizes are metres.
// ─────────────────────────────────────────────────────────────

export const NATIONS = [
  { id: 'ZA', name: 'South Africa', flag: '🇿🇦', flagImage: flagZA },
  { id: 'USSR', name: 'USSR', flag: '🇷🇺', flagImage: flagRU },
  { id: 'UK', name: 'Great Britain', flag: '🇬🇧', flagImage: flagUK },
  { id: 'USA', name: 'USA', flag: '🇺🇸', flagImage: flagUSA },
  { id: 'FR', name: 'France', flag: '🇫🇷', flagImage: flagFR },
];

// Categories that get their own preset. Helicopters only have a research tree and go in Army or Aviation presets.
export const PRESET_CATS = ['army', 'air', 'blue', 'coast'];
export const CATS = [
  { id: 'army', name: 'Army', icon: '🛡' },
  { id: 'air', name: 'Aviation', icon: '✈' },
  { id: 'heli', name: 'Helicopters', icon: '🚁' },
  { id: 'blue', name: 'Bluewater fleet', icon: '⚓' },
  { id: 'coast', name: 'Coastal fleet', icon: '⛴' },
];

export const RANKS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

// Shell behaviour per type. v = in-game muzzle velocity (m/s), ric = ricochet
// angle from the plate normal, frag/cone = spall fragments after penetration.
export const SHELL = {
  AP:     { v: 175, ric: 70, frag: 7, cone: .38, dmg: 130, kin: 1 },
  APHE:   { v: 165, ric: 68, frag: 12, cone: .65, dmg: 170, kin: 1 },
  APCR:   { v: 210, ric: 66, frag: 5, cone: .3, dmg: 110, kin: 1 },
  APDS:   { v: 235, ric: 75, frag: 6, cone: .26, dmg: 130, kin: 1 },
  APFSDS: { v: 255, ric: 80, frag: 6, cone: .22, dmg: 140, kin: 1 },
  HEAT:   { v: 150, ric: 82, frag: 5, cone: .16, dmg: 125 },
  HESH:   { v: 140, ric: 85, frag: 10, cone: .9, dmg: 95, flat: 1 },
  HE:     { v: 150, ric: 85, frag: 10, cone: 1.1, dmg: 80, splash: 5, flat: 1 },
  HEM:    { v: 78, ric: 90, frag: 10, cone: 1.2, dmg: 70, splash: 6, mortar: 1, flat: 1 },
  AC_AP:  { v: 205, ric: 65, frag: 2, cone: .3, dmg: 42, kin: 1, small: 1 },
  AC_HE:  { v: 205, ric: 85, frag: 3, cone: .9, dmg: 26, splash: 1.6, small: 1, flat: 1 },
  MG:     { v: 230, ric: 60, frag: 0, cone: 0, dmg: 9, kin: 1, small: 1 },
  ATGM:   { v: 72, ric: 88, frag: 6, cone: .2, dmg: 210, guided: 1 },
  ROCKET: { v: 160, ric: 85, frag: 6, cone: .3, dmg: 150, rocket: 1 },
  // Fully fictional arcade pulse effect used only by the museum vehicle additions.
  ARC:     { v: 210, ric: 90, frag: 0, cone: 0, dmg: 82, kin: 1, small: 1, flat: 1 },
};

// Module hit points and colours used by X-ray, hit camera and damage diagram.
export const MOD = {
  engine:   { hp: 110, col: 0xe0902a, name: 'Engine' },
  trans:    { hp: 90,  col: 0xd6c25a, name: 'Transmission' },
  radiator: { hp: 50,  col: 0xb89a5a, name: 'Radiator' },
  fuel:     { hp: 70,  col: 0x5fbf6a, name: 'Fuel tank' },
  ammo:     { hp: 45,  col: 0xd23c3c, name: 'Ammo rack' },
  crew:     { hp: 55,  col: 0x55a8e8, name: 'Crew' },
  breech:   { hp: 90,  col: 0x9be07a, name: 'Gun breech' },
  barrel:   { hp: 70,  col: 0x7fcf5a, name: 'Gun barrel' },
  mgBreech: { hp: 70,  col: 0x9be07a, name: 'Machine-gun breech' },
  mgBarrel: { hp: 55,  col: 0x7fcf5a, name: 'Machine-gun barrel' },
  tdrive:   { hp: 60,  col: 0xc9d2dc, name: 'Turret drive' },
  hdrive:   { hp: 60,  col: 0xc9d2dc, name: 'Horizontal drive' },
  track:    { hp: 140, col: 0x6d737c, name: 'Track' },
  wheel:    { hp: 80,  col: 0x6d737c, name: 'Wheel' },
  rotor:    { hp: 90,  col: 0x9aa3ad, name: 'Main rotor' },
  tail:     { hp: 70,  col: 0x9aa3ad, name: 'Tail' },
  wing:     { hp: 110, col: 0x9aa3ad, name: 'Wing' },
  launcher: { hp: 60,  col: 0xf0b040, name: 'Missile launcher' },
};

export const CAMO = [
  { n: 'Factory', a: null },
  { n: 'SADF Nutria', a: 0x6e6a45, b: 0x4f4b30 },
  { n: 'Border War', a: 0x6a6b46, b: 0x5a4630, pat: 1 },
  { n: 'Kalahari sand', a: 0xc9b07a, b: 0x9a8450 },
  { n: 'Bush green', a: 0x4d6b3a, b: 0x2f4222, pat: 1 },
  { n: 'Winter grey', a: 0x8a9199, b: 0x555c63 },
  { n: 'Red clay', a: 0x9a6a4a, b: 0x6a4630, pat: 1 },
];

const G = (o) => o;
const MG = (name, calibre, pen, c, rof = 12, mount = 'coax') => ({ name, calibre, pen, c, rof, mount });

// Shorthand for an armor table: hull [front, side, rear, roof, belly], turret [front, side, rear, roof]
// Research: `parent` is the vehicle directly above in the same tree column. Nothing else is required.
export const VEH = {
  // ───────────────────────── South Africa · Army ─────────────────────────
  'Marmon-Herrington Mk IV': G({
    nat: 'ZA', cat: 'army', col: 0, rank: 1, br: 1.3, type: 'Armoured car', year: 1943, rp: 0, sl: 0,
    desc: 'South African-built WWII armoured car with a QF 2-pounder. Quick, but the armor is paper thin.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 6.4,
    engine: { name: 'Ford V8 petrol', hp: 95, rpm: 3600 }, trans: { name: 'Ford 4-speed manual', gears: '4F / 1R' }, fuel: 160,
    vmax: 80, vrev: 18, trav: 18, armor: { h: [12, 10, 8, 6, 6], t: [12, 10, 8, 6] },
    gun: { name: 'QF 2-pounder (40 mm)', reload: 3.0, dep: [-10, 20], ammo: [{ t: 'AP', n: 'AP Mk.I', pen: 64, c: 50 }] },
    mg: MG('7.7 mm Vickers coaxial MG', '7.7 mm', 10, 500, 9, 'coax'),
    m: { kind: 'wheeled', L: 4.6, W: 2.0, H: 1.1, clr: .42, axles: [-1.05, 1.25], wr: .44, engine: 'front', nose: .9,
      tur: { shape: 'marmon', z: -.45, w: 1.3, l: 1.35, h: .6 }, gun: { len: 1.95, r: .045, brake: 0, mant: 'flat' }, style: 'marmon' },
  }),
  'Eland 20': G({
    nat: 'ZA', cat: 'army', col: 0, parent: 'Marmon-Herrington Mk IV', rank: 2, br: 3.7, type: 'Armoured car', year: 1970, rp: 6500, sl: 9000,
    desc: '4x4 scout with a 20 mm autocannon. Shreds soft targets, struggles against real armor.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 5.8,
    engine: { name: 'Chevrolet 153 4-cyl petrol', hp: 87, rpm: 4000 }, trans: { name: 'Eland 6-speed manual', gears: '6F / 1R' }, fuel: 142,
    vmax: 90, vrev: 24, trav: 30, armor: { h: [12, 8, 8, 6, 6], t: [12, 8, 8, 6] },
    gun: { name: '20 mm F2 autocannon', reload: 4.0, dep: [-8, 50], mag: 20, rof: 10, ammo: [{ t: 'AC_AP', n: '20 mm APDS', pen: 45, c: 160 }, { t: 'AC_HE', n: '20 mm HEI', pen: 4, c: 80 }] },
    mg: MG('7.62 mm coaxial machine gun', '7.62 mm', 10, 500, 10, 'coax'),
    m: { kind: 'wheeled', L: 5.1, W: 2.0, H: 1.0, clr: .38, axles: [-1.25, 1.25], wr: .48, engine: 'rear', nose: .8,
      tur: { shape: 'ratel', z: .1, w: 1.35, l: 1.5, h: .55 }, gun: { len: 1.9, r: .04, brake: 0, mant: 'flat' }, style: 'eland' },
    
      
    }),
  'Eland-90': G({
    nat: 'ZA', cat: 'army', col: 0, parent: 'Eland 20', rank: 2, br: 5.7, type: 'Armoured car', year: 1973, rp: 14000, sl: 21000,
    desc: 'The famous Noddy car: a tiny 4x4 with a 90 mm gun. One good hit and it is gone, so shoot first.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 6.1,
    engine: { name: 'Chevrolet 153 4-cyl petrol', hp: 87, rpm: 4000 }, trans: { name: 'Eland 6-speed manual', gears: '6F / 1R' }, fuel: 142,
    vmax: 90, vrev: 24, trav: 24, armor: { h: [12, 8, 8, 6, 6], t: [12, 8, 8, 6] },
    gun: { name: '90 mm GT-2 (DEFA D921)', reload: 5.0, dep: [-8, 15], ammo: [{ t: 'HEAT', n: 'OCC-90 HEAT', pen: 320, c: 18 }, { t: 'HE', n: 'OE-90 HE', pen: 15, c: 11 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 900, 12, 'coax'),
    m: { kind: 'wheeled', L: 5.1, W: 2.0, H: 1.0, clr: .38, axles: [-1.25, 1.25], wr: .48, engine: 'rear', nose: .8,
      tur: { shape: 'eland', z: .1, w: 1.5, l: 1.7, h: .62 }, gun: { len: 3.3, r: .065, brake: 1, mant: 'flat' }, style: 'eland' },
  }),
  'Rooikat 76': G({
    nat: 'ZA', cat: 'army', col: 0, parent: 'Eland-90', rank: 3, br: 8.3, type: 'Tank destroyer', year: 1989, rp: 42000, sl: 120000,
    desc: '8x8 wheeled tank destroyer. Blisteringly fast, with a stabilised high-velocity 76 mm gun.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 28,
    engine: { name: 'V10 turbo diesel', hp: 563, rpm: 2500 }, trans: { name: '6-speed automatic', gears: '6F / 1R' }, fuel: 540,
    vmax: 120, vrev: 40, trav: 40, armor: { h: [25, 12, 10, 10, 8], t: [30, 14, 10, 10] },
    gun: { name: '76 mm GT4', reload: 4.2, dep: [-10, 20], ammo: [{ t: 'APFSDS', n: 'M1 APFSDS-T', pen: 260, c: 30 }, { t: 'HE', n: 'HE-T', pen: 12, c: 18 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'wheeled', L: 7.1, W: 2.9, H: 1.2, clr: .5, axles: [-2.45, -1.15, 1.0, 2.3], wr: .6, engine: 'rear', nose: 1.5,
      tur: { shape: 'rooikat', z: .2, w: 2.1, l: 2.5, h: .7 }, gun: { len: 4.3, r: .055, brake: 0, fume: .55, mant: 'box' }, style: 'rooikat' },
  }),
  'Rooikat 105': G({
    nat: 'ZA', cat: 'army', col: 0, parent: 'Rooikat 76', rank: 4, br: 9.7, type: 'Tank destroyer', year: 1994, rp: 98000, sl: 260000,
    desc: 'Export prototype mounting a 105 mm GT7 on the same fast chassis.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 28.5,
    engine: { name: 'V10 turbo diesel', hp: 563, rpm: 2500 }, trans: { name: '6-speed automatic', gears: '6F / 1R' }, fuel: 540,
    vmax: 120, vrev: 40, trav: 36, armor: { h: [25, 12, 10, 10, 8], t: [35, 16, 10, 10] },
    gun: { name: '105 mm GT7', reload: 5.2, dep: [-10, 20], ammo: [{ t: 'APFSDS', n: 'M9 APFSDS-T', pen: 440, c: 16 }, { t: 'HEAT', n: 'M100 HEAT', pen: 400, c: 8 }, { t: 'HE', n: 'HE-T', pen: 20, c: 8 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'wheeled', L: 7.1, W: 2.9, H: 1.2, clr: .5, axles: [-2.45, -1.15, 1.0, 2.3], wr: .6, engine: 'rear', nose: 1.5,
      tur: { shape: 'rooikat', z: .2, w: 2.2, l: 2.6, h: .74 }, gun: { len: 4.9, r: .07, brake: 0, fume: .5, sleeve: 1, mant: 'box' }, style: 'rooikat' },
  }),

  'Eland 60': G({
    nat: 'ZA', cat: 'army', col: 1, rank: 1, br: 2.3, type: 'Armoured car', year: 1964, rp: 2400, sl: 3500,
    desc: '4x4 armoured car with a breech-loaded 60 mm mortar for lobbing shells over cover.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 5.5,
    engine: { name: 'Chevrolet 153 4-cyl petrol', hp: 87, rpm: 4000 }, trans: { name: 'Eland 6-speed manual', gears: '6F / 1R' }, fuel: 142,
    vmax: 90, vrev: 24, trav: 30, armor: { h: [12, 8, 8, 6, 6], t: [12, 8, 8, 6] },
    gun: { name: '60 mm M2 breech-loading mortar', reload: 3.2, dep: [-8, 75], hi: 1, ammo: [{ t: 'HEM', n: '60 mm HE bomb', pen: 8, c: 56 }] },
    mg: MG('7.62 mm coaxial machine gun', '7.62 mm', 10, 500, 10, 'coax'),
    m: { kind: 'wheeled', L: 5.1, W: 2.0, H: 1.0, clr: .38, axles: [-1.25, 1.25], wr: .48, engine: 'rear', nose: .8,
      tur: { shape: 'eland', z: .1, w: 1.4, l: 1.55, h: .58 }, gun: { len: 1.4, r: .065, brake: 0, mant: 'flat' }, style: 'eland' },
  }),
  'Ratel 60': G({
    nat: 'ZA', cat: 'army', col: 1, parent: 'Eland 60', rank: 2, br: 4.3, type: 'Infantry fighting vehicle', year: 1976, rp: 7200, sl: 11000,
    desc: 'Fire-support Ratel with a 60 mm mortar. Big, tough tyres and a long range.',
    crew: ['Commander', 'Gunner', 'Driver', 'Loader'], mass: 18,
    engine: { name: 'Büssing D 3256 BTXF 6-cyl turbo diesel', hp: 282, rpm: 2200 }, trans: { name: 'ZF 6-speed semi-auto', gears: '6F / 1R' }, fuel: 430,
    vmax: 105, vrev: 30, trav: 30, armor: { h: [20, 10, 8, 8, 8], t: [20, 10, 10, 8] },
    gun: { name: '60 mm M2 breech-loading mortar', reload: 3.0, dep: [-6, 75], hi: 1, ammo: [{ t: 'HEM', n: '60 mm HE bomb', pen: 8, c: 64 }] },
    mg: MG('7.62 mm coaxial machine gun', '7.62 mm', 10, 700, 10, 'coax'),
    m: { kind: 'wheeled', L: 7.2, W: 2.52, H: 1.55, clr: .55, axles: [-2.35, -.05, 2.25], wr: .62, engine: 'rearleft', nose: 1.2,
      tur: { shape: 'ratel', z: -.35, w: 1.55, l: 1.7, h: 0.6 }, gun: { len: 1.5, r: .065, brake: 0, mant: 'flat' }, style: 'ratel' },
  }),
  'Ratel 20': G({
    nat: 'ZA', cat: 'army', col: 1, parent: 'Ratel 60', rank: 2, br: 6.7, type: 'Infantry fighting vehicle', year: 1976, rp: 16000, sl: 24000,
    desc: '6x6 infantry fighting vehicle with a 20 mm F2 autocannon. The workhorse of the Border War.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 18.5,
    engine: { name: 'Büssing D 3256 BTXF 6-cyl turbo diesel', hp: 282, rpm: 2200 }, trans: { name: 'ZF 6-speed semi-auto', gears: '6F / 1R' }, fuel: 430,
    vmax: 105, vrev: 30, trav: 40, armor: { h: [20, 10, 8, 8, 8], t: [20, 10, 10, 8] },
    gun: { name: '20 mm GI-2 (F2) autocannon', reload: 4.0, dep: [-8, 38], mag: 30, rof: 12, ammo: [{ t: 'AC_AP', n: '20 mm APDS-T', pen: 55, c: 600 }, { t: 'AC_HE', n: '20 mm HEI-T', pen: 4, c: 600 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'wheeled', L: 7.2, W: 2.52, H: 1.55, clr: .55, axles: [-2.35, -.05, 2.25], wr: .62, engine: 'rearleft', nose: 1.2,
      tur: { shape: 'ratel', z: -.35, w: 1.55, l: 1.7, h: 0.6 }, gun: { len: 2.1, r: .04, brake: 0, mant: 'flat' }, style: 'ratel' },
  }),
  'Ratel-90': G({
    nat: 'ZA', cat: 'army', col: 1, parent: 'Ratel 20', rank: 3, br: 6.7, type: 'Fire support vehicle', year: 1979, rp: 24000, sl: 52000,
    desc: 'Ratel carrying the Eland 90 mm turret: a fast, rugged tank killer on six wheels.',
    crew: ['Commander', 'Gunner', 'Driver', 'Loader'], mass: 19,
    engine: { name: 'Büssing D 3256 BTXF 6-cyl turbo diesel', hp: 282, rpm: 2200 }, trans: { name: 'ZF 6-speed semi-auto', gears: '6F / 1R' }, fuel: 430,
    vmax: 105, vrev: 30, trav: 24, armor: { h: [20, 10, 8, 8, 8], t: [20, 10, 10, 8] },
    gun: { name: '90 mm GT-2', reload: 4.6, dep: [-8, 15], ammo: [{ t: 'HEAT', n: 'OCC-90 HEAT', pen: 320, c: 44 }, { t: 'HE', n: 'OE-90 HE', pen: 15, c: 25 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'wheeled', L: 7.2, W: 2.52, H: 1.55, clr: .55, axles: [-2.35, -.05, 2.25], wr: .62, engine: 'rearleft', nose: 1.2,
      tur: { shape: 'eland', z: -.35, w: 1.6, l: 1.8, h: 0.62 }, gun: { len: 3.3, r: .065, brake: 1, mant: 'flat' }, style: 'ratel' },
  }),
  'Ratel ZT3': G({
    nat: 'ZA', cat: 'army', col: 1, parent: 'Ratel-90', rank: 3, br: 8.7, type: 'Tank destroyer', year: 1987, rp: 52000, sl: 140000,
    desc: 'Tank hunter with a triple ZT3 Swift laser-guided missile launcher. Keep the crosshair on target.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 19,
    engine: { name: 'Büssing D 3256 BTXF 6-cyl turbo diesel', hp: 282, rpm: 2200 }, trans: { name: 'ZF 6-speed semi-auto', gears: '6F / 1R' }, fuel: 430,
    vmax: 105, vrev: 30, trav: 30, armor: { h: [20, 10, 8, 8, 8], t: [20, 10, 10, 8] },
    gun: { name: 'ZT3 Swift ATGM launcher', reload: 12, dep: [-8, 20], mag: 3, rof: 1, ammo: [{ t: 'ATGM', n: 'ZT3 Swift', pen: 650, c: 12 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'wheeled', L: 7.2, W: 2.52, H: 1.55, clr: .55, axles: [-2.35, -.05, 2.25], wr: .62, engine: 'rearleft', nose: 1.2,
      tur: { shape: 'ratel', z: -.35, w: 1.55, l: 1.7, h: 0.6 }, gun: { len: 0, r: .05, brake: 0 }, style: 'zt3' },
  }),
  'Badger Fire Support': G({
    nat: 'ZA', cat: 'army', col: 1, parent: 'Ratel ZT3', rank: 4, br: 9.3, type: 'Infantry fighting vehicle', year: 2013, rp: 110000, sl: 300000,
    desc: 'Modern 8x8 with a 30 mm GI-30 cannon and modular armor.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 28,
    engine: { name: 'Scania DC13 6-cyl diesel', hp: 550, rpm: 2100 }, trans: { name: 'ZF 7-speed automatic', gears: '7F / 1R' }, fuel: 500,
    vmax: 105, vrev: 32, trav: 50, armor: { h: [30, 20, 12, 10, 10], t: [25, 14, 10, 10] },
    gun: { name: '30 mm GI-30 autocannon', reload: 5.0, dep: [-10, 50], mag: 30, rof: 5, ammo: [{ t: 'AC_AP', n: '30 mm APFSDS-T', pen: 95, c: 200 }, { t: 'AC_HE', n: '30 mm HEI-T', pen: 6, c: 200 }] },
    mg: MG('7.62 mm coaxial machine gun', '7.62 mm', 10, 900, 10, 'coax'),
    m: { kind: 'wheeled', L: 7.7, W: 2.85, H: 1.6, clr: .5, axles: [-2.55, -1.15, .85, 2.25], wr: .62, engine: 'frontright', nose: 1.5,
      tur: { shape: 'badger', z: -.4, w: 1.8, l: 2.1, h: .62 }, gun: { len: 2.6, r: .045, brake: 0, mant: 'box' }, style: 'badger' },
  }),

  'Semel': G({
    nat: 'ZA', cat: 'army', col: 2, rank: 2, br: 5.7, type: 'Medium tank', year: 1974, rp: 12000, sl: 19000,
    desc: 'Early South African Centurion upgrade with a fuel-injected petrol engine. Strong turret, weak rear.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 52,
    engine: { name: 'Continental AVSI-1790 V12 petrol', hp: 810, rpm: 2800 }, trans: { name: 'Merritt-Brown Z51R', gears: '5F / 2R' }, fuel: 1000,
    vmax: 43, vrev: 12, trav: 15, armor: { h: [76, 51, 38, 30, 17], t: [152, 89, 89, 50] },
    gun: { name: 'OQF 20-pounder (84 mm)', reload: 6.0, dep: [-10, 20], ammo: [{ t: 'APDS', n: 'Mk.3 APDS', pen: 290, c: 30 }, { t: 'APCR', n: 'Mk.1 APC', pen: 200, c: 14 }, { t: 'HE', n: 'Mk.1 HE', pen: 15, c: 20 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 7.6, W: 3.39, H: 1.12, clr: .48, rw: 6, wr: .3, sus: 'horstmann', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'centurion', z: .5, w: 2.45, l: 3.2, h: .92 }, gun: { len: 4.6, r: .065, brake: 0, fume: .62, mant: 'box' }, style: 'centurion' },
  }),
  'Olifant Mk1A': G({
    nat: 'ZA', cat: 'army', col: 2, parent: 'Semel', rank: 3, br: 8.0, type: 'Main battle tank', year: 1985, rp: 46000, sl: 130000,
    desc: 'The Border War main battle tank: a Centurion hull rebuilt with a diesel engine and a 105 mm GT-3.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 56,
    engine: { name: 'Continental AVDS-1790 V12 diesel', hp: 750, rpm: 2400 }, trans: { name: 'Allison CD-850-6', gears: '2F / 1R automatic' }, fuel: 1000,
    vmax: 45, vrev: 13, trav: 18, armor: { h: [76, 51, 38, 30, 17], t: [152, 89, 76, 50] },
    gun: { name: '105 mm GT-3 (L7 type)', reload: 6.0, dep: [-10, 20], ammo: [{ t: 'APDS', n: 'L52 APDS', pen: 330, c: 32 }, { t: 'HEAT', n: 'M456 HEAT', pen: 400, c: 12 }, { t: 'HESH', n: 'L35 HESH', pen: 127, c: 10 }] },
    mg: MG('7.62 mm FN MAG coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 7.8, W: 3.39, H: 1.12, clr: .48, rw: 6, wr: .3, sus: 'horstmann', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'centurion', z: .5, w: 2.5, l: 3.25, h: .94 }, gun: { len: 5.0, r: .07, brake: 0, fume: .6, sleeve: 1, mant: 'box' }, style: 'centurion' },
  }),
  'Olifant Mk1B': G({
    nat: 'ZA', cat: 'army', col: 2, parent: 'Olifant Mk1A', rank: 4, br: 9.3, type: 'Main battle tank', year: 1991, rp: 90000, sl: 240000,
    desc: 'Rebuilt hull with torsion bar suspension, spaced glacis armor and a more angular turret.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 58,
    engine: { name: 'Teledyne AVDS-1790 V12 diesel', hp: 950, rpm: 2400 }, trans: { name: 'Allison CD-850-6', gears: '2F / 1R automatic' }, fuel: 1240,
    vmax: 58, vrev: 14, trav: 22, armor: { h: [118, 60, 38, 30, 40], t: [210, 95, 76, 50] },
    gun: { name: '105 mm GT-3', reload: 5.6, dep: [-10, 20], ammo: [{ t: 'APFSDS', n: 'M9 APFSDS-T', pen: 440, c: 32 }, { t: 'HEAT', n: 'M100 HEAT', pen: 400, c: 12 }, { t: 'HE', n: 'HE-T', pen: 20, c: 10 }] },
    mg: MG('7.62 mm FN MAG coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 8.0, W: 3.42, H: 1.12, clr: .48, rw: 6, wr: .36, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'olifantB', z: .5, w: 2.6, l: 3.5, h: .9 }, gun: { len: 5.2, r: .072, brake: 0, fume: .6, sleeve: 1, mant: 'box' }, style: 'olifantB' },
  }),
  'Olifant Mk2': G({
    nat: 'ZA', cat: 'army', col: 2, parent: 'Olifant Mk1B', rank: 4, br: 10.3, type: 'Main battle tank', year: 2007, rp: 150000, sl: 420000,
    desc: 'Latest Olifant: modular add-on turret armor, a digital fire-control system and the GT-8 gun.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 60,
    engine: { name: 'V12 diesel', hp: 1040, rpm: 2400 }, trans: { name: 'Allison CD-850-6A', gears: '2F / 1R automatic' }, fuel: 1240,
    vmax: 58, vrev: 15, trav: 26, armor: { h: [150, 60, 38, 30, 40], t: [300, 110, 80, 50] },
    gun: { name: '105 mm GT-8', reload: 5.2, dep: [-10, 20], ammo: [{ t: 'APFSDS', n: 'M9A1 APFSDS-T', pen: 520, c: 28 }, { t: 'HEAT', n: 'M100 HEAT', pen: 400, c: 10 }, { t: 'HE', n: 'HE-T', pen: 20, c: 10 }] },
    mg: MG('7.62 mm FN MAG coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 8.0, W: 3.42, H: 1.12, clr: .48, rw: 6, wr: .36, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'olifant2', z: .5, w: 2.75, l: 3.7, h: .92 }, gun: { len: 5.2, r: .075, brake: 0, fume: .6, sleeve: 1, mant: 'box' }, style: 'olifant2' },
  }),

  'Rooivalk': G({
    nat: 'ZA', cat: 'heli', col: 0, parent: 'Oryx', rank: 4, br: 10.0, type: 'Attack helicopter', year: 1999, rp: 120000, sl: 360000, heli: 1,
    desc: 'Denel AH-2 Rooivalk. Fly it from an Army or Aviation preset: chin-mounted 20 mm cannon and Mokopa anti-tank missiles.',
    crew: ['Pilot', 'Gunner'], mass: 8.75,
    engine: { name: '2× Turbomeca Makila 1K2 turboshaft', hp: 3800, rpm: 0 }, trans: { name: 'Main rotor gearbox', gears: '—' }, fuel: 1854,
    vmax: 309, vrev: 60, trav: 90, armor: { h: [12, 10, 8, 8, 10], t: [8, 8, 8, 8] },
    gun: { name: '20 mm F2 cannon (chin turret)', reload: 3, dep: [-60, 15], mag: 100, rof: 12, ammo: [{ t: 'AC_AP', n: '20 mm APDS-T', pen: 55, c: 350 }, { t: 'AC_HE', n: '20 mm HEI-T', pen: 4, c: 350 }] },
    sec: { name: 'Mokopa ZT-6 ATGM', t: 'ATGM', pen: 1350, c: 8, reload: 2.5 },
    m: { kind: 'heli', hy: 1.45, sx: .72, sy: 1.3, prof: [[0, 7.6], [.35, 7.2], [.65, 6.2], [.75, 4.5], [.8, 1.5], [.7, -1.2], [.45, -3], [.25, -6], [.18, -8.5], [0, -8.7]],
      cockpits: [[4.9, .66, 1.5, .48, .5], [3.2, .9, 1.6, .48, .5]], nacelles: [[.72, .9, -.2, 2.2, .38]], rotor: { y: 2.1, z: .4, r: 7.0, n: 4 }, tail: { z: -8.7, y: 1.6, r: .65, n: 5, side: 1 },
      fin: [-7.6, -8.6, -8.4, -9.2, .2, 2.2], stab: [3.0, .7, -7.8, .35], wings: { span: 2.2, z: -.2, y: .1, pods: 'atgm' }, gear: 'wheels', gun: { type: 'chin', z: 5.9, y: -.75, len: 1.6 }, livery: 'olive' },
  }),

  // ───────────────────────── South Africa · Aviation ─────────────────────────
  'Impala Mk I': G({
    nat: 'ZA', cat: 'air', col: 0, rank: 3, br: 7.3, type: 'Jet trainer / light attack', year: 1966, rp: 0, sl: 0, plane: 1,
    desc: 'Atlas Impala Mk I (licence-built Aermacchi MB-326M) in the Silver Falcons orange-and-blue display scheme. Gun pods and SNEB rockets.',
    crew: ['Pilot', 'Instructor'], mass: 5.2,
    engine: { name: 'Rolls-Royce Viper 22-1 turbojet', hp: 0, thrust: 11.1, rpm: 13800 }, trans: { name: '—', gears: '—' }, fuel: 1660,
    vmax: 806, vrev: 0, vstall: 170, trav: 0, armor: { h: [6, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: 'No separate cannon', reload: 0, dep: [-90, 90], ammo: [] },
    sec: { name: '68 mm SNEB rockets', t: 'ROCKET', pen: 400, c: 12, reload: .25 },
    mg: MG('2× 7.62 mm Browning machine guns', '7.62 mm', 12, 700, 20, 'paired'),
    m: { kind: 'plane', len: 10.7, r: .72, hs: 1.05, nose: 'solid', noseL: .3, tailR: .3, canopy: [2.4, 1.65, .55, .48], seats: [3.0, 1.9],
      wing: { z: 1.6, cr: 2.2, ct: .9, span: 10.6, sweep: .35, y: -.32, dih: 3, th: .12, tank: .3 }, fin: { z: -3.6, cr: 1.7, ct: .8, h: 1.7, sweep: 1.3 }, stab: { z: -4.7, cr: .6, ct: .6, span: 4.0, y: .34 },
      intake: 'root', gear: 'tri', livery: 'falcons', pods: 1 },
  }),

  // ───────────────────────── USSR · Army ─────────────────────────
  'BRDM-2': G({
    nat: 'USSR', cat: 'army', col: 0, rank: 1, br: 5.7, type: 'Armoured car', year: 1962, rp: 0, sl: 0,
    desc: 'Amphibious 4x4 scout with a 14.5 mm KPVT heavy machine gun.',
    crew: ['Commander', 'Gunner', 'Driver', 'Radio operator'], mass: 7,
    engine: { name: 'GAZ-41 V8 petrol', hp: 140, rpm: 3400 }, trans: { name: '4-speed manual', gears: '4F / 1R' }, fuel: 290,
    vmax: 95, vrev: 20, trav: 30, armor: { h: [10, 7, 7, 7, 2], t: [7, 7, 7, 7] },
    gun: { name: '14.5 mm KPVT heavy machine gun', reload: 0, dep: [-5, 30], ammo: [] },
    mg: MG('14.5 mm KPVT heavy machine gun', '14.5 mm', 32, 500, 10, 'main'),
    m: { kind: 'wheeled', L: 5.75, W: 2.35, H: 1.1, clr: .43, axles: [-1.45, 1.55], wr: .55, engine: 'rear', nose: 1.0,
      tur: { shape: 'cone', z: .25, w: 1.2, l: 1.2, h: .52 }, gun: { len: 1.9, r: .032, brake: 0, mant: 'none' }, style: 'brdm' },
  }),
  'PT-76': G({
    nat: 'USSR', cat: 'army', col: 0, parent: 'BRDM-2', rank: 2, br: 5.7, type: 'Light tank', year: 1951, rp: 9000, sl: 14000,
    desc: 'Amphibious light tank with very thin armor and a 76 mm gun.',
    crew: ['Commander', 'Loader', 'Driver'], mass: 14.6,
    engine: { name: 'V-6 6-cyl diesel', hp: 240, rpm: 1800 }, trans: { name: 'Manual', gears: '5F / 1R' }, fuel: 250,
    vmax: 44, vrev: 10, trav: 20, armor: { h: [11, 14, 7, 7, 7], t: [17, 16, 11, 8] },
    gun: { name: '76 mm D-56T', reload: 6.0, dep: [-4, 30], ammo: [{ t: 'APHE', n: 'BR-354', pen: 90, c: 24 }, { t: 'HEAT', n: 'BK-354', pen: 270, c: 8 }, { t: 'HE', n: 'OF-350', pen: 10, c: 8 }] },
    mg: MG('7.62 mm SGMT coaxial MG', '7.62 mm', 10, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 6.9, W: 3.14, H: 1.15, clr: .37, rw: 6, wr: .35, sus: 'pt', spr: 'rear', rr: 0, sr: .3, engine: 'rear',
      tur: { shape: 'pt76', z: .68, w: 2.22, l: 2.28, h: .48 }, gun: { len: 3.3, r: .055, brake: 2, fume: .7, mant: 'none' }, style: 'pt76' },
  }),
  'BMP-1': G({
    nat: 'USSR', cat: 'army', col: 0, parent: 'PT-76', rank: 3, br: 7.7, type: 'Infantry fighting vehicle', year: 1966, rp: 30000, sl: 70000,
    desc: 'The first true IFV: 73 mm Grom low-pressure gun and Malyutka missiles.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 13.3,
    engine: { name: 'UTD-20 6-cyl diesel', hp: 300, rpm: 2600 }, trans: { name: 'Manual', gears: '5F / 1R' }, fuel: 460,
    vmax: 65, vrev: 12, trav: 30, armor: { h: [19, 16, 16, 6, 12], t: [23, 19, 13, 6] },
    gun: { name: '73 mm 2A28 Grom', reload: 6.5, dep: [-4, 33], ammo: [{ t: 'HEAT', n: 'PG-15V', pen: 335, c: 30 }, { t: 'HE', n: 'OG-15V', pen: 10, c: 10 }] },
    sec: { name: '9M14 Malyutka ATGM', t: 'ATGM', pen: 400, c: 4, reload: 25 },
    mg: MG('7.62 mm PKT coaxial MG', '7.62 mm', 12, 2000, 12, 'coax'),
    m: { kind: 'tracked', L: 6.74, W: 2.94, H: 1.05, clr: .39, rw: 6, wr: .33, sus: 'pt', spr: 'front', rr: 3, sr: .28, engine: 'frontright',
      tur: { shape: 'cone', z: .25, w: 1.75, l: 1.75, h: .55 }, gun: { len: 1.5, r: .055, brake: 0, mant: 'none' }, style: 'bmp' },
  }),
  'T-34-85': G({
    nat: 'USSR', cat: 'army', col: 1, parent: 'T-26', rank: 2, br: 5.7, type: 'Medium tank', year: 1944, rp: 11000, sl: 16000,
    desc: 'Sloped armor legend with an 85 mm gun. Many still served in African wars.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver', 'Machine gunner'], mass: 32,
    engine: { name: 'V-2-34 V12 diesel', hp: 500, rpm: 1800 }, trans: { name: '5-speed manual', gears: '5F / 1R' }, fuel: 810,
    vmax: 54, vrev: 10, trav: 22, armor: { h: [45, 45, 45, 20, 20], t: [90, 75, 52, 20] },
    gun: { name: '85 mm ZiS-S-53', reload: 7.5, dep: [-5, 22], ammo: [{ t: 'APHE', n: 'BR-365', pen: 145, c: 36 }, { t: 'APCR', n: 'BR-365P', pen: 190, c: 8 }, { t: 'HE', n: 'O-365K', pen: 12, c: 12 }] },
    mg: MG('7.62 mm DT coaxial MG', '7.62 mm', 10, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 6.1, W: 3.0, H: 1.05, clr: .4, rw: 5, wr: .41, sus: 'christie', spr: 'rear', rr: 0, sr: .34, engine: 'rear',
      tur: { shape: 't34', z: .5, w: 2.15, l: 2.55, h: .78 }, gun: { len: 4.1, r: .06, brake: 0, mant: 'round' }, style: 't34' },
  }),
  'T-54': G({
    nat: 'USSR', cat: 'army', col: 1, parent: 'T-34-85', rank: 3, br: 8.0, type: 'Medium tank', year: 1951, rp: 44000, sl: 125000,
    desc: 'Low dome-turreted main battle tank with a 100 mm D-10T. Thick, well-sloped front.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 36,
    engine: { name: 'V-54 V12 diesel', hp: 520, rpm: 2000 }, trans: { name: '5-speed manual', gears: '5F / 1R' }, fuel: 812,
    vmax: 50, vrev: 10, trav: 20, armor: { h: [100, 80, 45, 30, 20], t: [200, 150, 65, 30] },
    gun: { name: '100 mm D-10T', reload: 8.0, dep: [-5, 18], ammo: [{ t: 'APHE', n: 'BR-412D', pen: 220, c: 20 }, { t: 'HEAT', n: 'BK-5M', pen: 380, c: 8 }, { t: 'HE', n: 'OF-412', pen: 20, c: 6 }] },
    mg: MG('7.62 mm SGMT coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 6.2, W: 3.27, H: 1.05, clr: .42, rw: 5, wr: .41, sus: 'torsion', spr: 'rear', rr: 0, sr: .32, gaps: [1.5, 1, 1, 1], engine: 'rear',
      tur: { shape: 'dome', z: .75, w: 2.45, l: 2.55, h: .82 }, gun: { len: 5.0, r: .07, brake: 0, fume: .92, mant: 'none' }, style: 't54' },
  }),
  // ───────────────────────── South Africa · new army vehicles ─────────────────────────
  'Sherman Firefly': G({
    nat: 'UK', cat: 'army', col: 0, rank: 1, br: 4.7, type: 'Medium tank', year: 1944, rp: 0, sl: 0,
    desc: 'British Sherman VC conversion carrying the 17-pounder, the only Allied tank gun of 1944 that could reliably defeat Tigers and Panthers from the front. Hard-hitting gun, tall and lightly armored hull.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 34.8,
    engine: { name: 'Chrysler A57 Multibank 30-cyl petrol', hp: 425, rpm: 2850 }, trans: { name: 'Synchromesh 5-speed', gears: '5F / 1R' }, fuel: 606,
    vmax: 40, vrev: 6, trav: 15, armor: { h: [51, 38, 38, 19, 13], t: [76, 51, 51, 25] },
    gun: { name: 'OQF 17-pounder (76 mm)', reload: 7.0, dep: [-5, 20], ammo: [{ t: 'APHE', n: 'Shot Mk.8 APCBC', pen: 163, c: 36 }, { t: 'APDS', n: 'Shot SV Mk.1 APDS', pen: 231, c: 6 }, { t: 'HE', n: 'Mk.1 HE', pen: 10, c: 8 }] },
    mg: MG('7.92 mm Besa coaxial MG', '7.92 mm', 12, 900, 10, 'coax'),
    m: { kind: 'tracked', L: 5.9, W: 2.62, H: 1.32, clr: .42, rw: 6, wr: .26, sus: 'vvss', spr: 'front', rr: 0, sr: .3, engine: 'rear', transFront: 1,
      tur: { shape: 'sherman', z: .1, w: 1.8, l: 2.2, h: .78 }, gun: { len: 4.2, r: .05, brake: 1, mant: 'flat' }, style: 'sherman' },
  }),
  'Comet I': G({
    nat: 'UK', cat: 'army', col: 0, parent: 'Sherman Firefly', rank: 2, br: 5.7, type: 'Medium tank', year: 1945, rp: 9000, sl: 13000,
    desc: 'Late-war British cruiser tank: Rolls-Royce Meteor engine, Christie suspension and the accurate 77 mm HV gun.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver', 'Machine gunner'], mass: 33.5,
    engine: { name: 'Rolls-Royce Meteor V12 petrol', hp: 600, rpm: 2550 }, trans: { name: 'Merritt-Brown Z5', gears: '5F / 2R' }, fuel: 527,
    vmax: 51, vrev: 8, trav: 16, armor: { h: [76, 43, 32, 25, 14], t: [102, 64, 57, 25] },
    gun: { name: 'OQF 77 mm HV', reload: 6.5, dep: [-12, 20], ammo: [{ t: 'APHE', n: 'Shot Mk.8 APCBC', pen: 170, c: 30 }, { t: 'APDS', n: 'Shot SV Mk.1 APDS', pen: 238, c: 11 }, { t: 'HE', n: 'Shell Mk.1 HE', pen: 10, c: 20 }] },
    mg: MG('7.92 mm Besa coaxial MG', '7.92 mm', 12, 900, 10, 'coax'),
    m: { kind: 'tracked', L: 6.55, W: 3.05, H: 1.18, clr: .46, rw: 5, wr: .41, sus: 'christie', spr: 'rear', rr: 4, sr: .33, engine: 'rear', skirt: 'upper',
      tur: { shape: 'comet', z: .3, w: 2.05, l: 2.55, h: .78 }, gun: { len: 4.0, r: .052, brake: 0, mant: 'flat' }, style: 'comet' },
  }),
  'TTD': G({
    nat: 'ZA', cat: 'army', col: 2, parent: 'Olifant Mk1B', rank: 5, br: 10.8, type: 'Main battle tank prototype', year: 1995, rp: 210000, sl: 560000,
    desc: 'Tank Technology Demonstrator: the South African prototype for an all-new MBT, with a low composite turret, hydropneumatic suspension and a 1,200 hp diesel.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 58,
    engine: { name: 'Twin-turbo intercooled V-8 diesel', hp: 1234, rpm: 2100 }, trans: { name: 'Automatic gearbox', gears: '4F / 2R' }, fuel: 1300,
    vmax: 68, vrev: 22, trav: 40, armor: { h: [220, 70, 40, 30, 40], t: [420, 140, 80, 60] },
    gun: { name: '105 mm GT-8 (stabilised)', reload: 5.0, dep: [-9, 20], ammo: [{ t: 'APFSDS', n: 'M9A1 APFSDS-T', pen: 520, c: 26 }, { t: 'HEAT', n: 'M100 HEAT', pen: 400, c: 10 }, { t: 'HE', n: 'HE-T', pen: 20, c: 8 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 7.75, W: 3.45, H: 1.05, clr: .5, rw: 6, wr: .37, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'ttd', z: .3, w: 2.8, l: 3.9, h: .72 }, gun: { len: 5.3, r: .075, brake: 0, fume: .6, sleeve: 1, mant: 'none' }, style: 'ttd' },
  }),

  // ───────────────────────── South Africa · fictional arcade prototypes ─────────────────────────
  'Bosvark AA': G({
    nat: 'ZA', cat: 'army', col: 3, rank: 3, br: 6.7, type: 'Self-propelled AA gun', year: 1991, rp: 36000, sl: 82000,
    desc: 'South African SPAA game vehicle on a six-wheel truck chassis, with a front cab, a low rear flatbed, and an open-top cargo compartment on the driver-side front section of the bed.',
    crew: ['Commander', 'Gunner', 'Driver', 'Radio operator'], mass: 23,
    engine: { name: 'Bosvark V8 diesel (game unit)', hp: 620, rpm: 2200 }, trans: { name: 'Automatic gearbox', gears: '6F / 1R' }, fuel: 620,
    vmax: 68, vrev: 18, trav: 70, armor: { h: [55, 35, 25, 18, 15], t: [35, 28, 22, 18] },
    gun: { name: 'Twin-barrel AA battery', reload: 5.0, dep: [-8, 85], mag: 50, rof: 22, ammo: [{ t: 'AC_AP', n: 'Arcade AA AP belt', pen: 42, c: 900 }, { t: 'AC_HE', n: 'Arcade AA HE belt', pen: 6, c: 1000 }] },
    m: { kind: 'wheeled', L: 7.55, W: 2.55, H: 1.90, clr: .46, axles: [-2.25, -1.15, 2.35], wr: .61, engine: 'front', nose: 1.25,
      tur: { shape: 'bosvarkAA', x: -.34, z: .38, w: 1.1, l: 1.25, h: .36 }, gun: { len: 2.0, r: .022, brake: 0, dual: 1, mant: 'none' }, style: 'bosvark' },
  }),

  // ───────────────────────── South Africa · helicopters ─────────────────────────
  'Alouette III': G({
    nat: 'FR', cat: 'heli', col: 0, rank: 2, br: 6.0, type: 'Utility helicopter', year: 1962, rp: 0, sl: 22000, heli: 1,
    desc: 'Sud Aviation Alouette III "gunship" with a 20 mm cannon firing from the side door. Light, nimble and very thinly protected.',
    crew: ['Pilot', 'Gunner'], mass: 2.2,
    engine: { name: 'Turbomeca Artouste IIIB turboshaft', hp: 570, rpm: 0 }, trans: { name: 'Main rotor gearbox', gears: '—' }, fuel: 573,
    vmax: 210, vrev: 40, trav: 60, armor: { h: [4, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '20 mm MG 151 (door gun)', reload: 4, dep: [-50, 12], mag: 100, rof: 11, ammo: [{ t: 'AC_HE', n: '20 mm HEI', pen: 6, c: 300 }, { t: 'AC_AP', n: '20 mm AP-T', pen: 28, c: 200 }] },
    m: { kind: 'heli', hy: 1.25, sx: .78, sy: .9, prof: [[0, 2.1], [.55, 1.95], [.85, 1.3], [.92, .2], [.85, -.9], [.4, -1.5], [.2, -1.8], [0, -1.9]],
      cockpits: [[1.25, .1, 1.9, .82, .95]], boom: [-1.7, -6.6, .2, .12, .25], nacelles: [], engineTop: [-.9, .85, 1.3, .3], rotor: { y: 1.95, z: .1, r: 5.5, n: 3 }, tail: { z: -6.7, y: .55, r: .95, n: 3, side: -1 },
      fin: [-6.0, -6.8, -6.5, -7.1, .2, 1.1], stab: [1.2, .35, -5.6, .3], wings: null, gear: 'wheels', gun: { type: 'door', z: .4, y: -.15, x: .8, len: 1.4 }, livery: 'olive' },
  }),
  'Oryx': G({
    nat: 'ZA', cat: 'heli', col: 0, rank: 3, br: 7.7, type: 'Transport helicopter', year: 1988, rp: 0, sl: 95000, heli: 1,
    desc: 'Atlas Oryx, the South African rebuild of the Puma with Makila engines. Fast and tough, with 7.62 mm door guns and 68 mm rocket pods.',
    crew: ['Pilot', 'Co-pilot', 'Gunner'], mass: 7.4,
    engine: { name: '2× Turbomeca Makila 1A1 turboshaft', hp: 3760, rpm: 0 }, trans: { name: 'Main rotor gearbox', gears: '—' }, fuel: 1550,
    vmax: 290, vrev: 50, trav: 60, armor: { h: [8, 6, 6, 6, 8], t: [6, 6, 6, 6] },
    gun: { name: 'No separate cannon', reload: 0, dep: [-50, 12], ammo: [] },
    sec: { name: '68 mm SNEB rockets', t: 'ROCKET', pen: 400, c: 18, reload: .3 },
    mg: MG('2× 7.62 mm Browning door machine guns', '7.62 mm', 12, 2000, 18, 'paired'),
    m: { kind: 'heli', hy: 1.55, sx: 1.0, sy: 1.0, prof: [[0, 4.6], [.6, 4.4], [.95, 3.6], [1.05, 2.2], [1.05, -1.6], [.8, -2.8], [.4, -4.2], [.28, -6.8], [0, -7.1]],
      cockpits: [[3.85, .45, 1.1, .92, .6]], nacelles: [[.45, 1.15, .6, 2.2, .34]], rotor: { y: 1.85, z: .6, r: 7.5, n: 4 }, tail: { z: -7.0, y: 1.6, r: 1.5, n: 5, side: 1 },
      fin: [-6.1, -7.1, -6.8, -7.5, .3, 2.0], stab: [1.6, .55, -6.4, .5, 1], wings: { span: 1.3, z: -.3, y: -.55, pods: 'rocket' }, gear: 'wheels', gun: { type: 'door', z: .9, y: .1, x: 1.05, len: 1.0 }, livery: 'olive' },
  }),

  // ───────────────────────── South Africa · aviation ─────────────────────────
  'Spitfire LF Mk IXe': G({
    nat: 'UK', cat: 'air', col: 0, rank: 1, br: 4.3, type: 'Fighter', year: 1944, rp: 0, sl: 0, plane: 1,
    desc: 'Low-altitude Spitfire IX of the RAF: elliptical wing, Merlin 66 and two 20 mm Hispanos.',
    crew: ['Pilot'], mass: 3.4,
    engine: { name: 'Rolls-Royce Merlin 66 V12', hp: 1720, thrust: 0, rpm: 3000 }, trans: { name: '—', gears: '—' }, fuel: 386,
    vmax: 650, vrev: 0, vstall: 150, trav: 0, armor: { h: [6, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '2× 20 mm Hispano Mk II', reload: 0, dep: [-90, 90], rof: 16, ammo: [{ t: 'AC_HE', n: '20 mm HEI / AP belt', pen: 22, c: 240 }] },
    mg: MG('2× 12.7 mm M2 Browning machine guns', '12.7 mm', 20, 500, 16, 'paired'),
    m: { kind: 'plane', len: 9.1, r: .55, hs: 1.25, nose: 'prop', noseL: .3, tailR: .2, canopy: [.3, 1.2, .42, .36], seats: [.3],
      wing: { z: 2.1, cr: 2.5, ct: .7, span: 11.2, sweep: .5, y: -.4, dih: 6, th: .18, ell: 1 }, fin: { z: -3.5, cr: 1.1, ct: .5, h: 1.4, sweep: .5, round: 1 }, stab: { z: -3.6, cr: 1.0, ct: .4, span: 3.3, y: .15 },
      prop: { r: 1.6, n: 4 }, gear: 'tail', rads: 1, livery: { a: 0x5f6448, b: 0x8a7350, pat: 1, roundel: 'raf', code: 'ZX-K' } },
  }),
  'P-51D Mustang': G({
    nat: 'USA', cat: 'air', col: 0, rank: 2, br: 5.0, type: 'Fighter-bomber', year: 1944, rp: 0, sl: 0, plane: 1,
    desc: 'The classic USAAF escort fighter: Packard Merlin, enormous range, six .50 cal machine guns and HVAR rockets.',
    crew: ['Pilot'], mass: 4.6,
    engine: { name: 'Packard V-1650-7 Merlin V12', hp: 1490, thrust: 0, rpm: 3000 }, trans: { name: '—', gears: '—' }, fuel: 1000,
    vmax: 703, vrev: 0, vstall: 165, trav: 0, armor: { h: [8, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: 'No separate cannon', reload: 0, dep: [-90, 90], ammo: [] },
    sec: { name: '5 in HVAR rockets', t: 'ROCKET', pen: 90, c: 6, reload: .4 },
    mg: MG('6× 12.7 mm Browning M2 machine guns', '12.7 mm', 24, 1880, 20, 'paired'),
    m: { kind: 'plane', len: 9.8, r: .58, hs: 1.3, nose: 'prop', noseL: .32, tailR: .2, canopy: [.4, 1.5, .5, .36], seats: [.4], bubble: 1,
      wing: { z: 1.9, cr: 2.6, ct: 1.0, span: 11.3, sweep: .2, y: -.45, dih: 5, th: .2 }, fin: { z: -3.6, cr: 1.4, ct: .55, h: 1.45, sweep: .9 }, stab: { z: -3.8, cr: 1.1, ct: .5, span: 4.1, y: .12 },
      prop: { r: 1.7, n: 4 }, gear: 'tail', scoop: 1, livery: { a: 0xc7ccd1, b: 0xaeb4ba, metal: 1, roundel: 'usaf', code: '44-14', nose: 0xf2c200 } },
  }),
  'Impala Mk II': G({
    nat: 'ZA', cat: 'air', col: 0, parent: 'Impala Mk I', rank: 3, br: 7.7, type: 'Light attack', year: 1974, rp: 30000, sl: 70000, plane: 1,
    desc: 'Single-seat Atlas Impala Mk II (MB-326K) with two 30 mm DEFA cannons. A nimble ground-attack jet of the Border War.',
    crew: ['Pilot'], mass: 5.9,
    engine: { name: 'Rolls-Royce Viper 540 turbojet', hp: 0, thrust: 15.2, rpm: 13800 }, trans: { name: '—', gears: '—' }, fuel: 1660,
    vmax: 890, vrev: 0, vstall: 175, trav: 0, armor: { h: [8, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '2× 30 mm DEFA 553', reload: 0, dep: [-90, 90], rof: 14, ammo: [{ t: 'AC_AP', n: '30 mm OPIT AP', pen: 45, c: 250 }, { t: 'AC_HE', n: '30 mm HEI', pen: 8, c: 150 }] },
    sec: { name: '68 mm SNEB rockets', t: 'ROCKET', pen: 400, c: 24, reload: .22 },
    m: { kind: 'plane', len: 10.7, r: .72, hs: 1.05, nose: 'solid', noseL: .3, tailR: .3, canopy: [2.7, 1.1, .5, .46], seats: [2.7],
      wing: { z: 1.6, cr: 2.2, ct: .9, span: 10.6, sweep: .35, y: -.32, dih: 3, th: .12, tank: .3 }, fin: { z: -3.6, cr: 1.7, ct: .8, h: 1.7, sweep: 1.3 }, stab: { z: -4.7, cr: .6, ct: .6, span: 4.0, y: .34 },
      intake: 'root', gear: 'tri', pods: 1, livery: { a: 0x6b6a45, b: 0x8a6e48, pat: 1, under: 0x9fb0b8, roundel: 'saaf', code: '1001' } },
  }),
  'F-86F Sabre': G({
    nat: 'USA', cat: 'air', col: 0, parent: 'P-51D Mustang', rank: 4, br: 8.7, type: 'Jet fighter', year: 1953, rp: 70000, sl: 190000, plane: 1,
    desc: 'The USAF swept-wing Sabre that fought the MiG-15 over Korea. Six .50 cal guns and rockets for strafing runs.',
    crew: ['Pilot'], mass: 6.9,
    engine: { name: 'General Electric J47-GE-27 turbojet', hp: 0, thrust: 26.3, rpm: 7950 }, trans: { name: '—', gears: '—' }, fuel: 1650,
    vmax: 1100, vrev: 0, vstall: 200, trav: 0, armor: { h: [10, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: 'No separate cannon', reload: 0, dep: [-90, 90], ammo: [] },
    sec: { name: '5 in HVAR rockets', t: 'ROCKET', pen: 90, c: 8, reload: .35 },
    mg: MG('6× 12.7 mm Browning M3 machine guns', '12.7 mm', 25, 1800, 24, 'paired'),
    m: { kind: 'plane', len: 11.4, r: .72, hs: 1.12, nose: 'intake', noseL: .25, tailR: .4, canopy: [2.4, 1.6, .55, .45], seats: [2.4], bubble: 1,
      wing: { z: .8, cr: 3.2, ct: 1.3, span: 11.3, sweep: 3.0, y: -.42, dih: 3, th: .14 }, fin: { z: -3.6, cr: 2.2, ct: .8, h: 2.1, sweep: 1.8 }, stab: { z: -4.6, cr: 1.2, ct: .5, span: 3.9, y: .35, sweep: 1.0 },
      gear: 'tri', livery: { a: 0xc7ccd1, b: 0xaeb4ba, metal: 1, roundel: 'usaf', code: 'FU-601', nose: 0xf2c200 } },
  }),
  'Mirage F1C': G({
    nat: 'FR', cat: 'air', col: 0, parent: 'Mystère IV A', rank: 5, br: 10.3, type: 'Multirole fighter', year: 1973, rp: 140000, sl: 400000, plane: 1,
    desc: 'Dassault Mirage F1C of the Armée de l\'Air: high swept wing, Atar afterburner and two 30 mm DEFA cannons.',
    crew: ['Pilot'], mass: 10.9,
    engine: { name: 'SNECMA Atar 9K-50 turbojet (afterburner)', hp: 0, thrust: 70.6, rpm: 8400 }, trans: { name: '—', gears: '—' }, fuel: 4300,
    vmax: 1450, vrev: 0, vstall: 240, trav: 0, armor: { h: [10, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '2× 30 mm DEFA 553', reload: 0, dep: [-90, 90], rof: 16, ammo: [{ t: 'AC_AP', n: '30 mm OPIT AP', pen: 45, c: 270 }, { t: 'AC_HE', n: '30 mm HEI', pen: 8, c: 150 }] },
    sec: { name: '68 mm SNEB rockets', t: 'ROCKET', pen: 400, c: 36, reload: .2 },
    m: { kind: 'plane', len: 15.3, r: .78, hs: 1.1, nose: 'cone', noseL: .3, tailR: .55, canopy: [4.1, 1.7, .55, .45], seats: [4.1],
      wing: { z: .7, cr: 3.6, ct: 1.1, span: 8.4, sweep: 2.6, y: .45, dih: -4, th: .12 }, fin: { z: -3.8, cr: 3.0, ct: 1.0, h: 2.3, sweep: 2.0 }, stab: { z: -5.3, cr: 1.5, ct: .6, span: 4.6, y: .0, sweep: 1.0 },
      intake: 'side', gear: 'tri', livery: { a: 0x8f8a6a, b: 0x6b6648, pat: 1, under: 0x9fb0b8, roundel: 'fr', code: '12-YA' } },
  }),
  'Cheetah C': G({
    nat: 'ZA', cat: 'air', col: 0, parent: 'Impala Mk II', rank: 5, br: 11.0, type: 'Fighter', year: 1993, rp: 200000, sl: 560000, plane: 1,
    desc: 'Atlas Cheetah C: a deep rebuild of the Mirage III delta with canards, a new nose and modern avionics.',
    crew: ['Pilot'], mass: 13.7,
    engine: { name: 'SNECMA Atar 9K-50C-11 turbojet (afterburner)', hp: 0, thrust: 70.6, rpm: 8400 }, trans: { name: '—', gears: '—' }, fuel: 3300,
    vmax: 1400, vrev: 0, vstall: 230, trav: 0, armor: { h: [10, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '2× 30 mm DEFA 552', reload: 0, dep: [-90, 90], rof: 16, ammo: [{ t: 'AC_AP', n: '30 mm OPIT AP', pen: 45, c: 250 }, { t: 'AC_HE', n: '30 mm HEI', pen: 8, c: 125 }] },
    sec: { name: '68 mm SNEB rockets', t: 'ROCKET', pen: 400, c: 36, reload: .2 },
    m: { kind: 'plane', len: 15.6, r: .78, hs: 1.1, nose: 'cone', noseL: .32, tailR: .55, canopy: [4.0, 1.7, .55, .45], seats: [4.0],
      wing: { z: 1.9, cr: 6.6, ct: .3, span: 8.2, sweep: 5.8, y: -.38, dih: -1, th: .14 }, fin: { z: -3.3, cr: 3.3, ct: 1.0, h: 2.4, sweep: 2.3 }, stab: null,
      canard: { z: 2.4, cr: 1.1, ct: .35, span: 3.2, y: .3, sweep: .8 }, intake: 'side', gear: 'tri', livery: { a: 0x7b8a99, b: 0x5d6b78, pat: 1, roundel: 'saaf', code: '367' } },
  }),

  // ───────────────────────── USSR · new army vehicles ─────────────────────────
  'T-26': G({
    nat: 'USSR', cat: 'army', col: 1, rank: 1, br: 1.0, type: 'Light tank', year: 1933, rp: 0, sl: 0,
    desc: 'The most numerous tank of the 1930s: a licence-built Vickers 6-ton with a 45 mm gun. Paper armor, good gun.',
    crew: ['Commander', 'Loader', 'Driver'], mass: 10.3,
    engine: { name: 'GAZ T-26 4-cyl petrol', hp: 91, rpm: 2200 }, trans: { name: '5-speed manual', gears: '5F / 1R' }, fuel: 290,
    vmax: 31, vrev: 6, trav: 16, armor: { h: [15, 15, 15, 6, 6], t: [15, 15, 15, 10] },
    gun: { name: '45 mm 20-K', reload: 3.8, dep: [-6, 22], ammo: [{ t: 'APHE', n: 'BR-240', pen: 62, c: 100 }, { t: 'HE', n: 'O-240', pen: 5, c: 30 }] },
    mg: MG('7.62 mm DT coaxial machine gun', '7.62 mm', 10, 500, 10, 'coax'),
    m: { kind: 'tracked', L: 4.65, W: 2.44, H: .95, clr: .38, rw: 8, wr: .17, sus: 'leaf', spr: 'front', rr: 4, sr: .26, engine: 'rear', transFront: 1, tw: .3,
      tur: { shape: 't26', z: .05, w: 1.45, l: 1.95, h: .6 }, gun: { len: 2.1, r: .028, brake: 0, mant: 'flat' }, style: 't26' },
  }),
  'IS-2': G({
    nat: 'USSR', cat: 'army', col: 2, parent: 'T-34-85', rank: 3, br: 6.7, type: 'Heavy tank', year: 1944, rp: 30000, sl: 68000,
    desc: 'Breakthrough heavy tank with a 122 mm D-25T. Slow to reload, but every hit is devastating.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 46,
    engine: { name: 'V-2-IS V12 diesel', hp: 520, rpm: 2000 }, trans: { name: '4-speed + range', gears: '8F / 2R' }, fuel: 820,
    vmax: 37, vrev: 7, trav: 13, armor: { h: [120, 90, 60, 30, 20], t: [100, 90, 90, 30] },
    gun: { name: '122 mm D-25T', reload: 18, dep: [-3, 20], ammo: [{ t: 'APHE', n: 'BR-471', pen: 205, c: 20 }, { t: 'HE', n: 'OF-471', pen: 30, c: 8 }] },
    mg: MG('12.7 mm DShK heavy MG', '12.7 mm', 24, 500, 10, 'roof'),
    m: { kind: 'tracked', L: 6.77, W: 3.07, H: 1.2, clr: .42, rw: 6, wr: .3, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear',
      tur: { shape: 'is2', z: .25, w: 2.3, l: 3.05, h: .85 }, gun: { len: 5.7, r: .08, brake: 2, mant: 'round' }, style: 'is2' },
  }),
  'T-55A': G({
    nat: 'USSR', cat: 'army', col: 1, parent: 'T-54', rank: 4, br: 8.3, type: 'Medium tank', year: 1963, rp: 62000, sl: 165000,
    desc: 'T-54 evolution with NBC protection, a stabilised gun and APFSDS. Fought in Angola against the SADF.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 36,
    engine: { name: 'V-55 V12 diesel', hp: 580, rpm: 2000 }, trans: { name: '5-speed manual', gears: '5F / 1R' }, fuel: 960,
    vmax: 50, vrev: 10, trav: 20, armor: { h: [100, 80, 45, 30, 20], t: [205, 150, 65, 30] },
    gun: { name: '100 mm D-10T2S', reload: 7.6, dep: [-5, 18], ammo: [{ t: 'APFSDS', n: '3BM20', pen: 310, c: 16 }, { t: 'HEAT', n: '3BK17', pen: 390, c: 12 }, { t: 'HE', n: 'OF-412', pen: 20, c: 15 }] },
    mg: MG('7.62 mm SGMT coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 6.2, W: 3.27, H: 1.05, clr: .42, rw: 5, wr: .41, sus: 'torsion', spr: 'rear', rr: 0, sr: .32, gaps: [1.5, 1, 1, 1], engine: 'rear',
      tur: { shape: 'dome', z: .75, w: 2.45, l: 2.55, h: .82 }, gun: { len: 5.3, r: .07, brake: 0, fume: .92, mant: 'none' }, style: 't55' },
  }),
  'T-62': G({
    nat: 'USSR', cat: 'army', col: 1, parent: 'T-55A', rank: 4, br: 8.7, type: 'Medium tank', year: 1961, rp: 82000, sl: 215000,
    desc: 'The first tank with a smoothbore gun: the 115 mm U-5TS fires fast APFSDS from a wide, flat dome turret.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 37,
    engine: { name: 'V-55V V12 diesel', hp: 580, rpm: 2000 }, trans: { name: '5-speed manual', gears: '5F / 1R' }, fuel: 960,
    vmax: 50, vrev: 10, trav: 20, armor: { h: [100, 80, 45, 30, 20], t: [214, 153, 65, 40] },
    gun: { name: '115 mm U-5TS', reload: 8.0, dep: [-6, 16], ammo: [{ t: 'APFSDS', n: '3BM21', pen: 330, c: 16 }, { t: 'HEAT', n: '3BK4M', pen: 440, c: 12 }, { t: 'HE', n: '3OF18', pen: 25, c: 12 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 6.63, W: 3.3, H: 1.05, clr: .43, rw: 5, wr: .41, sus: 'torsion', spr: 'rear', rr: 0, sr: .32, gaps: [1, 1, 1.12, 1.3], engine: 'rear',
      tur: { shape: 'dome62', z: .55, w: 2.55, l: 2.65, h: .78 }, gun: { len: 6.1, r: .072, brake: 0, fume: .62, mant: 'none' }, style: 't62' },
  }),
  'T-72A': G({
    nat: 'USSR', cat: 'army', col: 1, parent: 'T-62', rank: 5, br: 9.7, type: 'Main battle tank', year: 1979, rp: 160000, sl: 450000,
    desc: 'Composite glacis, an autoloaded 125 mm 2A46 and a low silhouette. Only three crew, and the ammunition carousel sits under the turret.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 41.5,
    engine: { name: 'V-46-6 V12 diesel', hp: 780, rpm: 2000 }, trans: { name: '7-speed planetary', gears: '7F / 1R' }, fuel: 1200,
    vmax: 60, vrev: 6, trav: 18, armor: { h: [205, 80, 45, 20, 20], t: [380, 200, 80, 45] },
    gun: { name: '125 mm 2A46 (autoloader)', reload: 7.1, dep: [-6, 14], ammo: [{ t: 'APFSDS', n: '3BM15', pen: 420, c: 22 }, { t: 'HEAT', n: '3BK18M', pen: 500, c: 12 }, { t: 'HE', n: '3OF26', pen: 30, c: 10 }] },
    mg: MG('7.62 mm PKT coaxial MG', '7.62 mm', 12, 2000, 12, 'coax'),
    m: { kind: 'tracked', L: 6.95, W: 3.59, H: 1.0, clr: .47, rw: 6, wr: .375, sus: 'torsion', spr: 'rear', rr: 3, sr: .3, engine: 'rear', skirt: 'flaps',
      tur: { shape: 'dome72', z: .45, w: 2.55, l: 2.6, h: .7 }, gun: { len: 6.0, r: .075, brake: 0, fume: .6, sleeve: 1, mant: 'none' }, style: 't72' },
  }),
  'BMP-2': G({
    nat: 'USSR', cat: 'army', col: 0, parent: 'BMP-1', rank: 4, br: 8.7, type: 'Infantry fighting vehicle', year: 1980, rp: 70000, sl: 180000,
    desc: 'Two-man turret with a 30 mm 2A42 autocannon and 9M113 Konkurs anti-tank missiles.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 14.3,
    engine: { name: 'UTD-20 6-cyl diesel', hp: 300, rpm: 2600 }, trans: { name: 'Manual', gears: '5F / 1R' }, fuel: 460,
    vmax: 65, vrev: 12, trav: 36, armor: { h: [19, 16, 16, 6, 12], t: [23, 19, 13, 6] },
    gun: { name: '30 mm 2A42 autocannon', reload: 5.0, dep: [-5, 74], mag: 40, rof: 9, ammo: [{ t: 'AC_AP', n: '3UBR8 APDS', pen: 70, c: 160 }, { t: 'AC_HE', n: '3UOF8 HEI', pen: 5, c: 340 }] },
    sec: { name: '9M113 Konkurs ATGM', t: 'ATGM', pen: 600, c: 4, reload: 16 },
    mg: MG('7.62 mm PKT coaxial MG', '7.62 mm', 12, 2000, 12, 'coax'),
    m: { kind: 'tracked', L: 6.74, W: 3.15, H: 1.05, clr: .39, rw: 6, wr: .33, sus: 'pt', spr: 'front', rr: 3, sr: .28, engine: 'frontright',
      tur: { shape: 'bmp2', z: .15, w: 1.9, l: 1.85, h: .55 }, gun: { len: 3.0, r: .028, brake: 0, mant: 'none' }, style: 'bmp2' },
  }),
  'ZSU-23-4 Shilka': G({
    nat: 'USSR', cat: 'army', col: 0, parent: 'BMP-1', rank: 4, br: 8.0, type: 'Self-propelled AA gun', year: 1965, rp: 58000, sl: 150000,
    desc: 'Radar-directed quad 23 mm anti-aircraft gun. Shreds helicopters and light vehicles, but the armor stops only bullets.',
    crew: ['Commander', 'Gunner', 'Driver', 'Radio operator'], mass: 19,
    engine: { name: 'V-6R 6-cyl diesel', hp: 280, rpm: 1800 }, trans: { name: 'Manual', gears: '5F / 1R' }, fuel: 515,
    vmax: 50, vrev: 10, trav: 70, armor: { h: [10, 10, 10, 6, 6], t: [9, 8, 8, 8] },
    gun: { name: '4× 23 mm 2A7 (AZP-23 Amur)', reload: 6, dep: [-4, 85], mag: 50, rof: 25, ammo: [{ t: 'AC_HE', n: '23 mm OFZT HEI', pen: 4, c: 1000 }, { t: 'AC_AP', n: '23 mm BZT API-T', pen: 46, c: 1000 }] },
    m: { kind: 'tracked', L: 6.54, W: 3.12, H: .95, clr: .4, rw: 6, wr: .35, sus: 'pt', spr: 'rear', rr: 0, sr: .3, engine: 'rear',
      tur: { shape: 'shilka', z: -.3, w: 2.7, l: 2.9, h: .82 }, gun: { len: 2.0, r: .022, brake: 0, quad: 1, mant: 'none' }, style: 'shilka' },
  }),

  // ───────────────────────── USSR · helicopters ─────────────────────────
  'Mi-8TV': G({
    nat: 'USSR', cat: 'heli', col: 0, rank: 3, br: 8.0, type: 'Armed transport helicopter', year: 1974, rp: 0, sl: 90000, heli: 1,
    desc: 'The armed "Hip": a nose 12.7 mm machine gun and up to 128 S-5 rockets from six pods.',
    crew: ['Pilot', 'Co-pilot', 'Gunner'], mass: 12,
    engine: { name: '2× Isotov TV2-117 turboshaft', hp: 3000, rpm: 0 }, trans: { name: 'VR-8 main gearbox', gears: '—' }, fuel: 2600,
    vmax: 250, vrev: 45, trav: 30, armor: { h: [10, 6, 6, 6, 8], t: [6, 6, 6, 6] },
    gun: { name: 'No separate cannon', reload: 0, dep: [-30, 10], ammo: [] },
    sec: { name: 'S-5K rockets (UB-32)', t: 'ROCKET', pen: 160, c: 64, reload: .15 },
    mg: MG('12.7 mm A-12.7 machine gun', '12.7 mm', 26, 700, 12, 'main'),
    m: { kind: 'heli', hy: 1.7, sx: 1.15, sy: 1.15, prof: [[0, 6.0], [.6, 5.8], [.95, 5.0], [1.08, 3.6], [1.08, -1.8], [.85, -3.3], [.4, -4.6], [.3, -9.6], [0, -10.0]],
      cockpits: [[5.15, .45, 1.2, .95, .65]], nacelles: [[.5, 1.3, 1.6, 3.4, .38]], rotor: { y: 2.25, z: .5, r: 10.6, n: 5 }, tail: { z: -9.9, y: 2.0, r: 1.9, n: 3, side: -1 },
      fin: [-8.8, -10.0, -9.6, -10.4, .3, 2.4], stab: [2.2, .7, -8.6, .45], wings: { span: 2.1, z: -.3, y: -.2, pods: 'rocket', n: 3 }, gear: 'wheels', gun: { type: 'nose', z: 6.0, y: -.35, len: 1.0 }, livery: 'soviet' },
  }),
  'Mi-24V': G({
    nat: 'USSR', cat: 'heli', col: 0, parent: 'Mi-8TV', rank: 4, br: 10.0, type: 'Attack helicopter', year: 1976, rp: 110000, sl: 330000, heli: 1,
    desc: 'The "Hind": a flying tank with stepped tandem cockpits, a 12.7 mm YakB chin gun and 9M114 Shturm missiles.',
    crew: ['Pilot', 'Gunner'], mass: 11.5,
    engine: { name: '2× Isotov TV3-117 turboshaft', hp: 4400, rpm: 0 }, trans: { name: 'VR-24 main gearbox', gears: '—' }, fuel: 2130,
    vmax: 320, vrev: 60, trav: 60, armor: { h: [16, 10, 8, 8, 12], t: [10, 10, 10, 10] },
    gun: { name: 'No separate cannon', reload: 0, dep: [-60, 20], ammo: [] },
    sec: { name: '9M114 Shturm-V ATGM', t: 'ATGM', pen: 650, c: 8, reload: 2.5 },
    mg: MG('12.7 mm YakB-12.7 machine gun', '12.7 mm', 26, 1470, 18, 'main'),
    m: { kind: 'heli', hy: 1.6, sx: .95, sy: 1.25, prof: [[0, 8.6], [.35, 8.3], [.7, 7.0], [.85, 5.0], [.95, 2.0], [.9, -1.6], [.6, -3.0], [.32, -6.5], [.25, -9.4], [0, -9.7]],
      cockpits: [[6.9, .52, 1.6, .5, .55], [5.0, .95, 1.8, .55, .6]], nacelles: [[.62, 1.15, .4, 3.2, .42]], rotor: { y: 2.35, z: .2, r: 8.6, n: 5 }, tail: { z: -9.6, y: 2.0, r: 1.95, n: 3, side: -1 },
      fin: [-8.6, -9.7, -9.4, -10.2, .3, 2.6], stab: [2.6, .7, -8.4, .5], wings: { span: 3.3, z: -.3, y: .05, pods: 'mix', anhedral: 1 }, gear: 'wheels', gun: { type: 'chin', z: 8.0, y: -.75, len: 1.0 }, livery: 'soviet' },
  }),

  // ───────────────────────── USSR · aviation ─────────────────────────
  'Yak-9': G({
    nat: 'USSR', cat: 'air', col: 0, rank: 1, br: 3.0, type: 'Fighter', year: 1943, rp: 0, sl: 0, plane: 1,
    desc: 'Light and agile wartime Yakovlev fighter with a hub-mounted 20 mm ShVAK firing through the propeller.',
    crew: ['Pilot'], mass: 3.1,
    engine: { name: 'Klimov M-105PF V12', hp: 1180, thrust: 0, rpm: 2700 }, trans: { name: '—', gears: '—' }, fuel: 440,
    vmax: 600, vrev: 0, vstall: 145, trav: 0, armor: { h: [8, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '20 mm ShVAK cannon', reload: 0, dep: [-90, 90], rof: 13, ammo: [{ t: 'AC_HE', n: '20 mm HEI / API belt', pen: 18, c: 120 }] },
    mg: MG('12.7 mm UBS machine gun', '12.7 mm', 20, 200, 13, 'paired'),
    m: { kind: 'plane', len: 8.5, r: .55, hs: 1.25, nose: 'prop', noseL: .3, tailR: .2, canopy: [.3, 1.4, .42, .36], seats: [.3],
      wing: { z: 1.4, cr: 2.3, ct: 1.0, span: 9.7, sweep: .3, y: -.4, dih: 5, th: .18 }, fin: { z: -3.2, cr: 1.1, ct: .5, h: 1.3, sweep: .6, round: 1 }, stab: { z: -3.4, cr: .9, ct: .5, span: 3.2, y: .15 },
      prop: { r: 1.5, n: 3 }, gear: 'tail', scoop: 1, livery: { a: 0x7d8a5a, b: 0x4c5a3a, pat: 1, under: 0x9fb8c8, roundel: 'star', code: '12' } },
  }),
  'La-7': G({
    nat: 'USSR', cat: 'air', col: 0, parent: 'Yak-9', rank: 2, br: 4.7, type: 'Fighter', year: 1944, rp: 10000, sl: 15000, plane: 1,
    desc: 'Lavochkin radial-engine fighter: superb low-altitude climb and two (later three) 20 mm cannons.',
    crew: ['Pilot'], mass: 3.3,
    engine: { name: 'Shvetsov ASh-82FN radial', hp: 1850, thrust: 0, rpm: 2500 }, trans: { name: '—', gears: '—' }, fuel: 465,
    vmax: 660, vrev: 0, vstall: 155, trav: 0, armor: { h: [10, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '2× 20 mm ShVAK', reload: 0, dep: [-90, 90], rof: 14, ammo: [{ t: 'AC_HE', n: '20 mm HEI / API belt', pen: 18, c: 300 }] },
    m: { kind: 'plane', len: 8.6, r: .62, hs: 1.15, nose: 'radial', noseL: .25, tailR: .2, canopy: [.1, 1.4, .42, .38], seats: [.1],
      wing: { z: 1.4, cr: 2.4, ct: 1.0, span: 9.8, sweep: .3, y: -.42, dih: 5, th: .18 }, fin: { z: -3.3, cr: 1.1, ct: .5, h: 1.3, sweep: .5, round: 1 }, stab: { z: -3.4, cr: .9, ct: .5, span: 3.3, y: .15 },
      prop: { r: 1.5, n: 3 }, gear: 'tail', livery: { a: 0x8d969c, b: 0x6a737a, pat: 1, under: 0xa9bcc8, roundel: 'star', code: '27', nose: 0xc62828 } },
  }),
  'IL-2M': G({
    nat: 'USSR', cat: 'air', col: 1, rank: 1, br: 2.7, type: 'Attacker', year: 1943, rp: 2500, sl: 4000, plane: 1,
    desc: 'The armored "Shturmovik": the engine and crew sit inside a steel bathtub. 23 mm cannons and RS-82 rockets for tank hunting.',
    crew: ['Pilot', 'Gunner'], mass: 6.2,
    engine: { name: 'Mikulin AM-38F V12', hp: 1720, thrust: 0, rpm: 2350 }, trans: { name: '—', gears: '—' }, fuel: 730,
    vmax: 410, vrev: 0, vstall: 160, trav: 0, armor: { h: [12, 8, 6, 5, 8], t: [6, 6, 6, 6] },
    gun: { name: '2× 23 mm VYa-23 cannons', reload: 0, dep: [-90, 90], rof: 10, ammo: [{ t: 'AC_AP', n: '23 mm BZ API', pen: 30, c: 300 }, { t: 'AC_HE', n: '23 mm OZ HEI', pen: 4, c: 300 }] },
    sec: { name: 'RS-82 rockets', t: 'ROCKET', pen: 60, c: 8, reload: .35 },
    mg: MG('2× 7.62 mm ShKAS machine guns', '7.62 mm', 8, 1500, 16, 'paired'),
    m: { kind: 'plane', len: 11.6, r: .68, hs: 1.2, nose: 'prop', noseL: .28, tailR: .2, canopy: [.6, 2.0, .5, .42], seats: [1.1, .1],
      wing: { z: 1.4, cr: 2.9, ct: 1.2, span: 14.6, sweep: 1.0, y: -.48, dih: 5, th: .22 }, fin: { z: -4.3, cr: 1.4, ct: .6, h: 1.5, sweep: .6, round: 1 }, stab: { z: -4.3, cr: 1.2, ct: .6, span: 4.6, y: .2 },
      prop: { r: 1.7, n: 3 }, gear: 'tail', livery: { a: 0x6b7b48, b: 0x3e4a2e, pat: 1, under: 0x9fb8c8, roundel: 'star', code: '05' } },
  }),
  'MiG-15bis': G({
    nat: 'USSR', cat: 'air', col: 0, parent: 'La-7', rank: 3, br: 8.3, type: 'Jet fighter', year: 1950, rp: 45000, sl: 120000, plane: 1,
    desc: 'The MiG that shocked the West over Korea: swept wing, VK-1 engine and a hard-hitting 37 mm and 23 mm cannon battery.',
    crew: ['Pilot'], mass: 5.0,
    engine: { name: 'Klimov VK-1 turbojet', hp: 0, thrust: 26.5, rpm: 11560 }, trans: { name: '—', gears: '—' }, fuel: 1410,
    vmax: 1076, vrev: 0, vstall: 210, trav: 0, armor: { h: [10, 6, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '37 mm N-37D + 2× 23 mm NR-23', reload: 0, dep: [-90, 90], rof: 10, ammo: [{ t: 'AC_AP', n: '23 mm BZT API', pen: 30, c: 160 }, { t: 'AC_HE', n: '37 mm OZT HEI', pen: 8, c: 40 }] },
    sec: { name: 'S-5M rockets (ORO-57K)', t: 'ROCKET', pen: 25, c: 16, reload: .2 },
    m: { kind: 'plane', len: 10.1, r: .72, hs: 1.12, nose: 'intake', noseL: .22, tailR: .45, canopy: [2.0, 1.4, .52, .42], seats: [2.0], bubble: 1,
      wing: { z: .7, cr: 3.0, ct: 1.3, span: 10.1, sweep: 3.0, y: -.15, dih: -2, th: .14, fences: 1 }, fin: { z: -2.8, cr: 2.8, ct: 1.0, h: 2.4, sweep: 2.4 }, stab: { z: -5.0, cr: 1.0, ct: .5, span: 3.2, y: 1.45, sweep: .9 },
      gear: 'tri', livery: { a: 0xc4c9ce, b: 0xaeb4ba, metal: 1, roundel: 'star', code: '718', nose: 0xc62828 } },
  }),
  'MiG-21F-13': G({
    nat: 'USSR', cat: 'air', col: 0, parent: 'MiG-15bis', rank: 4, br: 9.7, type: 'Jet fighter', year: 1960, rp: 95000, sl: 260000, plane: 1,
    desc: 'Tailed delta "Fishbed" with a shock-cone intake. Very fast, with a single 30 mm NR-30 and rocket pods.',
    crew: ['Pilot'], mass: 7.4,
    engine: { name: 'Tumansky R11F-300 turbojet (afterburner)', hp: 0, thrust: 56.4, rpm: 11150 }, trans: { name: '—', gears: '—' }, fuel: 2550,
    vmax: 1300, vrev: 0, vstall: 260, trav: 0, armor: { h: [8, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '30 mm NR-30', reload: 0, dep: [-90, 90], rof: 13, ammo: [{ t: 'AC_AP', n: '30 mm BR API', pen: 45, c: 60 }] },
    sec: { name: 'S-5K rockets (UB-16)', t: 'ROCKET', pen: 160, c: 32, reload: .15 },
    m: { kind: 'plane', len: 13.5, r: .62, hs: 1.12, nose: 'cone', noseL: .25, tailR: .52, canopy: [2.8, 1.8, .5, .4], seats: [2.8],
      wing: { z: 1.3, cr: 4.6, ct: .25, span: 7.15, sweep: 3.95, y: -.18, dih: -2, th: .12 }, fin: { z: -3.0, cr: 3.0, ct: .9, h: 2.1, sweep: 2.3 }, stab: { z: -5.4, cr: 1.2, ct: .4, span: 2.6, y: -.15, sweep: 1.1 },
      intake: 'nose', gear: 'tri', livery: { a: 0xc4c9ce, b: 0xaeb4ba, metal: 1, roundel: 'star', code: '31' } },
  }),
  'Su-25': G({
    nat: 'USSR', cat: 'air', col: 1, parent: 'IL-2M', rank: 5, br: 10.7, type: 'Attacker', year: 1981, rp: 150000, sl: 420000, plane: 1,
    desc: 'The "Grach": a titanium cockpit tub, a twin-barrel GSh-30-2 cannon and S-8 rockets. Built to survive ground fire.',
    crew: ['Pilot'], mass: 14.6,
    engine: { name: '2× Tumansky R-95Sh turbojet', hp: 0, thrust: 80.4, rpm: 11500 }, trans: { name: '—', gears: '—' }, fuel: 3660,
    vmax: 950, vrev: 0, vstall: 220, trav: 0, armor: { h: [24, 10, 6, 10, 18], t: [6, 6, 6, 6] },
    gun: { name: '30 mm GSh-30-2', reload: 0, dep: [-90, 90], rof: 18, ammo: [{ t: 'AC_AP', n: '30 mm BR API', pen: 55, c: 250 }] },
    sec: { name: 'S-8KO rockets (B-8M1)', t: 'ROCKET', pen: 420, c: 40, reload: .15 },
    m: { kind: 'plane', len: 15.4, r: .68, hs: 1.2, nose: 'solid', noseL: .3, tailR: .4, canopy: [4.0, 1.5, .55, .45], seats: [4.0], twin: 1,
      wing: { z: 1.0, cr: 3.4, ct: 1.3, span: 14.4, sweep: 1.8, y: .3, dih: -2, th: .16, pods: 1 }, fin: { z: -4.0, cr: 2.6, ct: 1.0, h: 2.4, sweep: 1.6 }, stab: { z: -5.6, cr: 1.4, ct: .7, span: 4.6, y: .4, sweep: .9 },
      intake: 'side', gear: 'tri', livery: { a: 0xa49a7a, b: 0x5d6b48, pat: 1, under: 0x9fb8c8, roundel: 'star', code: '06' } },
  }),

  // ───────────────────────── USA ─────────────────────────
  'M4A1 Sherman': G({
    nat: 'USA', cat: 'army', col: 0, rank: 1, br: 3.7, type: 'Medium tank', year: 1942, rp: 0, sl: 0,
    desc: 'The cast-hull Sherman with the short 75 mm M3: reliable, quick to reload and stabilised in elevation.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver', 'Machine gunner'], mass: 30.3,
    engine: { name: 'Continental R975-C1 radial petrol', hp: 400, rpm: 2400 }, trans: { name: 'Synchromesh 5-speed', gears: '5F / 1R' }, fuel: 660,
    vmax: 39, vrev: 6, trav: 24, armor: { h: [51, 38, 38, 19, 13], t: [76, 51, 51, 25] },
    gun: { name: '75 mm M3', reload: 6.5, dep: [-10, 25], ammo: [{ t: 'APHE', n: 'M61 APCBC', pen: 91, c: 70 }, { t: 'HE', n: 'M48 HE', pen: 10, c: 20 }] },
    mg: MG('.30 cal M1919 coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 5.84, W: 2.62, H: 1.32, clr: .42, rw: 6, wr: .26, sus: 'vvss', spr: 'front', rr: 0, sr: .3, engine: 'rear', transFront: 1,
      tur: { shape: 'sherman', z: .1, w: 1.75, l: 2.0, h: .78 }, gun: { len: 2.85, r: .05, brake: 0, mant: 'flat' }, style: 'sherman' },
  }),

  // ───────────────────────── France ─────────────────────────
  'AMX-13': G({
    nat: 'FR', cat: 'army', col: 0, rank: 2, br: 6.3, type: 'Light tank', year: 1952, rp: 0, sl: 0,
    desc: 'Air-portable light tank with an oscillating turret and a two-drum autoloader: six quick shots, then a long reload.',
    crew: ['Commander', 'Gunner', 'Driver'], mass: 14.5,
    engine: { name: 'SOFAM 8Gxb V8 petrol', hp: 250, rpm: 3200 }, trans: { name: '5-speed manual', gears: '5F / 1R' }, fuel: 480,
    vmax: 60, vrev: 8, trav: 30, armor: { h: [40, 20, 15, 10, 10], t: [40, 20, 20, 10] },
    gun: { name: '75 mm SA 50 (drum autoloader)', reload: 24, dep: [-6, 13], mag: 6, rof: .45, ammo: [{ t: 'APHE', n: 'PCOT-51P APC', pen: 170, c: 37 }, { t: 'HE', n: 'OE Mle 1951', pen: 12, c: 8 }] },
    mg: MG('7.5 mm coaxial MG', '7.5 mm', 10, 900, 10, 'coax'),
    m: { kind: 'tracked', L: 4.88, W: 2.51, H: .95, clr: .37, rw: 5, wr: .3, sus: 'torsion', spr: 'front', rr: 2, sr: .3, engine: 'frontright',
      tur: { shape: 'amx13', z: -.35, w: 1.75, l: 2.6, h: .78 }, gun: { len: 4.0, r: .045, brake: 1, mant: 'none' }, style: 'amx13' },
  }),
  'Dewoitine D.520': G({
    nat: 'FR', cat: 'air', col: 0, rank: 1, br: 2.3, type: 'Fighter', year: 1940, rp: 0, sl: 0, plane: 1,
    desc: 'The best French fighter of 1940: a slim airframe with a 20 mm HS.404 firing through the propeller hub.',
    crew: ['Pilot'], mass: 2.7,
    engine: { name: 'Hispano-Suiza 12Y-45 V12', hp: 935, thrust: 0, rpm: 2520 }, trans: { name: '—', gears: '—' }, fuel: 396,
    vmax: 535, vrev: 0, vstall: 140, trav: 0, armor: { h: [8, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '20 mm HS.404 cannon', reload: 0, dep: [-90, 90], rof: 14, ammo: [{ t: 'AC_HE', n: '20 mm HS.404 HEI', pen: 18, c: 60 }] },
    mg: MG('4× 7.5 mm MAC 1934 machine guns', '7.5 mm', 10, 2700, 16, 'paired'),
    m: { kind: 'plane', len: 8.6, r: .55, hs: 1.25, nose: 'prop', noseL: .3, tailR: .2, canopy: [.2, 1.3, .42, .36], seats: [.2],
      wing: { z: 1.4, cr: 2.2, ct: 1.0, span: 10.2, sweep: .3, y: -.4, dih: 5, th: .18 }, fin: { z: -3.3, cr: 1.1, ct: .5, h: 1.3, sweep: .5, round: 1 }, stab: { z: -3.4, cr: .9, ct: .5, span: 3.2, y: .15 },
      prop: { r: 1.5, n: 3 }, gear: 'tail', scoop: 1, livery: { a: 0x6e6a4a, b: 0x5a4632, pat: 1, under: 0xa9bcc8, roundel: 'fr', code: '277' } },
  }),

  // ───────────────────────── Great Britain · more ─────────────────────────
  'Cromwell V': G({
    nat: 'UK', cat: 'army', col: 1, rank: 1, br: 3.0, type: 'Cruiser tank', year: 1943, rp: 2500, sl: 3500,
    desc: 'Fast cruiser tank with the Rolls-Royce Meteor and Christie suspension. Boxy, vertical armor and a dual-purpose 75 mm gun.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver', 'Machine gunner'], mass: 27.9,
    engine: { name: 'Rolls-Royce Meteor V12 petrol', hp: 600, rpm: 2550 }, trans: { name: 'Merritt-Brown Z5', gears: '5F / 1R' }, fuel: 527,
    vmax: 64, vrev: 8, trav: 17, armor: { h: [64, 32, 32, 20, 8], t: [76, 63, 57, 20] },
    gun: { name: 'OQF 75 mm Mk V', reload: 6.2, dep: [-12, 20], ammo: [{ t: 'APHE', n: 'M61 APCBC', pen: 91, c: 44 }, { t: 'HE', n: 'M48 HE', pen: 10, c: 20 }] },
    mg: MG('7.92 mm Besa coaxial MG', '7.92 mm', 12, 900, 10, 'coax'),
    m: { kind: 'tracked', L: 6.35, W: 3.05, H: 1.22, clr: .42, rw: 5, wr: .41, sus: 'christie', spr: 'rear', rr: 0, sr: .33, engine: 'rear',
      tur: { shape: 'comet', z: .1, w: 1.95, l: 2.0, h: .75 }, gun: { len: 2.8, r: .05, brake: 0, mant: 'flat' }, style: 'comet' },
  }),
  'Centurion Mk 3': G({
    nat: 'UK', cat: 'army', col: 0, parent: 'Comet I', rank: 3, br: 6.7, type: 'Medium tank', year: 1948, rp: 26000, sl: 60000,
    desc: 'The first universal tank: a stabilised 20-pounder, a well-sloped glacis and the big turret that South Africa later rebuilt as the Olifant.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 51,
    engine: { name: 'Rolls-Royce Meteor Mk IVB V12 petrol', hp: 650, rpm: 2550 }, trans: { name: 'Merritt-Brown Z51R', gears: '5F / 2R' }, fuel: 550,
    vmax: 35, vrev: 8, trav: 18, armor: { h: [76, 51, 38, 30, 17], t: [152, 89, 89, 50] },
    gun: { name: 'OQF 20-pounder (84 mm)', reload: 6.5, dep: [-10, 20], ammo: [{ t: 'APDS', n: 'Mk.3 APDS', pen: 290, c: 30 }, { t: 'APCR', n: 'Mk.1 APC', pen: 200, c: 15 }, { t: 'HE', n: 'Mk.1 HE', pen: 15, c: 20 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 7.6, W: 3.39, H: 1.12, clr: .48, rw: 6, wr: .3, sus: 'horstmann', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'centurion', z: .5, w: 2.45, l: 3.2, h: .92 }, gun: { len: 4.6, r: .065, brake: 0, fume: .62, mant: 'box' }, style: 'centurion' },
  }),
  'Chieftain Mk 5': G({
    nat: 'UK', cat: 'army', col: 0, parent: 'Centurion Mk 3', rank: 4, br: 9.0, type: 'Main battle tank', year: 1972, rp: 95000, sl: 250000,
    desc: 'Heavily armored, with a reclined driver under a very shallow glacis and the hard-hitting 120 mm L11 rifled gun. Slow and underpowered.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 55,
    engine: { name: 'Leyland L60 multi-fuel', hp: 750, rpm: 2250 }, trans: { name: 'TN12 semi-automatic', gears: '6F / 2R' }, fuel: 950,
    vmax: 48, vrev: 15, trav: 24, armor: { h: [85, 38, 25, 20, 20], t: [195, 90, 40, 40] },
    gun: { name: '120 mm L11A5', reload: 7.5, dep: [-10, 20], ammo: [{ t: 'APDS', n: 'L15A4 APDS', pen: 355, c: 30 }, { t: 'HESH', n: 'L31 HESH', pen: 152, c: 23 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 7.52, W: 3.5, H: 1.0, clr: .5, rw: 6, wr: .3, sus: 'horstmann', spr: 'rear', rr: 3, sr: .32, engine: 'rear', skirt: 1,
      tur: { shape: 'ttd', z: .2, w: 2.6, l: 3.9, h: .75 }, gun: { len: 6.3, r: .07, brake: 0, fume: .55, sleeve: 1, mant: 'none' }, style: 'chieftain' },
  }),
  'Hunter F.6': G({
    nat: 'UK', cat: 'air', col: 0, parent: 'Spitfire LF Mk IXe', rank: 4, br: 9.0, type: 'Jet fighter', year: 1956, rp: 80000, sl: 210000, plane: 1,
    desc: 'Hawker Hunter: a graceful swept wing, the Rolls-Royce Avon and four 30 mm ADEN cannons.',
    crew: ['Pilot'], mass: 8.0,
    engine: { name: 'Rolls-Royce Avon 203 turbojet', hp: 0, thrust: 44.5, rpm: 8000 }, trans: { name: '—', gears: '—' }, fuel: 1770,
    vmax: 1150, vrev: 0, vstall: 210, trav: 0, armor: { h: [10, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '4× 30 mm ADEN', reload: 0, dep: [-90, 90], rof: 20, ammo: [{ t: 'AC_AP', n: '30 mm AP', pen: 45, c: 300 }, { t: 'AC_HE', n: '30 mm HEI', pen: 8, c: 300 }] },
    sec: { name: '3 in RP-3 rockets', t: 'ROCKET', pen: 90, c: 8, reload: .35 },
    m: { kind: 'plane', len: 14.0, r: .75, hs: 1.05, nose: 'solid', noseL: .3, tailR: .4, canopy: [3.5, 1.4, .55, .45], seats: [3.5], bubble: 1,
      wing: { z: 1.4, cr: 4.2, ct: 1.3, span: 10.3, sweep: 3.4, y: -.1, dih: -1, th: .14 }, fin: { z: -3.6, cr: 2.6, ct: 1.0, h: 2.3, sweep: 2.0 }, stab: { z: -5.2, cr: 1.2, ct: .5, span: 3.4, y: .9, sweep: 1.0 },
      intake: 'root', gear: 'tri', livery: { a: 0x6b7a6a, b: 0x8a8f98, pat: 1, under: 0xc4c9ce, roundel: 'raf', code: 'XG150' } },
  }),

  // ───────────────────────── USA · more ─────────────────────────
  'M24 Chaffee': G({
    nat: 'USA', cat: 'army', col: 1, rank: 1, br: 2.7, type: 'Light tank', year: 1944, rp: 2500, sl: 3500,
    desc: 'Light tank with twin Cadillac V8s, torsion-bar suspension and a lightweight 75 mm gun. Quick and agile, but the armor is thin.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver', 'Machine gunner'], mass: 18.4,
    engine: { name: '2× Cadillac 44T24 V8 petrol', hp: 220, rpm: 3400 }, trans: { name: 'Hydramatic', gears: '8F / 4R' }, fuel: 420,
    vmax: 56, vrev: 12, trav: 24, armor: { h: [25, 25, 19, 13, 10], t: [38, 25, 25, 13] },
    gun: { name: '75 mm M6', reload: 6.0, dep: [-10, 15], ammo: [{ t: 'APHE', n: 'M61 APCBC', pen: 91, c: 36 }, { t: 'HE', n: 'M48 HE', pen: 10, c: 12 }] },
    mg: MG('.30 cal M1919 coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 5.0, W: 3.0, H: 1.0, clr: .45, rw: 5, wr: .32, sus: 'torsion', spr: 'front', rr: 3, sr: .3, engine: 'rear', transFront: 1,
      tur: { shape: 'sherman', z: .05, w: 1.8, l: 2.0, h: .65 }, gun: { len: 2.8, r: .045, brake: 0, mant: 'flat' }, style: 'm24' },
  }),
  'M26 Pershing': G({
    nat: 'USA', cat: 'army', col: 0, parent: 'M4A1 Sherman', rank: 2, br: 6.0, type: 'Heavy tank', year: 1945, rp: 14000, sl: 26000,
    desc: 'Late-war heavy tank with a long 90 mm M3, a thick turret front and torsion-bar suspension. It became the basis of every Patton.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver', 'Machine gunner'], mass: 41.9,
    engine: { name: 'Ford GAF V8 petrol', hp: 500, rpm: 2600 }, trans: { name: 'Torqmatic', gears: '3F / 1R' }, fuel: 690,
    vmax: 40, vrev: 10, trav: 16, armor: { h: [102, 76, 51, 22, 13], t: [102, 76, 76, 25] },
    gun: { name: '90 mm M3', reload: 7.5, dep: [-10, 20], ammo: [{ t: 'APHE', n: 'M82 APCBC', pen: 160, c: 50 }, { t: 'APCR', n: 'T30E16 HVAP', pen: 221, c: 8 }, { t: 'HE', n: 'M71 HE', pen: 15, c: 12 }] },
    mg: MG('.30 cal M1919 coaxial MG', '7.62 mm', 12, 1000, 12, 'coax'),
    m: { kind: 'tracked', L: 6.33, W: 3.51, H: 1.2, clr: .44, rw: 6, wr: .33, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear',
      tur: { shape: 'is2', z: .3, w: 2.2, l: 2.9, h: .82 }, gun: { len: 4.7, r: .055, brake: 1, mant: 'flat' }, style: 'm26' },
  }),
  'M48A1 Patton': G({
    nat: 'USA', cat: 'army', col: 0, parent: 'M26 Pershing', rank: 3, br: 7.3, type: 'Medium tank', year: 1953, rp: 34000, sl: 85000,
    desc: 'Boat-shaped cast hull and an elongated dome turret. The 90 mm M41 fires HEAT that is effective at any range.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 47,
    engine: { name: 'Continental AV-1790-5B V12 petrol', hp: 810, rpm: 2800 }, trans: { name: 'Allison CD-850-4', gears: '2F / 1R' }, fuel: 760,
    vmax: 48, vrev: 16, trav: 24, armor: { h: [110, 76, 51, 57, 13], t: [178, 76, 50, 25] },
    gun: { name: '90 mm M41', reload: 7.0, dep: [-9, 19], ammo: [{ t: 'APHE', n: 'M82 APCBC', pen: 170, c: 40 }, { t: 'HEAT', n: 'M431 HEAT', pen: 320, c: 12 }, { t: 'HE', n: 'M71 HE', pen: 15, c: 8 }] },
    mg: MG('7.62 mm coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 6.9, W: 3.63, H: 1.1, clr: .42, rw: 6, wr: .33, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear',
      tur: { shape: 'dome', z: .3, w: 2.6, l: 3.1, h: .85 }, gun: { len: 4.6, r: .055, brake: 2, mant: 'box' }, style: 'patton' },
  }),
  'M60A1': G({
    nat: 'USA', cat: 'army', col: 0, parent: 'M48A1 Patton', rank: 4, br: 8.7, type: 'Main battle tank', year: 1962, rp: 90000, sl: 240000,
    desc: 'Diesel Patton with the 105 mm M68 and the long "needle nose" turret. Tall, but well protected from the front.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 52.6,
    engine: { name: 'Continental AVDS-1790-2A V12 diesel', hp: 750, rpm: 2400 }, trans: { name: 'Allison CD-850-6', gears: '2F / 1R' }, fuel: 1457,
    vmax: 48, vrev: 17, trav: 24, armor: { h: [109, 76, 44, 57, 13], t: [254, 76, 50, 25] },
    gun: { name: '105 mm M68', reload: 7.0, dep: [-10, 20], ammo: [{ t: 'APDS', n: 'M392 APDS', pen: 330, c: 33 }, { t: 'HEAT', n: 'M456 HEAT', pen: 400, c: 15 }, { t: 'HESH', n: 'M393 HEP', pen: 127, c: 15 }] },
    mg: MG('7.62 mm M73 coaxial MG', '7.62 mm', 12, 1200, 12, 'coax'),
    m: { kind: 'tracked', L: 6.95, W: 3.63, H: 1.15, clr: .46, rw: 6, wr: .33, sus: 'torsion', spr: 'rear', rr: 3, sr: .32, engine: 'rear',
      tur: { shape: 'is2', z: .3, w: 2.6, l: 3.7, h: .9 }, gun: { len: 5.4, r: .07, brake: 0, fume: .6, mant: 'box' }, style: 'patton' },
  }),

  'M55': G({
    nat: 'USA', cat: 'army', col: 2, parent: 'M26 Pershing', rank: 3, br: 6.3, type: 'Self-propelled artillery',
    year: 1952, rp: 32000, sl: 68000,
    desc: 'Tracked self-propelled howitzer with a tall enclosed fighting compartment and a long main gun.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'],
    mass: 43,
    engine: { name: 'Diesel powerpack', hp: 520, rpm: 2200 },
    trans: { name: 'Automatic cross-drive', gears: '2F / 1R' },
    fuel: 900,
    vmax: 42, vrev: 9, trav: 16,
    armor: { h: [75, 38, 25, 19, 13], t: [25, 19, 13, 13] },
    // Arcade balance only: HE penetration is a game value, not real-world ballistics.
    gun: { name: 'M55 main howitzer', reload: 8.5, dep: [-5, 28], ammo: [{ t: 'HE', n: 'Heavy HE shell', pen: 64, blastRadius: 7.5, blastDamage: 125, c: 18 }] },
    m: {
      kind: 'tracked', L: 7.35, W: 3.55, H: 1.42, clr: .46,
      rw: 6, wr: .35, sus: 'torsion', spr: 'front', rr: 3, sr: .32,
      engine: 'rear', skirt: 1,
      tur: { shape: 'm55', z: -1.90, w: 3.55, l: 3.55, h: 1.34 },
      gun: { len: 4.6, r: .105, brake: 0, mant: 'flat' },
      style: 'm55'
    },
  }),

  // ───────────────────────── France · more ─────────────────────────
  'Panhard EBR': G({
    nat: 'FR', cat: 'army', col: 1, rank: 1, br: 3.7, type: 'Armoured car', year: 1951, rp: 2500, sl: 3500,
    desc: 'Eight-wheeled scout car with two drivers, as fast in reverse as forwards. Oscillating FL-11 turret with a 75 mm gun.',
    crew: ['Commander', 'Gunner', 'Driver', 'Radio operator'], mass: 13.5,
    engine: { name: 'Panhard 12H 6000 flat-12 petrol', hp: 200, rpm: 3700 }, trans: { name: 'Panhard 4-speed + range', gears: '16F / 16R' }, fuel: 380,
    vmax: 105, vrev: 90, trav: 24, armor: { h: [40, 20, 15, 10, 10], t: [40, 20, 20, 10] },
    gun: { name: '75 mm SA 49', reload: 5.5, dep: [-6, 13], ammo: [{ t: 'APHE', n: 'Mle 1951 APC', pen: 110, c: 46 }, { t: 'HE', n: 'OE Mle 1951', pen: 12, c: 10 }] },
    mg: MG('7.5 mm coaxial MG', '7.5 mm', 10, 900, 10, 'coax'),
    m: { kind: 'wheeled', L: 6.15, W: 2.42, H: 1.0, clr: .4, axles: [-2.0, -.65, .65, 2.0], wr: .55, engine: 'rear', nose: 1.2,
      tur: { shape: 'amx13', z: 0, w: 1.6, l: 2.1, h: .65 }, gun: { len: 2.8, r: .045, brake: 1, mant: 'none' }, style: 'ebr' },
  }),
  'AMX-30B': G({
    nat: 'FR', cat: 'army', col: 0, parent: 'AMX-13', rank: 4, br: 8.3, type: 'Main battle tank', year: 1966, rp: 85000, sl: 230000,
    desc: 'Light, fast French MBT built around mobility. The 105 mm CN-105-F1 fires the OCC spin-compensated HEAT round.',
    crew: ['Commander', 'Gunner', 'Loader', 'Driver'], mass: 36,
    engine: { name: 'Hispano-Suiza HS-110 H12 multi-fuel', hp: 720, rpm: 2600 }, trans: { name: 'AMX 5SD-200D', gears: '5F / 5R' }, fuel: 970,
    vmax: 65, vrev: 12, trav: 30, armor: { h: [80, 30, 30, 20, 15], t: [80, 40, 30, 20] },
    gun: { name: '105 mm CN-105-F1', reload: 7.0, dep: [-8, 20], ammo: [{ t: 'HEAT', n: 'OCC-105 F1 HEAT', pen: 400, c: 30 }, { t: 'HE', n: 'OE-105 F1', pen: 20, c: 17 }] },
    mg: MG('12.7 mm coaxial MG', '12.7 mm', 24, 900, 10, 'coax'),
    m: { kind: 'tracked', L: 6.6, W: 3.1, H: 1.0, clr: .44, rw: 5, wr: .4, sus: 'torsion', spr: 'rear', rr: 4, sr: .32, engine: 'rear',
      tur: { shape: 'is2', z: .35, w: 2.4, l: 3.2, h: .82 }, gun: { len: 5.6, r: .065, brake: 0, sleeve: 1, mant: 'box' }, style: 'amx30' },
  }),
  'Mystère IV A': G({
    nat: 'FR', cat: 'air', col: 0, parent: 'Dewoitine D.520', rank: 3, br: 8.0, type: 'Jet fighter', year: 1955, rp: 40000, sl: 100000, plane: 1,
    desc: 'Dassault swept-wing fighter with a nose intake and two 30 mm DEFA cannons.',
    crew: ['Pilot'], mass: 8.5,
    engine: { name: 'Hispano-Suiza Verdon 350 turbojet', hp: 0, thrust: 34.3, rpm: 10000 }, trans: { name: '—', gears: '—' }, fuel: 2280,
    vmax: 1120, vrev: 0, vstall: 210, trav: 0, armor: { h: [10, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '2× 30 mm DEFA 551', reload: 0, dep: [-90, 90], rof: 16, ammo: [{ t: 'AC_AP', n: '30 mm OPIT AP', pen: 45, c: 150 }, { t: 'AC_HE', n: '30 mm HEI', pen: 8, c: 150 }] },
    sec: { name: '68 mm SNEB rockets', t: 'ROCKET', pen: 400, c: 18, reload: .25 },
    m: { kind: 'plane', len: 12.85, r: .75, hs: 1.08, nose: 'intake', noseL: .22, tailR: .45, canopy: [2.3, 1.6, .55, .45], seats: [2.3], bubble: 1,
      wing: { z: .8, cr: 3.3, ct: 1.3, span: 11.1, sweep: 3.0, y: -.1, dih: -1, th: .14 }, fin: { z: -3.4, cr: 2.6, ct: 1.0, h: 2.3, sweep: 1.9 }, stab: { z: -5.3, cr: 1.1, ct: .5, span: 3.5, y: 1.0, sweep: .9 },
      gear: 'tri', livery: { a: 0xc4c9ce, b: 0xaeb4ba, metal: 1, roundel: 'fr', code: '2-EX', nose: 0xc62828 } },
  }),
  'SA 342M Gazelle': G({
    nat: 'FR', cat: 'heli', col: 0, parent: 'Alouette III', rank: 3, br: 8.3, type: 'Anti-tank helicopter', year: 1980, rp: 45000, sl: 110000, heli: 1,
    desc: 'Small, quick scout helicopter with a fenestron tail, four HOT wire-guided missiles and a 20 mm side cannon.',
    crew: ['Pilot', 'Gunner'], mass: 2.0,
    engine: { name: 'Turbomeca Astazou XIV M turboshaft', hp: 870, rpm: 0 }, trans: { name: 'Main rotor gearbox', gears: '—' }, fuel: 545,
    vmax: 310, vrev: 50, trav: 60, armor: { h: [4, 4, 4, 4, 4], t: [4, 4, 4, 4] },
    gun: { name: '20 mm GIAT M621 (side mount)', reload: 4, dep: [-45, 10], mag: 60, rof: 12, ammo: [{ t: 'AC_HE', n: '20 mm HEI', pen: 6, c: 120 }, { t: 'AC_AP', n: '20 mm AP-T', pen: 32, c: 120 }] },
    sec: { name: 'HOT ATGM', t: 'ATGM', pen: 800, c: 4, reload: 2.5 },
    m: { kind: 'heli', hy: 1.1, sx: .85, sy: .95, prof: [[0, 1.8], [.5, 1.7], [.8, 1.1], [.85, 0], [.7, -.9], [.35, -1.6], [.22, -4.8], [.3, -5.6], [0, -5.8]],
      cockpits: [[.95, .15, 1.9, .8, .85]], nacelles: [], engineTop: [-1.0, .85, 1.3, .3], rotor: { y: 1.75, z: .1, r: 5.0, n: 3 }, tail: { z: -5.75, y: .45, r: .35, n: 8, side: 1 },
      fin: [-4.9, -5.8, -5.4, -6.0, .2, 1.4], stab: [1.6, .4, -4.6, .25, 1], wings: { span: .9, z: -.1, y: -.25, pods: 'atgm', n: 1 }, gear: 'wheels', gun: { type: 'door', z: .2, y: -.25, x: .85, len: 1.4 }, livery: 'olive' },
  }),
};


// Each concept tank displays the original cannon name from the vehicle model it is based on.
// Its penetration value remains an individual, fictional game-balance value.
const ZA_TANK_GAME_GUNS = Object.freeze({
  'Kokerboom Mk.I': { ammo: 'Kokerboom AP game round' },
  'Rooibok Mk.I': { ammo: 'Rooibok AP game round' },
  'Gemsbok Mk.I': { ammo: 'Gemsbok AP game round' },
  'Protea Mk.I': { ammo: 'Protea AP game round' },
  'Lynx Mk.I': { ammo: 'Lynx AP game round' },
  'Kestrel Tank Mk.II': { ammo: 'Kestrel AP game round' },
  'Bushbuck Mk.II': { ammo: 'Bushbuck AP game round' },
  'Maroela Mk.II': { ammo: 'Maroela AP game round' },
  'Sundew Mk.II': { ammo: 'Sundew AP game round' },
  'Veldtiger Mk.III': { ammo: 'Veldtiger AP game round' },
  'Highveld Mk.III': { ammo: 'Highveld AP game round' },
  'Thornveld Mk.III': { ammo: 'Thornveld AP game round' },
  'Dassie Heavy Mk.III': { ammo: 'Dassie AP game round' },
  'Kalahari MBT Mk.IV': { ammo: 'Kalahari AP game round' },
  'Aardwolf Concept Mk.IV': { ammo: 'Aardwolf AP game round' },
  'Umkhombe Mk.IV': { ammo: 'Umkhombe AP game round' },
  'Ndlovu MBT Mk.V': { ammo: 'Ndlovu AP game round' },
  'Aardwolf Heavy Mk.V': { ammo: 'Aardwolf Heavy AP game round' },
  'Black Rhino Mk.V': { ammo: 'Black Rhino AP game round' },
  'Kudu Prime Mk.V': { ammo: 'Kudu Prime AP game round' }
});

// These four fictional AA vehicles use heavy-calibre machine guns as
// their primary weapon system. Values are game balance only.
const ZA_PRIMARY_AA_MGS = Object.freeze({
  'Bergkat AA Mk.I': { name: 'Twin heavy-calibre machine-gun battery', calibre: 'Heavy calibre', pen: 18, c: 900, rof: 14 },
  'Karoo AA Mk.II': { name: 'Quad heavy-calibre machine-gun battery', calibre: 'Heavy calibre', pen: 22, c: 1400, rof: 16 },
  'Rooiveld SPAA Mk.IV': { name: 'Quad heavy-calibre machine-gun battery', calibre: 'Heavy calibre', pen: 28, c: 1900, rof: 18 },
  'Korhaan SPAA Mk.V': { name: 'Twin heavy-calibre machine-gun battery', calibre: 'Heavy calibre', pen: 30, c: 2200, rof: 18 }
});

// ─────────────────────────────────────────────────────────────
// SOUTH AFRICA · FICTIONAL RANK I–V EXPANSION
// All new designs below are original game-only concepts. Their
// performance values are arcade balance values, not real specifications.
// Models reuse the existing procedural builders and visual recipes.
// ─────────────────────────────────────────────────────────────
const makeZAArcadeVehicle = (name, template, spec) => {
  if (VEH[name]) throw new Error('Duplicate vehicle key: ' + name);
  const base = VEH[template];
  if (!base) throw new Error('Missing template vehicle: ' + template);
  const model = { ...base.m, ...(spec.m || {}) };
  for (const key of ['tur', 'gun', 'wing', 'prop', 'rotor', 'tail', 'wings']) {
    if (base.m[key] && spec.m && spec.m[key] &&
        typeof base.m[key] === 'object' && typeof spec.m[key] === 'object' &&
        !Array.isArray(base.m[key]) && !Array.isArray(spec.m[key])) {
      model[key] = { ...base.m[key], ...spec.m[key] };
    }
  }
  const tankGameGun = ZA_TANK_GAME_GUNS[name] || null;
  const primaryMG = ZA_PRIMARY_AA_MGS[name] || null;
  const systemName = tankGameGun
    ? (base.gun && base.gun.name ? base.gun.name : 'Primary cannon')
    : spec.cat === 'air' ? 'Aircraft cannon system'
      : spec.cat === 'heli' ? 'Helicopter cannon system'
        : (base.gun && base.gun.name ? base.gun.name : 'Primary weapon system');
  const ammoName = tankGameGun ? tankGameGun.ammo
    : spec.cat === 'air' ? 'Aircraft cannon rounds'
      : spec.cat === 'heli' ? 'Helicopter cannon rounds'
        : 'Primary weapon rounds';
  const gameGun = {
    name: primaryMG ? primaryMG.name : systemName,
    reload: primaryMG ? 0 : spec.cat === 'air' ? 0 : (spec.reload || 3.8),
    rof: primaryMG ? primaryMG.rof : spec.cat === 'air' ? (spec.rof || 14) : undefined,
    dep: primaryMG ? [-8, 85] : spec.cat === 'air' ? [-90, 90] : (spec.cat === 'heli' ? [-45, 30] : [-8, 24]),
    ammo: primaryMG ? [] : [{
      t: spec.cat === 'air' || spec.cat === 'heli' ? 'AC_AP' : 'AP',
      n: ammoName,
      pen: spec.impact || 100,
      c: spec.cat === 'air' ? 150 : spec.cat === 'heli' ? 100 : 36
    }]
  };
  const cleanType = String(spec.type || base.type || 'Vehicle')
    .replace(/^Fictional\s+/i, '')
    .replace(/\s+concept$/i, '');
  const cleanDescription = String(spec.desc || 'South African vehicle design created for SA Tank Battle.')
    .replace(/\bFictional\b\s*/gi, '')
    .replace(/\bOriginal\s+/gi, '')
    .replace(/All (?:figures|performance values|values) are arcade[^.]*\.?/gi, '')
    .replace(/The in-game system uses abstract arcade ratings\.?/gi, '')
    .replace(/\barcade(?:-only)?\b/gi, '')
    .replace(/\s+([,.])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const cleanDesc = cleanDescription
    ? cleanDescription.charAt(0).toUpperCase() + cleanDescription.slice(1)
    : 'South African vehicle design created for SA Tank Battle.';
  VEH[name] = G({
    ...base,
    nat: 'ZA',
    cat: spec.cat,
    col: spec.col,
    rank: spec.rank,
    parent: spec.parent || null,
    br: spec.br,
    type: cleanType,
    year: spec.year || 2026,
    rp: spec.rp,
    sl: spec.sl,
    desc: cleanDesc,
    origin: undefined,
    crew: spec.crew || base.crew,
    mass: spec.mass,
    engine: spec.engine || {
      name: spec.engineName || 'South African diesel power unit',
      hp: spec.power || 0,
      rpm: spec.rpm || 2200,
      thrust: 0
    },
    trans: spec.trans || { name: 'Mechanical transmission', gears: 'Vehicle drivetrain' },
    fuel: spec.fuel,
    vmax: spec.vmax,
    vrev: spec.vrev || 0,
    trav: spec.trav || 30,
    vstall: spec.vstall,
    armor: spec.armor,
    gun: gameGun,
    mg: primaryMG
      ? MG(primaryMG.name, primaryMG.calibre, primaryMG.pen, primaryMG.c, primaryMG.rof, 'main')
      : spec.cat === 'army'
        ? MG(spec.mgName || '7.62 mm coaxial machine gun', spec.mgCalibre || '7.62 mm',
          spec.mgPen || 10, spec.mgAmmo || 500, spec.mgRof || 10, 'coax')
        : null,
    sec: null,
    m: model,
    gameOnlyStats: true,
    ...(spec.flags || {})
  });
};

// Additional South African research vehicles built on the existing vehicle
// and battle systems. Their driving, protection and pulse values are fictional
// arcade balance values; they do not represent real performance or equipment.
const ZA_ADDITIONAL_ARCADE_VEHICLES = [
  {
    name: 'SARC Mk VI', template: 'Marmon-Herrington Mk IV', col: 0, rank: 1,
    br: 1.7, parent: null, rp: 2400, sl: 3500, year: 1940,
    type: 'Reconnaissance car',
    desc: 'South African Reconnaissance Car from the Marmon-Herrington family.',
    mass: 8, fuel: 220, power: 185, vmax: 78, vrev: 20, trav: 18, impact: 52,
    armor: { h: [24, 17, 12, 8, 7], t: [26, 18, 13, 8] },
    m: { kind: 'wheeled', L: 5.2, W: 2.28, H: 1.08, clr: .40,
      axles: [-1.55, 0, 1.55], wr: .43, engine: 'front', nose: .9,
      tur: { shape: 'sarcMkVI', z: -.18, w: 1.28, l: 1.38, h: .50 },
      gun: { len: 1.95, r: 0.045, brake: 0, mant: 'flat' }, style: 'eland' }
  },
  {
    name: 'Cheetah Mk.I', template: 'Rooikat 76', col: 0, rank: 2,
    br: 4.7, parent: 'SARC Mk VI', rp: 12000, sl: 19000, year: 1982,
    type: 'Armoured-car prototype',
    desc: 'Cheetah armoured-car prototype from South Africa’s reconnaissance-vehicle development history.',
    mass: 19, fuel: 420, power: 360, vmax: 92, vrev: 25, trav: 24, impact: 78,
    armor: { h: [32, 22, 15, 9, 8], t: [34, 23, 16, 10] },
    m: { kind: 'wheeled', L: 6.35, W: 2.62, H: 1.20, clr: .46,
      axles: [-1.95, 0, 1.95], wr: .53, engine: 'rear', nose: 1.25,
      tur: { shape: 'cheetahMkI', z: .08, w: 1.82, l: 2.08, h: .66 },
      gun: { len: 2.80, r: 0.050, brake: 0, mant: 'box' }, style: 'rooikat' }
  },
  {
    name: 'Cheetah Mk.II', template: 'Rooikat 76', col: 0, rank: 3,
    br: 6.3, parent: 'Cheetah Mk.I', rp: 42000, sl: 120000, year: 1984,
    type: 'Armoured-car prototype',
    desc: 'Later Cheetah prototype in the same South African armoured-car development family.',
    mass: 22, fuel: 460, power: 420, vmax: 96, vrev: 27, trav: 27, impact: 96,
    armor: { h: [38, 25, 17, 10, 9], t: [40, 27, 18, 11] },
    m: { kind: 'wheeled', L: 6.65, W: 2.72, H: 1.25, clr: .47,
      axles: [-2.05, 0, 2.05], wr: .55, engine: 'rear', nose: 1.3,
      tur: { shape: 'cheetahMkII', z: .12, w: 1.96, l: 2.30, h: .68 },
      gun: { len: 3.00, r: 0.052, brake: 0, mant: 'box' }, style: 'rooikat' }
  },
  {
    name: 'Bismarck', template: 'Rooikat 76', col: 0, rank: 4,
    br: 7.7, parent: 'Cheetah Mk.II', rp: 110000, sl: 300000, year: 1983,
    type: 'Heavy armoured-car prototype',
    desc: 'Heavy armoured-car prototype from the vehicle-development competition that preceded the Rooikat.',
    mass: 31, fuel: 620, power: 560, vmax: 82, vrev: 22, trav: 28, impact: 125,
    armor: { h: [48, 31, 20, 12, 10], t: [50, 34, 22, 13] },
    m: { kind: 'wheeled', L: 7.3, W: 2.95, H: 1.38, clr: .50,
      axles: [-2.35, -.78, .78, 2.35], wr: .58, engine: 'rear', nose: 1.42,
      tur: { shape: 'bismarck', z: .12, w: 2.24, l: 2.56, h: .88 },
      gun: { len: 3.35, r: 0.058, brake: 0, mant: 'box' }, style: 'rooikat' }
  },
  {
    name: 'MTTD', template: 'Rooikat 76', col: 0, rank: 5,
    br: 8.7, parent: 'Bismarck', rp: 210000, sl: 560000, year: 1990,
    type: 'Turret technology demonstrator',
    desc: 'Medium Turret Technology Demonstrator associated with the Rooikat development family.',
    mass: 29, fuel: 600, power: 540, vmax: 88, vrev: 24, trav: 32, impact: 148,
    armor: { h: [52, 34, 22, 13, 11], t: [58, 38, 25, 15] },
    m: { kind: 'wheeled', L: 7.1, W: 2.9, H: 1.34, clr: .49,
      axles: [-2.28, -.76, .76, 2.28], wr: .57, engine: 'rear', nose: 1.4,
      tur: { shape: 'mttdTurret', z: .18, w: 2.42, l: 2.78, h: .78 },
      gun: { len: 3.55, r: 0.058, brake: 0, mant: 'box' }, style: 'rooikat' }
  },
  {
    name: 'Concept 1', template: 'Rooikat 76', col: 0, rank: 1,
    br: 1.8, parent: null, rp: 2400, sl: 3500, year: 1976,
    type: 'Experimental main battle tank',
    desc: 'Fictional arcade interpretation of an early South African concept tank, restored with its original TTD-style tracked silhouette.',
    mass: 18, fuel: 380, power: 330, vmax: 90, vrev: 24, trav: 24, impact: 62,
    armor: { h: [27, 19, 13, 8, 7], t: [28, 20, 14, 9] },
    m: { kind: 'tracked', L: 7.8, W: 3.55, H: 1.1, clr: .5,
      rw: 6, wr: .37, tw: .58, sus: 'torsion', spr: 'rear', rr: 3, sr: .32,
      engine: 'rear', skirt: 1,
      tur: { shape: 'ttd', z: .28, w: 2.8, l: 3.8, h: .76 },
      gun: { len: 5.35, r: .075, brake: 0, fume: .55, sleeve: 1, mant: 'none' }, style: 'ttd' }
  },
  {
    name: 'Concept 2', template: 'Rooikat 76', col: 0, rank: 2,
    br: 4.7, parent: 'Concept 1', rp: 12000, sl: 19000, year: 1977,
    type: 'Experimental main battle tank',
    desc: 'Fictional arcade successor to Concept 1, restored with its original tracked hull and Olifant-style turret.',
    mass: 19, fuel: 390, power: 350, vmax: 93, vrev: 25, trav: 26, impact: 80,
    armor: { h: [32, 22, 15, 9, 8], t: [34, 23, 16, 10] },
    m: { kind: 'tracked', L: 8.0, W: 3.62, H: 1.08, clr: .52,
      rw: 6, wr: .38, tw: .60, sus: 'torsion', spr: 'rear', rr: 3, sr: .32,
      engine: 'rear', skirt: 1,
      tur: { shape: 'olifant2', z: .34, w: 2.9, l: 3.9, h: .9 },
      gun: { len: 5.5, r: .078, brake: 0, fume: .55, sleeve: 1, mant: 'box' }, style: 'ttd' }
  },
  {
    name: 'Concept 3', template: 'Rooikat 76', col: 0, rank: 3,
    br: 6.7, parent: 'Concept 2', rp: 42000, sl: 120000, year: 1979,
    type: 'Experimental main battle tank',
    desc: 'Fictional arcade successor to Concept 2, restored with its original tracked hull and Chieftain-style turret.',
    mass: 20, fuel: 410, power: 365, vmax: 94, vrev: 26, trav: 27, impact: 94,
    armor: { h: [36, 24, 16, 10, 9], t: [38, 25, 17, 11] },
    m: { kind: 'tracked', L: 8.2, W: 3.7, H: 1.08, clr: .53,
      rw: 6, wr: .39, tw: .62, sus: 'torsion', spr: 'rear', rr: 3, sr: .32,
      engine: 'rear', skirt: 1,
      tur: { shape: 'chieftain', z: .32, w: 2.95, l: 4.0, h: .82 },
      gun: { len: 5.65, r: .08, brake: 0, fume: .55, sleeve: 1, mant: 'none' }, style: 'ttd' }
  },
  {
    name: 'Skokiaan', template: 'Semel', col: 2, rank: 1,
    br: 4.3, parent: null, rp: 2400, sl: 3500, year: 1973,
    type: 'Tracked modernisation prototype',
    desc: 'Centurion modernisation project represented by a distinct tracked vehicle design.',
    mass: 48, fuel: 900, power: 690, vmax: 48, vrev: 12, trav: 20, impact: 88,
    armor: { h: [40, 28, 20, 12, 10], t: [46, 30, 21, 13] },
    m: { kind: 'tracked', L: 7.15, W: 3.18, H: 1.16, clr: .46,
      rw: 6, wr: .34, tw: .55, sus: 'horstmann', spr: 'rear', rr: 3, sr: .32,
      engine: 'rear', skirt: 1,
      tur: { shape: 'skokiaan', z: .18, w: 2.34, l: 2.95, h: .86 },
      gun: { len: 4.25, r: 0.062, brake: 0, mant: 'box' }, style: 'centurion' }
  },
  {
    name: 'G6 Rhino', template: 'Rooikat 76', col: 3, rank: 1,
    br: 4.7, parent: null, rp: 2400, sl: 3500, year: 1980,
    type: 'Self-propelled artillery vehicle',
    desc: 'South African wheeled self-propelled artillery vehicle.',
    mass: 34, fuel: 720, power: 600, vmax: 74, vrev: 18, trav: 26, impact: 112,
    armor: { h: [45, 30, 20, 11, 10], t: [48, 32, 22, 12] },
    m: { kind: 'wheeled', L: 8.0, W: 3.35, H: 1.55, clr: .52,
      axles: [-2.4, 0, 2.4], wr: .62, engine: 'front', nose: 1.45,
      tur: { shape: 'g6Howitzer', z: -.68, w: 2.52, l: 3.18, h: 1.08 },
      gun: { len: 5.7, r: 0.082, brake: 2, fume: .62, mant: 'box' }, style: 'rooikat' }
  },
  {
    name: 'T6 Turret', template: 'Semel', col: 3, rank: 2,
    br: 6.7, parent: 'G6 Rhino', rp: 12000, sl: 19000, year: 1990,
    type: 'Turret technology demonstrator',
    desc: 'Turret development project mounted on a tracked test chassis.',
    mass: 37, fuel: 760, power: 640, vmax: 58, vrev: 14, trav: 26, impact: 128,
    armor: { h: [48, 32, 22, 12, 10], t: [55, 36, 24, 14] },
    m: { kind: 'tracked', L: 6.9, W: 3.18, H: 1.2, clr: .46,
      rw: 6, wr: .35, tw: .56, sus: 'horstmann', spr: 'rear', rr: 3, sr: .32,
      engine: 'rear', skirt: 1,
      tur: { shape: 't6Turret', z: .12, w: 2.52, l: 3.05, h: .88 },
      gun: { len: 4.15, r: 0.062, brake: 0, mant: 'box' }, style: 'centurion' }
  },
  {
    name: 'T5-52 Condor', template: 'Rooikat 76', col: 3, rank: 3,
    br: 7.7, parent: 'T6 Turret', rp: 42000, sl: 120000, year: 2018,
    type: 'Truck-mounted artillery project',
    desc: 'Truck-mounted artillery-system project on a wheeled carrier platform.',
    mass: 28, fuel: 680, power: 570, vmax: 82, vrev: 20, trav: 28, impact: 145,
    armor: { h: [42, 28, 18, 10, 9], t: [46, 30, 20, 11] },
    m: { kind: 'wheeled', L: 7.8, W: 2.82, H: 1.72, clr: .54,
      axles: [-2.35, -.78, .78, 2.35], wr: .58, engine: 'front', nose: 1.35,
      tur: { shape: 't5Howitzer', z: -.34, w: 2.0, l: 2.5, h: 1.12 },
      gun: { len: 6.0, r: 0.080, brake: 2, fume: .62, mant: 'box' }, style: 'bosvark' }
  },
  {
    name: 'Cactus', template: 'Bosvark AA', col: 3, rank: 1,
    br: 4.0, parent: null, rp: 2400, sl: 3500, year: 1971,
    type: 'Air-defence support vehicle',
    desc: 'Air-defence system support vehicle on a compact wheeled platform.',
    mass: 12, fuel: 300, power: 230, vmax: 72, vrev: 18, trav: 22, impact: 62,
    armor: { h: [26, 18, 12, 8, 7], t: [28, 19, 13, 9] },
    m: { kind: 'wheeled', L: 5.55, W: 2.44, H: 1.24, clr: .43,
      axles: [-1.65, 1.65], wr: .48, engine: 'front', nose: 1.05,
      tur: { shape: 'cactusLauncher', z: -.36, w: 1.48, l: 1.7, h: .72 },
      gun: { len: 0, r: 0.044, brake: 0, mant: 'none' }, style: 'bosvark' }
  },
  {
    name: 'Ystervark', template: 'Bosvark AA', col: 3, rank: 2,
    br: 4.3, parent: 'Cactus', rp: 12000, sl: 19000, year: 1980,
    type: 'Air-defence support vehicle',
    desc: 'Locally adapted mobile support vehicle associated with air-defence units.',
    mass: 15, fuel: 350, power: 285, vmax: 76, vrev: 20, trav: 24, impact: 82,
    armor: { h: [31, 21, 14, 9, 8], t: [34, 23, 15, 10] },
    m: { kind: 'wheeled', L: 5.85, W: 2.5, H: 1.38, clr: .44,
      axles: [-1.75, 1.75], wr: .50, engine: 'front', nose: 1.08,
      tur: { shape: 'ystervarkAA', z: .12, w: 1.72, l: 1.94, h: .78 },
      gun: { len: 2.15, r: 0.046, brake: 0, dual: 1, mant: 'flat' }, style: 'bosvark' }
  },
  {
    name: 'ZA-35', template: 'Rooikat 76', col: 3, rank: 3,
    br: 6.7, parent: 'Ystervark', rp: 42000, sl: 120000, year: 1990,
    type: 'Air-defence development vehicle',
    desc: 'South African air-defence development associated with the Rooikat-family platform.',
    mass: 27, fuel: 570, power: 510, vmax: 88, vrev: 24, trav: 30, impact: 106,
    armor: { h: [42, 28, 19, 11, 9], t: [46, 31, 21, 12] },
    m: { kind: 'wheeled', L: 7.0, W: 2.88, H: 1.58, clr: .50,
      axles: [-2.25, -.75, .75, 2.25], wr: .57, engine: 'rear', nose: 1.35,
      tur: { shape: 'za35Radar', z: -.12, w: 2.22, l: 2.52, h: 1.08 },
      gun: { len: 3.55, r: 0.070, brake: 1, dual: 1, mant: 'box' }, style: 'rooikat' }
  }
];

const ZA_ADDITIONAL_ARMAMENTS = Object.freeze({
  'SARC Mk VI': { basis: 'Marmon-Herrington Mk IV' },
  'Cheetah Mk.I': { basis: 'Rooikat 76' },
  'Cheetah Mk.II': { basis: 'Rooikat 76' },
  'Bismarck': { basis: 'Rooikat 76' },
  'MTTD': { basis: 'Rooikat 76' },
  'Concept 1': { basis: 'Rooikat 76' },
  'Concept 2': { basis: 'Rooikat 76' },
  'Concept 3': { basis: 'Rooikat 76' },
  'Skokiaan': { basis: 'Semel' },
  'G6 Rhino': {
    basis: 'G6-45 / G5-45',
    gun: (impact) => ({
      name: '155 mm G5-45 self-propelled howitzer',
      reload: 10,
      dep: [-5, 70],
      hi: 1,
      ammo: [{ t: 'HE', n: '155 mm HE shell', pen: impact, blastRadius: 7.5, blastDamage: 125, c: 18 }]
    }),
    mg: MG('7.62 mm commander machine gun', '7.62 mm', 12, 1000, 12, 'roof'),
    note: '155 mm armament; ammunition performance is game-balanced.'
  },
  'T6 Turret': { basis: 'Semel' },
  'T5-52 Condor': {
    basis: 'T5-52 / G5-2000',
    mg: null,
    gun: (impact) => ({
      name: '155 mm G5-2000/52 howitzer',
      reload: 9,
      dep: [-5, 70],
      hi: 1,
      ammo: [{ t: 'HE', n: '155 mm HE shell', pen: impact, blastRadius: 8, blastDamage: 140, c: 18 }]
    }),
    note: '155 mm armament; no secondary machine gun is assigned, and ammunition performance is game-balanced.'
  },
  'Cactus': {
    basis: 'Cactus-style short-range air-defence system',
    mg: null,
    gun: (impact) => ({
      name: 'Cactus short-range SAM launcher (game interpretation)',
      reload: 7,
      mag: 4,
      rof: 1,
      dep: [-8, 85],
      ammo: [{ t: 'ATGM', n: 'Cactus SAM (game interpretation)', pen: impact, c: 12 }]
    }),
    note: 'Game-interpreted missile launcher; no secondary machine gun is assigned.'
  },
  'Ystervark': {
    basis: 'Bosvark AA',
    mg: null,
    gun: (impact) => ({
      name: 'Twin 20 mm AA autocannons (game interpretation)',
      reload: 4.5,
      dep: [-8, 85],
      mag: 40,
      rof: 12,
      ammo: [
        { t: 'AC_AP', n: '20 mm AP-T', pen: impact, c: 240 },
        { t: 'AC_HE', n: '20 mm HEI', pen: 4, c: 360 }
      ]
    }),
    note: 'The autocannon fit is a game interpretation; no secondary machine gun is assigned.'
  },
  'ZA-35': {
    basis: 'Rooikat 76',
    mg: null,
    gun: (impact) => ({
      name: 'Twin 35 mm Oerlikon GDF autocannons',
      reload: 5,
      dep: [-5, 85],
      mag: 40,
      rof: 8,
      ammo: [
        { t: 'AC_AP', n: '35 mm AP-T', pen: impact, c: 260 },
        { t: 'AC_HE', n: '35 mm HEI', pen: 6, c: 340 }
      ]
    }),
    note: '35 mm armament; no secondary machine gun is assigned, and ammunition performance is game-balanced.'
  }
});

const cloneBalancedGun = (gun, impact) => {
  const maxPen = Math.max(1, ...gun.ammo.map((ammo) => Number(ammo.pen) || 0));
  const penScale = impact / maxPen;
  return {
    ...gun,
    dep: [...gun.dep],
    ammo: gun.ammo.map((ammo) => ({
      ...ammo,
      pen: Math.round((Number(ammo.pen) || 0) * penScale)
    }))
  };
};

for (const spec of ZA_ADDITIONAL_ARCADE_VEHICLES) {
  const { name, template, impact, ...fields } = spec;
  const armament = ZA_ADDITIONAL_ARMAMENTS[name];
  if (!armament) throw new Error('Missing South African armament profile: ' + name);
  makeZAArcadeVehicle(name, template, {
    ...fields,
    cat: 'army',
    crew: ['Commander', 'Gunner', 'Driver'],
    engine: { name: 'Fictional arcade drive unit', hp: fields.power, rpm: 0 },
    trans: { name: 'Arcade driving simulation', gears: 'Game-only drivetrain' }
  });
  const vehicle = VEH[name];
  const basis = VEH[armament.basis] || VEH[template];
  vehicle.gun = armament.gun
    ? armament.gun(impact)
    : cloneBalancedGun(basis.gun, impact);
  vehicle.mg = armament.mg !== undefined
    ? armament.mg ? { ...armament.mg } : null
    : basis.mg ? { ...basis.mg } : null;
  vehicle.sec = null;
  vehicle.armamentNote = armament.note ||
    'Armament is a game interpretation based on ' + armament.basis + '; performance values are balance-tuned.';
  vehicle.desc += ' Movement, protection and weapon performance are game-balance values. ' + vehicle.armamentNote;
}

// Original ground-vehicle concepts. Their exterior recipes use the
// existing tracked / wheeled builders; the primary system is arcade-only.
const ZA_GROUND_CONCEPTS = [
  {
    name: 'Kokerboom Mk.I', template: 'T-26',
    col: 2, rank: 1, br: 2.0, type: 'Fictional light tank concept',
    rp: 1800, sl: 3200, mass: 13.8, fuel: 260, power: 245, vmax: 46, vrev: 9, trav: 24, impact: 78,
    armor: { h: [28, 18, 14, 10, 8], t: [34, 22, 16, 12] },
    desc: 'Fictional early South African light-tank concept. Compact tracked hull, small rounded turret and simple arcade handling.',
    m: { L: 4.9, W: 2.55, H: 1.08, clr: .37, rw: 6, wr: .34, tw: .42, sus: 'torsion', spr: 'rear',
      tur: { shape: 'zaCompactRound', z: .04, w: 1.52, l: 1.96, h: .64 },
      gun: { len: 2.45, r: .052, brake: 0, mant: 'flat' }, style: 'zaScout' }
  },
  {
    name: 'Kudu Scout Mk.I', template: 'Concept 1',
    col: 0, rank: 1, br: 1.8, type: 'Fictional reconnaissance car concept',
    rp: 1600, sl: 2900, mass: 8.6, fuel: 220, power: 165, vmax: 92, vrev: 24, trav: 28, impact: 55,
    armor: { h: [18, 12, 10, 8, 6], t: [18, 12, 10, 8] },
    desc: 'Fictional compact scout vehicle for the South African game tree. Lightweight wheeled silhouette and fast arcade mobility.',
    m: { L: 5.0, W: 2.25, H: 1.18, clr: .39, axles: [-1.35, 1.35], wr: .47,
      tur: { shape: 'eland', z: .05, w: 1.38, l: 1.55, h: .56 },
      gun: { len: 1.65, r: .04, brake: 0, mant: 'flat' }, style: 'concept1' }
  },
  {
    name: 'Bergkat AA Mk.I', template: 'Bosvark AA',
    col: 3, rank: 1, br: 2.3, type: 'Fictional support vehicle concept',
    rp: 2100, sl: 3600, mass: 15.5, fuel: 340, power: 310, vmax: 68, vrev: 16, trav: 65, impact: 66,
    armor: { h: [22, 16, 12, 10, 8], t: [20, 16, 12, 10] },
    desc: 'Fictional early support-vehicle concept with a compact high-visibility upper module. Arcade-only performance values.',
    m: { L: 6.2, W: 2.55, H: 1.58, clr: .43, axles: [-1.8, 1.8], wr: .52,
      tur: { shape: 'shilka', z: -.12, w: 1.72, l: 1.9, h: .72 },
      gun: { len: 1.5, r: .026, dual: 1, brake: 0 }, style: 'concept2' }
  },
  {
    name: 'Karoo AA Mk.II', template: 'ZSU-23-4 Shilka',
    col: 3, rank: 2, parent: 'Bergkat AA Mk.I', br: 4.8, type: 'Fictional tracked support vehicle',
    rp: 7800, sl: 14500, mass: 19.5, fuel: 480, power: 390, vmax: 58, vrev: 12, trav: 70, impact: 118,
    armor: { h: [32, 20, 14, 10, 8], t: [28, 18, 14, 10] },
    desc: 'Fictional second-generation tracked support design with a broad, low turret. The in-game system uses abstract arcade ratings.',
    m: { L: 6.35, W: 3.08, H: 1.02, clr: .4, rw: 6, wr: .34, tw: .5, sus: 'torsion',
      tur: { shape: 'shilka', z: -.18, w: 2.52, l: 2.72, h: .78 },
      gun: { len: 1.9, r: .024, quad: 1, brake: 0 }, style: 'shilka' }
  },
  {
    name: 'Kalahari MBT Mk.IV', template: 'Olifant Mk2',
    col: 2, rank: 4, parent: 'Highveld Mk.III', br: 9.6, type: 'Fictional main battle tank concept',
    rp: 104000, sl: 275000, mass: 57, fuel: 1180, power: 980, vmax: 60, vrev: 15, trav: 26, impact: 285,
    armor: { h: [142, 68, 42, 32, 36], t: [260, 115, 82, 48] },
    desc: 'Fictional South African main-battle-tank concept with a compact angular turret and revised tracked hull. Arcade-only ratings.',
    m: { L: 7.95, W: 3.45, H: 1.12, clr: .49, rw: 6, wr: .36, tw: .58,
      tur: { shape: 'zaAngledMedium', z: .42, w: 2.7, l: 3.55, h: .88 },
      gun: { len: 5.0, r: .072, brake: 0, fume: .55, sleeve: 1, mant: 'box' }, style: 'zaModern' }
  },
  {
    name: 'Rooiveld SPAA Mk.IV', template: 'ZSU-23-4 Shilka',
    col: 3, rank: 4, parent: 'Bosvark AA', br: 8.8, type: 'Fictional tracked support vehicle',
    rp: 92000, sl: 240000, mass: 25, fuel: 560, power: 610, vmax: 64, vrev: 16, trav: 72, impact: 235,
    armor: { h: [48, 28, 18, 12, 10], t: [42, 26, 18, 12] },
    desc: 'Fictional late-generation tracked support design with a raised sensor-like turret silhouette. All combat ratings are invented for the game.',
    m: { L: 6.85, W: 3.22, H: 1.12, clr: .43, rw: 6, wr: .35, tw: .54,
      tur: { shape: 'shilka', z: -.2, w: 2.78, l: 2.95, h: .9 },
      gun: { len: 2.0, r: .025, quad: 1, brake: 0 }, style: 'shilka' }
  },
  {
    name: 'Aardwolf Concept Mk.IV', template: 'TTD',
    col: 4, rank: 4, parent: 'Thornveld Mk.III', br: 9.8, type: 'Fictional heavy tank concept',
    rp: 112000, sl: 295000, mass: 61, fuel: 1300, power: 1080, vmax: 62, vrev: 18, trav: 28, impact: 300,
    armor: { h: [155, 76, 45, 34, 40], t: [285, 125, 88, 52] },
    desc: 'Fictional heavy tracked concept designed exclusively for the game, with a broad hull and sharply faceted turret.',
    m: { L: 8.0, W: 3.58, H: 1.16, clr: .5, rw: 6, wr: .38, tw: .6,
      tur: { shape: 'zaHeavyFaceted', z: .28, w: 2.92, l: 3.95, h: .82 },
      gun: { len: 5.2, r: .076, brake: 0, sleeve: 1, mant: 'none' }, style: 'zaHeavy' }
  },
  {
    name: 'Ndlovu MBT Mk.V', template: 'TTD',
    col: 2, rank: 5, parent: 'Kalahari MBT Mk.IV', br: 10.5, type: 'Fictional main battle tank concept',
    rp: 190000, sl: 510000, mass: 62, fuel: 1380, power: 1180, vmax: 67, vrev: 20, trav: 34, impact: 355,
    armor: { h: [178, 82, 48, 38, 44], t: [315, 142, 95, 58] },
    desc: 'Fictional Rank V South African main-battle-tank design with a low angular turret and wider tracked stance. Arcade-only ratings.',
    m: { L: 8.15, W: 3.62, H: 1.1, clr: .51, rw: 6, wr: .39, tw: .62,
      tur: { shape: 'zaModernLow', z: .3, w: 2.98, l: 4.05, h: .78 },
      gun: { len: 5.35, r: .078, brake: 0, sleeve: 1, mant: 'none' }, style: 'zaModern' }
  },
  {
    name: 'Mamba IFV Mk.V', template: 'Badger Fire Support',
    col: 1, rank: 5, parent: 'Badger Fire Support', br: 9.8, type: 'Fictional infantry fighting vehicle',
    rp: 176000, sl: 470000, mass: 29, fuel: 570, power: 640, vmax: 108, vrev: 32, trav: 48, impact: 240,
    armor: { h: [52, 28, 18, 14, 12], t: [45, 24, 16, 12] },
    desc: 'Fictional fast wheeled infantry vehicle with a compact remote-looking turret shell. Gameplay values are deliberately invented.',
    m: { L: 7.8, W: 2.92, H: 1.68, clr: .52, axles: [-2.55, -1.15, .85, 2.25], wr: .64,
      tur: { shape: 'badger', z: -.38, w: 1.92, l: 2.25, h: .68 },
      gun: { len: 2.35, r: .045, brake: 0, mant: 'box' }, style: 'badger' }
  },
  {
    name: 'Korhaan SPAA Mk.V', template: 'Bosvark AA',
    col: 3, rank: 5, parent: 'Rooiveld SPAA Mk.IV', br: 10.1, type: 'Fictional wheeled support vehicle',
    rp: 181000, sl: 485000, mass: 27, fuel: 620, power: 690, vmax: 102, vrev: 28, trav: 78, impact: 265,
    armor: { h: [58, 32, 20, 16, 14], t: [54, 30, 20, 14] },
    desc: 'Fictional high-rank wheeled support vehicle. Its sensor-like upper structure and all gameplay ratings are original inventions.',
    m: { L: 7.7, W: 2.85, H: 1.82, clr: .5, axles: [-2.35, -1.15, 1.1, 2.35], wr: .62,
      tur: { shape: 'shilka', z: -.12, w: 1.9, l: 2.05, h: .78 },
      gun: { len: 1.8, r: .024, dual: 1, brake: 0 }, style: 'concept3' }
  },
  {
    name: 'Aardwolf Heavy Mk.V', template: 'TTD',
    col: 4, rank: 5, parent: 'Aardwolf Concept Mk.IV', br: 10.8, type: 'Fictional heavy tank concept',
    rp: 205000, sl: 545000, mass: 65, fuel: 1420, power: 1240, vmax: 65, vrev: 19, trav: 30, impact: 380,
    armor: { h: [188, 88, 52, 40, 48], t: [335, 150, 102, 62] },
    desc: 'Fictional heavy concept branch for the South African tree. Its entire profile and arcade ratings are original to SA Tank Battle.',
    m: { L: 8.25, W: 3.7, H: 1.18, clr: .52, rw: 6, wr: .4, tw: .64,
      tur: { shape: 'zaHeavyWide', z: .25, w: 3.08, l: 4.1, h: .88 },
      gun: { len: 5.4, r: .08, brake: 0, sleeve: 1, mant: 'none' }, style: 'zaHeavy' }
  }
];

if (false) for (const spec of ZA_GROUND_CONCEPTS) {
  const { name, template, ...fields } = spec;
  makeZAArcadeVehicle(name, template, {
    ...fields, cat: 'army',
    crew: ['Commander', 'Gunner', 'Driver', ...(fields.mass > 30 ? ['Loader'] : [])],
    engine: { name: 'Fictional arcade powerpack', hp: fields.power, rpm: 0 },
    trans: { name: 'Fictional game transmission', gears: 'Arcade simulation' }
  });
}

// Each South African Army line is a strict chain: every vehicle after the
// first requires the exact vehicle immediately before it in that branch.
// Root vehicles are the first entries of independent research lines.
const ZA_ARMY_RESEARCH_LINES = Object.freeze([
  { column: 0, vehicles: ['Marmon-Herrington Mk IV', 'Eland 20', 'Eland-90', 'Rooikat 76', 'Rooikat 105'] },
  { column: 1, vehicles: ['SARC Mk VI', 'Cheetah Mk.I', 'Cheetah Mk.II', 'Bismarck', 'MTTD'] },
  { column: 1, vehicles: ['Concept 1', 'Concept 2', 'Concept 3'] },
  { column: 2, vehicles: ['Eland 60', 'Ratel 60', 'Ratel 20', 'Ratel-90', 'Ratel ZT3', 'Badger Fire Support'] },
  { column: 3, vehicles: ['Skokiaan', 'Semel', 'Olifant Mk1A', 'Olifant Mk1B', 'Olifant Mk2', 'TTD'] },
  { column: 4, vehicles: ['G6 Rhino', 'T6 Turret', 'T5-52 Condor'] },
  { column: 5, vehicles: ['Cactus', 'Ystervark'] },
  { column: 5, vehicles: ['Bosvark AA', 'ZA-35'] }
]);

for (const { column, vehicles } of ZA_ARMY_RESEARCH_LINES) {
  const root = VEH[vehicles[0]];
  if (!root || root.nat !== 'ZA' || root.cat !== 'army') {
    throw new Error('Missing South African Army research-line root: ' + vehicles[0]);
  }
  root.col = column;
  root.parent = null;
  for (let i = 1; i < vehicles.length; i++) {
    const previousName = vehicles[i - 1];
    const currentName = vehicles[i];
    const previous = VEH[previousName];
    const current = VEH[currentName];
    if (!previous || !current) throw new Error('Missing South African Army research-line vehicle: ' + previousName + ' -> ' + currentName);
    if (previous.nat !== 'ZA' || current.nat !== 'ZA' || previous.cat !== 'army' || current.cat !== 'army') {
      throw new Error('Invalid South African Army research-line link: ' + previousName + ' -> ' + currentName);
    }
    current.col = column;
    current.parent = previousName;
  }
}

const placedZAArmyVehicles = new Set(ZA_ARMY_RESEARCH_LINES.flatMap((line) => line.vehicles));
const unplacedZAArmyVehicles = Object.keys(VEH).filter((name) =>
  VEH[name].nat === 'ZA' && VEH[name].cat === 'army' && !placedZAArmyVehicles.has(name)
);
if (unplacedZAArmyVehicles.length) {
  throw new Error('South African Army vehicles missing from the research tree: ' + unplacedZAArmyVehicles.join(', '));
}

// Aircraft design helper: visual silhouettes come from the procedural plane
// builder; livery, wing proportions and arcade ratings are specific to each design.
const makeZAPlane = (name, template, spec) => {
  const baseM = VEH[template].m;
  const prop = baseM.nose === 'prop' || baseM.nose === 'radial';
  const palette = spec.palette || [0x65765b, 0x424f3b];
  const scale = spec.scale || 1;
  const spanBias = 0.92 + (spec.seed % 5) * 0.045;
  const sweepBias = 0.90 + (spec.seed % 3) * 0.12;
  const finBias = 0.94 + (spec.col % 4) * 0.035;
  const tailBias = 0.94 + (spec.rank % 3) * 0.035;
  const radiusBias = 0.94 + (spec.seed % 4) * .035;
  const aircraftNose = prop ? 'prop' : (spec.rank >= 4 ? 'cone' : baseM.nose);
  const noseRadius = { prop: .72, radial: .95, solid: .04, intake: .82, cone: .62 }[aircraftNose] || .62;
  const tailRatio = Math.max(.14, Math.min(.48, (baseM.tailR * scale * tailBias) / (baseM.r * radiusBias)));
  const bodyProfile = [
    [0, tailRatio * .42],
    [.04, tailRatio],
    [.15, .44 + ((spec.seed * 3) % 5) * .018],
    [.32, .70 + ((spec.seed * 5) % 7) * .018],
    [.50, .90 + ((spec.seed * 2) % 5) * .018],
    [.62, 1],
    [.74, .96 + ((spec.col + spec.rank) % 5) * .018],
    [.84, .82 + ((spec.seed + spec.rank) % 5) * .018],
    [1 - baseM.noseL * .8, .74 + ((spec.col * 2 + spec.rank) % 4) * .018],
    [1 - baseM.noseL * .4, .50 + ((spec.seed + spec.col) % 4) * .018],
    [1, noseRadius]
  ];
  const m = {
    len: baseM.len * scale,
    r: baseM.r * radiusBias,
    bodyProfile,
    hs: baseM.hs * (0.96 + (spec.col % 3) * .025),
    nose: prop ? 'prop' : (spec.rank >= 4 ? 'cone' : baseM.nose),
    noseL: baseM.noseL * (0.94 + (spec.rank % 3) * .04),
    tailR: baseM.tailR * scale * tailBias,
    canopy: baseM.canopy.map((v, i) => v * (i < 2 ? scale : 1)),
    seats: baseM.seats.slice(),
    wing: {
      ...baseM.wing,
      span: baseM.wing.span * spanBias,
      sweep: baseM.wing.sweep * sweepBias,
      cr: baseM.wing.cr * scale,
      ct: baseM.wing.ct * (0.94 + (spec.col % 3) * .04),
      th: baseM.wing.th * (0.96 + (spec.rank % 3) * .035),
      dih: (baseM.wing.dih || 0) + (spec.col - 2) * .35
    },
    fin: baseM.fin ? {
      ...baseM.fin,
      z: baseM.fin.z * scale,
      cr: baseM.fin.cr * finBias,
      ct: baseM.fin.ct * finBias,
      h: baseM.fin.h * (0.95 + (spec.rank % 3) * .045),
      sweep: baseM.fin.sweep * sweepBias
    } : baseM.fin,
    stab: baseM.stab ? {
      ...baseM.stab,
      z: baseM.stab.z * scale,
      span: baseM.stab.span * tailBias,
      cr: baseM.stab.cr * finBias,
      ct: baseM.stab.ct * finBias,
      y: baseM.stab.y * (0.96 + (spec.rank % 2) * .04)
    } : baseM.stab,
    livery: {
      a: palette[0], b: palette[1], pat: 1, under: 0x9daeb5,
      roundel: 'saaf', code: spec.code
    }
  };
  if (prop && baseM.prop) m.prop = { ...baseM.prop, r: baseM.prop.r * scale };
  if (baseM.canard) m.canard = { ...baseM.canard, span: baseM.canard.span * scale };
  makeZAArcadeVehicle(name, template, {
    ...spec, cat: 'air', m,
    crew: ['Pilot'],
    engine: prop
      ? { name: 'Fictional arcade piston unit', hp: spec.power, thrust: 0, rpm: 0 }
      : { name: 'Fictional arcade turbine unit', hp: 0, thrust: spec.power, rpm: 0 },
    trans: { name: 'Aircraft control simulation', gears: 'Arcade flight model' },
    gun: undefined,
    armor: { h: [8, 5, 4, 4, 4], t: [4, 4, 4, 4] },
    vrev: 0,
    vstall: spec.vstall || 155,
    fuel: spec.fuel || 1800
  });
}
const ZA_AIR_LINES = [
  { col: 0, entries: [
    ['Karoo Trainer Mk.I', 1, null, 'Spitfire LF Mk IXe', 'Fictional prop trainer'],
    ['Kestrel Jet Mk.II', 2, 'Karoo Trainer Mk.I', 'Impala Mk I', 'Fictional jet trainer'],
    ['Cheetah Interceptor Mk.IV', 4, 'Impala Mk II', 'Cheetah C', 'Fictional interceptor']
  ]},
  { col: 1, entries: [
    ['Sarie Mk.I', 1, null, 'Spitfire LF Mk IXe', 'Fictional prop fighter'],
    ['Valkyrie Mk.II', 2, 'Sarie Mk.I', 'Impala Mk I', 'Fictional jet trainer'],
    ['Bateleur Mk.III', 3, 'Valkyrie Mk.II', 'Impala Mk II', 'Fictional light attack aircraft'],
    ['Kiewiet Mk.IV', 4, 'Bateleur Mk.III', 'Cheetah C', 'Fictional multirole fighter'],
    ['Osprey Mk.V', 5, 'Kiewiet Mk.IV', 'Cheetah C', 'Fictional advanced fighter']
  ]},
  { col: 2, entries: [
    ['Dassie Mk.I', 1, null, 'Spitfire LF Mk IXe', 'Fictional prop scout aircraft'],
    ['Mamba Jet Mk.II', 2, 'Dassie Mk.I', 'Impala Mk I', 'Fictional trainer aircraft'],
    ['Maroela Mk.III', 3, 'Mamba Jet Mk.II', 'Impala Mk II', 'Fictional strike aircraft'],
    ['Stormkloof Mk.IV', 4, 'Maroela Mk.III', 'Cheetah C', 'Fictional strike fighter'],
    ['Bergwind Mk.V', 5, 'Stormkloof Mk.IV', 'Cheetah C', 'Fictional advanced strike aircraft']
  ]},
  { col: 3, entries: [
    ['Pofadder Mk.I', 1, null, 'Spitfire LF Mk IXe', 'Fictional prop interceptor'],
    ['Rooibos Mk.II', 2, 'Pofadder Mk.I', 'Impala Mk I', 'Fictional jet trainer'],
    ['Blits Mk.III', 3, 'Rooibos Mk.II', 'Impala Mk II', 'Fictional fast attack aircraft'],
    ['Vuurvalk Mk.IV', 4, 'Blits Mk.III', 'Cheetah C', 'Fictional fighter'],
    ['Thunderbird Mk.V', 5, 'Vuurvalk Mk.IV', 'Cheetah C', 'Fictional advanced fighter']
  ]},
  { col: 4, entries: [
    ['Thistle Mk.I', 1, null, 'Spitfire LF Mk IXe', 'Fictional prototype aircraft'],
    ['Skua Mk.II', 2, 'Thistle Mk.I', 'Impala Mk I', 'Fictional jet prototype'],
    ['Geelvink Mk.III', 3, 'Skua Mk.II', 'Impala Mk II', 'Fictional concept fighter'],
    ['Kalahari Falcon Mk.IV', 4, 'Geelvink Mk.III', 'Cheetah C', 'Fictional concept interceptor'],
    ['Highveld Phantom Mk.V', 5, 'Kalahari Falcon Mk.IV', 'Cheetah C', 'Fictional advanced concept fighter']
  ]}
];
const ZA_AIR_PALETTES = [
  [0x66765b, 0x404b39], [0x9b8b64, 0x5b6248], [0x75838a, 0x4f5c62],
  [0x82765d, 0x4b5346], [0x6c7e70, 0x384b42], [0xa18b62, 0x62634c]
];
if (false) for (const line of ZA_AIR_LINES) {
  for (const [name, rank, parent, template, type] of line.entries) {
    const seed = line.col * 7 + rank;
    const scale = 0.88 + line.col * .025 + rank * .012;
    makeZAPlane(name, template, {
      col: line.col, rank, parent, br: [0, 2.4, 4.5, 7.2, 9.3, 10.6][rank],
      type, rp: [0, 2400, 9200, 36000, 98000, 188000][rank],
      sl: [0, 3600, 16000, 90000, 260000, 510000][rank],
      mass: Math.round((template === 'Spitfire LF Mk IXe' ? 3.4 : template === 'Impala Mk I' || template === 'Impala Mk II' ? 5.4 : 12.8) * scale * 10) / 10,
      power: template === 'Spitfire LF Mk IXe' ? 1450 + seed * 9 : 24 + rank * 8 + line.col * 2,
      vmax: [0, 560, 780, 930, 1250, 1480][rank] + line.col * 7,
      vstall: [0, 142, 165, 178, 205, 225][rank],
      fuel: 900 + rank * 420 + line.col * 55,
      impact: 48 + rank * 42 + line.col * 5,
      rof: 12 + rank * 2,
      seed,
      scale,
      code: 'ZA-' + String(line.col + 1) + String(rank) + String(seed).padStart(2, '0'),
      palette: ZA_AIR_PALETTES[(line.col + rank) % ZA_AIR_PALETTES.length]
    });
  }
}

// The first line is completed by the existing SA-service aircraft; connect
// those records into the same column without changing their saved vehicle keys.
VEH['Impala Mk I'].parent = null;
VEH['Impala Mk II'].parent = 'Impala Mk I';
VEH['Cheetah C'].parent = 'Impala Mk II';

// Helicopter concepts use the existing procedural rotorcraft builder, with
// original body proportions, colours and entirely fictional arcade values.
const makeZAHeli = (name, template, spec) => {
  const b = VEH[template];
  const baseM = b.m;
  const scale = spec.scale || 1;
  const widthScale = 0.94 + (spec.col % 4) * .025 + (spec.rank % 2) * .012;
  const heightScale = 0.94 + (spec.rank % 3) * .03;
  const profileLengthScale = scale * (0.97 + (spec.col % 3) * .025);
  const profileStationCount = Math.max(1, baseM.prof.length - 1);
  const prof = baseM.prof.map(([radius, z], index) => {
    const station = index / profileStationCount;
    const phase = (spec.seed % 11) * .29;
    const cabinBulge = Math.sin(Math.PI * station);
    const contourWave = Math.sin((station * 2.35 + phase) * Math.PI) * .065;
    const foreAftBias = ((spec.col % 5) - 2) * (station - .45) * .045;
    const rankShoulder = cabinBulge * ((spec.rank - 3) * .012);
    const stationDetail = (((spec.seed * 3 + index * 5) % 7) - 3) * .014;
    const radiusShape = Math.max(.82, Math.min(1.18,
      1 + contourWave + foreAftBias + rankShoulder + stationDetail));
    const lengthShape = 1 + Math.sin((station + phase) * Math.PI * 2) * .012;
    return [radius * radiusShape, z * profileLengthScale * lengthShape];
  });
  const m = {
    ...baseM,
    sx: baseM.sx * scale * widthScale,
    sy: baseM.sy * heightScale,
    hy: baseM.hy * heightScale,
    prof,
    cockpits: baseM.cockpits.map(([z, y, len, width, height]) => [
      z * profileLengthScale, y * heightScale,
      len * profileLengthScale, width * widthScale, height * heightScale
    ]),
    boom: baseM.boom ? [
      baseM.boom[0] * profileLengthScale,
      baseM.boom[1] * profileLengthScale,
      baseM.boom[2] * heightScale,
      baseM.boom[3] * widthScale,
      baseM.boom[4] * widthScale
    ] : baseM.boom,
    nacelles: (baseM.nacelles || []).map(([x, y, z, len, radius]) => [
      x * scale * widthScale, y * heightScale, z * profileLengthScale,
      len * profileLengthScale, radius * widthScale
    ]),
    engineTop: baseM.engineTop ? [
      baseM.engineTop[0] * profileLengthScale,
      baseM.engineTop[1] * heightScale,
      baseM.engineTop[2] * profileLengthScale,
      baseM.engineTop[3] * widthScale
    ] : baseM.engineTop,
    rotor: {
      ...baseM.rotor,
      y: baseM.rotor.y * heightScale,
      z: baseM.rotor.z * profileLengthScale,
      r: baseM.rotor.r * scale,
      n: spec.seed % 2 ? 4 : 5
    },
    tail: {
      ...baseM.tail,
      z: baseM.tail.z * profileLengthScale,
      y: baseM.tail.y * heightScale,
      r: baseM.tail.r * widthScale,
      n: baseM.tail.n
    },
    fin: baseM.fin ? [
      baseM.fin[0] * profileLengthScale, baseM.fin[1] * profileLengthScale,
      baseM.fin[2] * profileLengthScale, baseM.fin[3] * profileLengthScale,
      baseM.fin[4] * heightScale, baseM.fin[5] * heightScale
    ] : baseM.fin,
    stab: baseM.stab ? [
      baseM.stab[0] * scale * widthScale,
      baseM.stab[1] * profileLengthScale,
      baseM.stab[2] * profileLengthScale,
      baseM.stab[3] * heightScale,
      baseM.stab[4]
    ] : baseM.stab,
    wings: null,
    livery: 'olive',
    gun: { ...baseM.gun, len: Math.max(.9, baseM.gun.len * profileLengthScale) }
  };
  makeZAArcadeVehicle(name, template, {
    ...spec, cat: 'heli', m,
    crew: ['Pilot', 'Co-pilot'],
    engine: { name: 'Fictional arcade rotor power unit', hp: spec.power, thrust: 0, rpm: 0 },
    trans: { name: 'Fictional rotor control simulation', gears: 'Arcade flight model' },
    fuel: spec.fuel || 850 + spec.rank * 420,
    armor: { h: [10, 7, 6, 5, 6], t: [7, 6, 6, 5] },
    vrev: 0
  });
}
const ZA_HELI_LINES = [
  { col: 0, entries: [
    ['Kameelperd Mk.I', 1, null, 'Alouette III', 'Fictional light utility helicopter'],
    ['Moholoholo Mk.II', 2, 'Kameelperd Mk.I', 'Oryx', 'Fictional utility helicopter'],
    ['Swartrug Mk.V', 5, 'Rooivalk', 'Rooivalk', 'Fictional advanced rotorcraft']
  ]},
  { col: 1, entries: [
    ['Springbok Lift Mk.I', 1, null, 'Alouette III', 'Fictional light transport helicopter'],
    ['Springbok Lift Mk.II', 2, 'Springbok Lift Mk.I', 'Oryx', 'Fictional transport helicopter'],
    ['Springbok Lift Mk.III', 3, 'Springbok Lift Mk.II', 'Oryx', 'Fictional heavy transport helicopter'],
    ['Springbok Lift Mk.IV', 4, 'Springbok Lift Mk.III', 'Rooivalk', 'Fictional protected transport helicopter'],
    ['Springbok Lift Mk.V', 5, 'Springbok Lift Mk.IV', 'Rooivalk', 'Fictional advanced transport helicopter']
  ]},
  { col: 2, entries: [
    ['Klipbok Scout Mk.I', 1, null, 'Alouette III', 'Fictional scout helicopter'],
    ['Klipbok Scout Mk.II', 2, 'Klipbok Scout Mk.I', 'Alouette III', 'Fictional reconnaissance helicopter'],
    ['Klipbok Scout Mk.III', 3, 'Klipbok Scout Mk.II', 'Oryx', 'Fictional scout helicopter'],
    ['Klipbok Scout Mk.IV', 4, 'Klipbok Scout Mk.III', 'Rooivalk', 'Fictional advanced scout helicopter'],
    ['Klipbok Scout Mk.V', 5, 'Klipbok Scout Mk.IV', 'Rooivalk', 'Fictional high-rank scout helicopter']
  ]},
  { col: 3, entries: [
    ['Mamba Rotor Mk.I', 1, null, 'Alouette III', 'Fictional light rotorcraft'],
    ['Mamba Rotor Mk.II', 2, 'Mamba Rotor Mk.I', 'Oryx', 'Fictional rotorcraft'],
    ['Mamba Rotor Mk.III', 3, 'Mamba Rotor Mk.II', 'Rooivalk', 'Fictional attack-role rotorcraft'],
    ['Mamba Rotor Mk.IV', 4, 'Mamba Rotor Mk.III', 'Rooivalk', 'Fictional advanced rotorcraft'],
    ['Mamba Rotor Mk.V', 5, 'Mamba Rotor Mk.IV', 'Rooivalk', 'Fictional advanced rotorcraft']
  ]},
  { col: 4, entries: [
    ['Stormbird Rotor Mk.I', 1, null, 'Alouette III', 'Fictional rotorcraft concept'],
    ['Stormbird Rotor Mk.II', 2, 'Stormbird Rotor Mk.I', 'Oryx', 'Fictional rotorcraft concept'],
    ['Stormbird Rotor Mk.III', 3, 'Stormbird Rotor Mk.II', 'Oryx', 'Fictional rotorcraft concept'],
    ['Stormbird Rotor Mk.IV', 4, 'Stormbird Rotor Mk.III', 'Rooivalk', 'Fictional rotorcraft concept'],
    ['Stormbird Rotor Mk.V', 5, 'Stormbird Rotor Mk.IV', 'Rooivalk', 'Fictional advanced rotorcraft concept']
  ]}
];
if (false) for (const line of ZA_HELI_LINES) {
  for (const [name, rank, parent, template, type] of line.entries) {
    const seed = line.col * 9 + rank + 2;
    const scale = 0.9 + line.col * .025 + rank * .016;
    makeZAHeli(name, template, {
      col: line.col, rank, parent, br: [0, 2.3, 5.0, 7.8, 9.5, 10.7][rank],
      type, rp: [0, 2300, 9800, 41000, 108000, 196000][rank],
      sl: [0, 3400, 17000, 105000, 285000, 525000][rank],
      mass: Math.round((template === 'Alouette III' ? 2.3 : template === 'Oryx' ? 7.2 : 8.8) * scale * 10) / 10,
      power: 560 + rank * 680 + line.col * 95,
      vmax: [0, 205, 245, 278, 302, 324][rank] + line.col * 3,
      fuel: 700 + rank * 380 + line.col * 65,
      impact: 42 + rank * 36 + line.col * 6,
      reload: Math.max(2.4, 4.2 - rank * .3),
      seed, scale
    });
  }
}
VEH['Oryx'].parent = null;


// ─────────────────────────────────────────────────────────────
// ZA · FICTIONAL TANK LINE ADDITIONS
// These original concept tanks are game-only designs, not real prototypes.
// ─────────────────────────────────────────────────────────────
const ZA_TANK_CONCEPTS = [
  {
    name: 'Rooibok Mk.I', template: 'T-26', col: 2, rank: 1, br: 2.1,
    type: 'Fictional light tank concept', rp: 1900, sl: 3400, mass: 14.2, fuel: 270, power: 260,
    vmax: 48, vrev: 9, trav: 24, impact: 82,
    armor: { h: [30, 18, 14, 10, 8], t: [36, 22, 16, 12] },
    desc: 'Original fictional light-tank concept. Compact tracked profile with a low turret and simple arcade handling.',
    m: { L: 4.8, W: 2.56, H: 1.08, clr: .37, rw: 6, wr: .34, tw: .43,
      tur: { shape: 'zaCompactRound2', z: .08, w: 1.54, l: 1.96, h: .66 },
      gun: { len: 2.55, r: .052, brake: 0, mant: 'flat' }, style: 'zaScout' }
  },
  {
    name: 'Gemsbok Mk.I', template: 'M24 Chaffee', col: 2, rank: 1, br: 2.6,
    type: 'Fictional light tank concept', rp: 2300, sl: 4100, mass: 18.7, fuel: 390, power: 310,
    vmax: 56, vrev: 12, trav: 27, impact: 92,
    armor: { h: [32, 20, 16, 12, 10], t: [42, 28, 20, 14] },
    desc: 'Original fictional reconnaissance-tank concept with a compact hull and rounded turret. All figures are arcade balance values.',
    m: { L: 5.15, W: 2.82, H: 1.12, clr: .42, rw: 5, wr: .33, tw: .47,
      tur: { shape: 'zaLowCast', z: .04, w: 1.85, l: 2.12, h: .68 },
      gun: { len: 2.9, r: .05, brake: 0, mant: 'flat' }, style: 'zaLight' }
  },
  {
    name: 'Protea Mk.I', template: 'Semel', col: 2, rank: 1, br: 3.0,
    type: 'Fictional medium tank concept', rp: 2600, sl: 4700, mass: 26.5, fuel: 440, power: 430,
    vmax: 47, vrev: 12, trav: 20, impact: 105,
    armor: { h: [42, 28, 20, 14, 10], t: [58, 34, 24, 16] },
    desc: 'Original fictional medium-tank design with a longer tracked hull and rounded central turret. The numbers are game-only.',
    m: { L: 6.2, W: 2.92, H: 1.16, clr: .42, rw: 6, wr: .34, tw: .5,
      tur: { shape: 'zaMediumRound', z: .22, w: 1.96, l: 2.7, h: .75 },
      gun: { len: 3.35, r: .056, brake: 0, mant: 'flat' }, style: 'zaMedium' }
  },
  {
    name: 'Lynx Mk.I', template: 'T-26', col: 2, rank: 1, br: 2.4,
    type: 'Fictional light tank concept', rp: 2100, sl: 3800, mass: 16.8, fuel: 300, power: 295,
    vmax: 52, vrev: 11, trav: 26, impact: 88,
    armor: { h: [34, 22, 16, 12, 9], t: [40, 24, 18, 12] },
    desc: 'Original fictional light-tank design with an angular compact turret. Its shape and performance values are made for the game.',
    m: { L: 5.0, W: 2.62, H: 1.1, clr: .38, rw: 6, wr: .35, tw: .45,
      tur: { shape: 'zaCompactAngular', z: -.12, w: 1.72, l: 2.1, h: .7 },
      gun: { len: 2.75, r: .05, brake: 1, mant: 'none' }, style: 'zaScout' }
  },
  {
    name: 'Kestrel Tank Mk.II', template: 'Semel', col: 2, rank: 2, parent: 'Kokerboom Mk.I', br: 5.8,
    type: 'Fictional medium tank concept', rp: 11500, sl: 20500, mass: 34, fuel: 610, power: 570,
    vmax: 54, vrev: 13, trav: 23, impact: 152,
    armor: { h: [62, 38, 26, 18, 14], t: [88, 50, 32, 22] },
    desc: 'Original fictional Rank II medium tank with a balanced tracked profile. All performance values are arcade-only.',
    m: { L: 6.55, W: 3.02, H: 1.12, clr: .44, rw: 6, wr: .35, tw: .52,
      tur: { shape: 'zaMediumRound2', z: .35, w: 2.25, l: 2.9, h: .83 },
      gun: { len: 3.9, r: .061, brake: 0, fume: .5, mant: 'box' }, style: 'zaMedium' }
  },
  {
    name: 'Bushbuck Mk.II', template: 'T-34-85', col: 2, rank: 2, parent: 'Rooibok Mk.I', br: 5.5,
    type: 'Fictional medium tank concept', rp: 10800, sl: 19200, mass: 32, fuel: 590, power: 520,
    vmax: 53, vrev: 12, trav: 22, impact: 145,
    armor: { h: [58, 36, 25, 17, 13], t: [82, 46, 30, 20] },
    desc: 'Original fictional medium-tank concept with sloped hull surfaces and a rounded turret. Game-only stats.',
    m: { L: 6.3, W: 3.0, H: 1.08, clr: .41, rw: 5, wr: .39, tw: .5,
      tur: { shape: 'zaSlopedRound', z: .4, w: 2.1, l: 2.52, h: .76 },
      gun: { len: 3.9, r: .06, brake: 0, mant: 'round' }, style: 'zaMedium' }
  },
  {
    name: 'Maroela Mk.II', template: 'M26 Pershing', col: 2, rank: 2, parent: 'Gemsbok Mk.I', br: 6.1,
    type: 'Fictional heavy tank concept', rp: 13200, sl: 23800, mass: 40, fuel: 680, power: 550,
    vmax: 45, vrev: 11, trav: 20, impact: 168,
    armor: { h: [76, 48, 32, 20, 15], t: [98, 62, 42, 25] },
    desc: 'Original fictional early heavy-tank design with a broad turret and thicker arcade protection values.',
    m: { L: 6.55, W: 3.28, H: 1.2, clr: .44, rw: 6, wr: .35, tw: .55,
      tur: { shape: 'zaHeavyRound', z: .32, w: 2.3, l: 2.95, h: .84 },
      gun: { len: 4.25, r: .064, brake: 1, mant: 'flat' }, style: 'zaHeavy' }
  },
  {
    name: 'Sundew Mk.II', template: 'Semel', col: 2, rank: 2, parent: 'Protea Mk.I', br: 6.0,
    type: 'Fictional medium tank concept', rp: 12800, sl: 22600, mass: 37, fuel: 650, power: 590,
    vmax: 50, vrev: 12, trav: 23, impact: 160,
    armor: { h: [70, 42, 28, 19, 14], t: [92, 55, 35, 22] },
    desc: 'Original fictional medium-tank concept with a wide turret ring and reinforced game hull.',
    m: { L: 6.7, W: 3.12, H: 1.14, clr: .45, rw: 6, wr: .36, tw: .54,
      tur: { shape: 'zaLongRound', z: .28, w: 2.25, l: 3.0, h: .84 },
      gun: { len: 4.05, r: .062, brake: 0, mant: 'flat' }, style: 'zaMedium' }
  },
  {
    name: 'Veldtiger Mk.III', template: 'Olifant Mk1A', col: 2, rank: 3, parent: 'Kestrel Tank Mk.II', br: 8.0,
    type: 'Fictional main battle tank concept', rp: 46500, sl: 128000, mass: 48, fuel: 890, power: 760,
    vmax: 58, vrev: 15, trav: 24, impact: 220,
    armor: { h: [102, 58, 36, 25, 20], t: [165, 88, 58, 35] },
    desc: 'Original fictional Rank III main battle tank with a long low hull and compact turret. Arcade-only characteristics.',
    m: { L: 7.25, W: 3.25, H: 1.08, clr: .47, rw: 6, wr: .35, tw: .55,
      tur: { shape: 'zaLowAngular', z: .42, w: 2.5, l: 3.2, h: .9 },
      gun: { len: 4.65, r: .068, brake: 0, sleeve: 1, mant: 'box' }, style: 'zaMBT' }
  },
  {
    name: 'Highveld Mk.III', template: 'M60A1', col: 2, rank: 3, parent: 'Bushbuck Mk.II', br: 8.2,
    type: 'Fictional main battle tank concept', rp: 48500, sl: 134000, mass: 50, fuel: 920, power: 800,
    vmax: 59, vrev: 16, trav: 25, impact: 228,
    armor: { h: [108, 62, 38, 26, 20], t: [176, 94, 62, 36] },
    desc: 'Original fictional Rank III main battle tank with a rounded cast-style turret silhouette. Values are designed for arcade balance.',
    m: { L: 7.05, W: 3.42, H: 1.1, clr: .47, rw: 6, wr: .36, tw: .56,
      tur: { shape: 'zaCastRound', z: .28, w: 2.55, l: 3.25, h: .92 },
      gun: { len: 4.7, r: .069, brake: 0, fume: .5, mant: 'box' }, style: 'zaMBT' }
  },
  {
    name: 'Thornveld Mk.III', template: 'T-54', col: 2, rank: 3, parent: 'Maroela Mk.II', br: 8.1,
    type: 'Fictional medium tank concept', rp: 47200, sl: 131000, mass: 43, fuel: 860, power: 730,
    vmax: 57, vrev: 14, trav: 22, impact: 224,
    armor: { h: [100, 58, 36, 24, 18], t: [168, 88, 56, 33] },
    desc: 'Original fictional medium-tank concept with a low dome turret and compact rear powerpack.',
    m: { L: 6.85, W: 3.25, H: 1.08, clr: .45, rw: 5, wr: .36, tw: .54,
      tur: { shape: 'zaLowDome', z: .6, w: 2.5, l: 2.72, h: .84 },
      gun: { len: 4.55, r: .067, brake: 0, fume: .75, mant: 'none' }, style: 'zaMedium' }
  },
  {
    name: 'Dassie Heavy Mk.III', template: 'IS-2', col: 2, rank: 3, parent: 'Sundew Mk.II', br: 8.4,
    type: 'Fictional heavy tank concept', rp: 52000, sl: 145000, mass: 49, fuel: 900, power: 740,
    vmax: 46, vrev: 10, trav: 18, impact: 248,
    armor: { h: [126, 76, 45, 28, 23], t: [150, 92, 60, 38] },
    desc: 'Original fictional heavy-tank concept with a broad turret and deliberately slow arcade handling.',
    m: { L: 7.0, W: 3.25, H: 1.2, clr: .46, rw: 6, wr: .36, tw: .56,
      tur: { shape: 'zaHeavyRound2', z: .28, w: 2.42, l: 3.2, h: .92 },
      gun: { len: 4.85, r: .074, brake: 2, mant: 'round' }, style: 'zaHeavy' }
  },
  {
    name: 'Umkhombe Mk.IV', template: 'TTD', col: 2, rank: 4, parent: 'Veldtiger Mk.III', br: 9.9,
    type: 'Fictional main battle tank concept', rp: 118000, sl: 315000, mass: 58, fuel: 1260, power: 1060,
    vmax: 65, vrev: 19, trav: 30, impact: 315,
    armor: { h: [164, 78, 46, 34, 42], t: [302, 135, 92, 56] },
    desc: 'Original fictional Rank IV main battle tank with a low, angular turret and wide track stance. Game-only ratings.',
    m: { L: 7.95, W: 3.58, H: 1.12, clr: .5, rw: 6, wr: .38, tw: .61,
      tur: { shape: 'zaModernAngled', z: .28, w: 2.92, l: 3.98, h: .82 },
      gun: { len: 5.2, r: .076, brake: 0, sleeve: 1, mant: 'none' }, style: 'zaModern' }
  },
  {
    name: 'Black Rhino Mk.V', template: 'TTD', col: 2, rank: 5, parent: 'Umkhombe Mk.IV', br: 10.8,
    type: 'Fictional heavy main battle tank concept', rp: 208000, sl: 555000, mass: 66, fuel: 1450, power: 1270,
    vmax: 66, vrev: 20, trav: 32, impact: 385,
    armor: { h: [195, 92, 54, 42, 50], t: [345, 155, 108, 64] },
    desc: 'Original fictional Rank V heavy tank design. Wide tracked hull, faceted turret and arcade-only performance numbers.',
    m: { L: 8.3, W: 3.74, H: 1.2, clr: .52, rw: 6, wr: .4, tw: .65,
      tur: { shape: 'zaHeavyFacetedWide', z: .24, w: 3.12, l: 4.15, h: .9 },
      gun: { len: 5.5, r: .082, brake: 0, sleeve: 1, mant: 'none' }, style: 'zaHeavy' }
  },
  {
    name: 'Kudu Prime Mk.V', template: 'Olifant Mk2', col: 2, rank: 5, parent: 'Black Rhino Mk.V', br: 10.6,
    type: 'Fictional main battle tank concept', rp: 202000, sl: 540000, mass: 63, fuel: 1400, power: 1210,
    vmax: 68, vrev: 21, trav: 32, impact: 372,
    armor: { h: [184, 86, 52, 40, 48], t: [328, 148, 100, 62] },
    desc: 'Original fictional Rank V main battle tank with a compact angular turret and a mobile arcade profile.',
    m: { L: 8.05, W: 3.64, H: 1.14, clr: .51, rw: 6, wr: .39, tw: .63,
      tur: { shape: 'zaModernRound', z: .38, w: 2.95, l: 3.9, h: .92 },
      gun: { len: 5.35, r: .078, brake: 0, sleeve: 1, mant: 'box' }, style: 'zaModern' }
  }
];
if (false) for (const spec of ZA_TANK_CONCEPTS) {
  const { name, template, ...fields } = spec;
  makeZAArcadeVehicle(name, template, {
    ...fields, cat: 'army',
    crew: ['Commander', 'Gunner', 'Driver', 'Loader'],
    engine: { name: 'Fictional arcade powerpack', hp: fields.power, rpm: 0 },
    trans: { name: 'Fictional game transmission', gears: 'Arcade simulation' }
  });
}


// Keep every named South African tank in the Tanks research column.
 // These twenty designs are intentionally game-only concepts and each has a
// dedicated hull recipe in models.js.
const rankForGroundBattleRating = (br) =>
  br <= 2 ? 1
    : br < 4 ? 2
      : br < 6 ? 3
        : br < 8 ? 4
          : br < 10 ? 5 : 6;

for (const vehicle of Object.values(VEH)) {
  if (vehicle.cat === 'army') vehicle.rank = rankForGroundBattleRating(Number(vehicle.br));
}

// Research integrity: explicit parents must exist in the same nation and category.
for (const [name, vehicle] of Object.entries(VEH)) {
  if (vehicle.nat === 'ZA' && vehicle.cat === 'army' && vehicle.parent && VEH[vehicle.parent] && VEH[vehicle.parent].col !== vehicle.col) {
    throw new Error('South African Army parent must be in the same tree column: ' + name + ' -> ' + vehicle.parent);
  }
  const visited = new Set([name]);
  let ancestorName = vehicle.parent;
  while (ancestorName) {
    if (visited.has(ancestorName)) throw new Error('Cyclic vehicle research requirement involving ' + name);
    visited.add(ancestorName);
    ancestorName = VEH[ancestorName]?.parent || null;
  }
  if (!vehicle.parent) continue;
  const parent = VEH[vehicle.parent];
  if (!parent) throw new Error('Vehicle ' + name + ' has missing parent ' + vehicle.parent);
  if (parent.nat !== vehicle.nat || parent.cat !== vehicle.cat) {
    throw new Error('Vehicle ' + name + ' has a parent in another nation or category: ' + vehicle.parent);
  }
  // In the South African Army tree, the visible connector defines the
  // research predecessor. Its battle rating does not have to be lower.
  // Keep the BR ordering sanity-check for every other vehicle tree.
  if (!(vehicle.nat === 'ZA' && vehicle.cat === 'army') &&
      Number.isFinite(Number(parent.br)) && Number.isFinite(Number(vehicle.br)) &&
      Number(parent.br) > Number(vehicle.br)) {
    throw new Error('Vehicle ' + name + ' is below a higher-BR parent: ' + vehicle.parent);
  }
}
export const ALL = Object.keys(VEH);
for (const n of ALL) VEH[n].n = n;

// Tree columns per nation and category.
export const TREE = {
  ZA: {
    army: [
      'Armoured cars', 'Prototypes / concepts', 'Ratel / IFVs',
      'Tanks', 'Artillery', 'SPAA'
    ],
    air: ['SAAF aircraft'],
    heli: ['SAAF helicopters'],
  },
  USSR: { army: ['Light, IFV & SPAA', 'Medium tanks', 'Heavy tanks'], air: ['Fighters', 'Attackers'], heli: ['Helicopters'] },
  UK: { army: ['Medium & main battle tanks', 'Cruiser tanks'], air: ['Fighters'] },
  USA: { army: ['Medium & main battle tanks', 'Light tanks', 'Self-propelled artillery'], air: ['Fighters'] },
  FR: { army: ['Light & main battle tanks', 'Armoured cars'], air: ['Fighters'], heli: ['Helicopters'] },
};

export const SLOT_PRICES = [0, 0, 0, 15000, 40000, 80000, 150000, 250000];
export const MAX_SLOTS = SLOT_PRICES.length;

export const STARTERS = {
  ZA: { army: ['Marmon-Herrington Mk IV'], air: ['Impala Mk I'] },
  USSR: { army: ['BRDM-2', 'T-26'], air: ['Yak-9'] },
  UK: { army: ['Sherman Firefly'], air: ['Spitfire LF Mk IXe'] },
  USA: { army: ['M4A1 Sherman'], air: ['P-51D Mustang'] },
  FR: { army: ['AMX-13'], air: ['Dewoitine D.520'] },
};

export const vehiclesOf = (nat, cat) => ALL.filter((n) => VEH[n].nat === nat && VEH[n].cat === cat);
export const kindOf = (n) => VEH[n].m.kind;
export const isAir = (n) => VEH[n].heli || VEH[n].plane;
export const kmh = (ms) => Math.round(ms * 3.6);

// The per-shell display summary, e.g. "M9 APFSDS-T (440 mm)".
export const ammoLabel = (a) => `${a.n} · ${a.t.replace('AC_', '')} · ${a.pen} mm`;
