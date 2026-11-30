/**
 * ZETA-LEGACY — Solar system physics core
 * Phase 1: Sun · Earth · Moon (full N-body) + full planetary system (Kepler orbits)
 *
 * Game units: 1 AU = 400 units. Distances / radii are COMPRESSED so everything is visible,
 * but orbital MECHANICS are real: GM values derived from Kepler's 3rd law (Earth = 365.256 d,
 * Moon = 27.32 d) and every planet follows its real J2000 orbital elements (a, e, i, Ω, ω, M0)
 * propagated analytically (Kepler's equation solved by Newton iteration).
 * Time unit = days. Epoch: sim t=0 is 2057-01-03.
 */

export const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

export const AU_UNITS = 400;
export const SUN_R = 25;
export const EARTH_R = 2;
export const MOON_R = 0.545; // real ratio Moon/Earth = 0.2727
export const MOON_A = 20;

export const T_EARTH = 365.256;
export const T_MOON = 27.32;

export const GM_SUN = (4 * Math.PI ** 2 * AU_UNITS ** 3) / T_EARTH ** 2;
export const GM_EARTH = (4 * Math.PI ** 2 * MOON_A ** 3) / T_MOON ** 2;
export const GM_MOON = GM_EARTH * 0.0123; // real mass ratio

export const E_EARTH = 0.0167;
export const E_MOON = 0.0549;
export const INCL_MOON = (5.145 * Math.PI) / 180;
export const EARTH_TILT = (23.44 * Math.PI) / 180;

// sim t=0 is 2057-01-03; J2000 epoch is 2000-01-01 12:00 UTC
export const DAYS_SINCE_J2000 = (Date.UTC(2057, 0, 3) - Date.UTC(2000, 0, 1, 12)) / 86_400_000;

export type V3 = [number, number, number];

export interface SimState {
  t: number; // days since 2057-01-03
  ep: V3;
  ev: V3;
  mp: V3;
  mv: V3;
  trail: number[]; // moon position relative to Earth (flat xyz)
  trailAcc: number;
}

export function createSim(): SimState {
  const rPer = AU_UNITS * (1 - E_EARTH);
  const vE = Math.sqrt((GM_SUN * (1 + E_EARTH)) / rPer);
  const rm = MOON_A * (1 - E_MOON);
  const vm = Math.sqrt(((GM_EARTH + GM_MOON) * (1 + E_MOON)) / rm);
  // Earth–Moon barycentre sits on the Kepler orbit; Earth & Moon orbit around it
  const mu = GM_MOON / (GM_EARTH + GM_MOON);
  const ep: V3 = [rPer - mu * rm, 0, 0];
  const mp: V3 = [rPer + (1 - mu) * rm, 0, 0];
  const relV: V3 = [0, vm * Math.sin(INCL_MOON), -vm * Math.cos(INCL_MOON)];
  const ev: V3 = [-mu * relV[0], -mu * relV[1], -vE - mu * relV[2]];
  const mv: V3 = [(1 - mu) * relV[0], (1 - mu) * relV[1], -vE + (1 - mu) * relV[2]];
  const s: SimState = { t: 0, ep, ev, mp, mv, trail: [], trailAcc: 0 };
  // pre-fill the moon trail with a short history so the ring is visible at once
  const c = createCloneForTrail(s);
  s.trail = c;
  return s;
}

function createCloneForTrail(s: SimState): number[] {
  const tmp: SimState = {
    ...s,
    ep: [...s.ep] as V3,
    ev: [...s.ev] as V3,
    mp: [...s.mp] as V3,
    mv: [...s.mv] as V3,
    trail: [],
    trailAcc: 0,
  };
  // run backwards: integrate with negated velocities, then reverse
  tmp.ev = tmp.ev.map((x) => -x) as V3;
  tmp.mv = tmp.mv.map((x) => -x) as V3;
  const pts: number[] = [];
  for (let i = 0; i < 70; i++) {
    stepRaw(tmp, 0.5);
    pts.push(tmp.mp[0] - tmp.ep[0], tmp.mp[1] - tmp.ep[1], tmp.mp[2] - tmp.ep[2]);
  }
  // reverse triplets so the oldest point is first
  const out: number[] = [];
  for (let i = pts.length / 3 - 1; i >= 0; i--) out.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  return out;
}

const H = 0.02; // max integrator step (days)

function accel(ep: V3, mp: V3, ae: V3, am: V3) {
  const re2 = ep[0] ** 2 + ep[1] ** 2 + ep[2] ** 2;
  const rm2 = mp[0] ** 2 + mp[1] ** 2 + mp[2] ** 2;
  const ke = -GM_SUN / (re2 * Math.sqrt(re2));
  const km = -GM_SUN / (rm2 * Math.sqrt(rm2));
  const dx = mp[0] - ep[0];
  const dy = mp[1] - ep[1];
  const dz = mp[2] - ep[2];
  const d2 = dx * dx + dy * dy + dz * dz;
  const kd = 1 / (d2 * Math.sqrt(d2));
  ae[0] = ke * ep[0] + GM_MOON * dx * kd;
  ae[1] = ke * ep[1] + GM_MOON * dy * kd;
  ae[2] = ke * ep[2] + GM_MOON * dz * kd;
  am[0] = km * mp[0] - GM_EARTH * dx * kd;
  am[1] = km * mp[1] - GM_EARTH * dy * kd;
  am[2] = km * mp[2] - GM_EARTH * dz * kd;
}

const _ae: V3 = [0, 0, 0];
const _am: V3 = [0, 0, 0];

function stepRaw(s: SimState, h: number) {
  accel(s.ep, s.mp, _ae, _am);
  for (let i = 0; i < 3; i++) {
    s.ev[i] += 0.5 * h * _ae[i];
    s.mv[i] += 0.5 * h * _am[i];
    s.ep[i] += h * s.ev[i];
    s.mp[i] += h * s.mv[i];
  }
  accel(s.ep, s.mp, _ae, _am);
  for (let i = 0; i < 3; i++) {
    s.ev[i] += 0.5 * h * _ae[i];
    s.mv[i] += 0.5 * h * _am[i];
  }
}

/** Advance the simulation by dtDays (can be large; sub-stepped internally). */
export function stepSim(s: SimState, dtDays: number) {
  if (dtDays <= 0) return;
  const n = Math.min(Math.ceil(dtDays / H), 4000);
  const h = dtDays / n;
  for (let i = 0; i < n; i++) {
    stepRaw(s, h);
    s.t += h;
    s.trailAcc += h;
    if (s.trailAcc >= 0.5) {
      s.trailAcc -= 0.5;
      s.trail.push(s.mp[0] - s.ep[0], s.mp[1] - s.ep[1], s.mp[2] - s.ep[2]);
      if (s.trail.length > 70 * 3) s.trail.splice(0, 3);
    }
  }
}

/* ================================ PLANETARY SYSTEM ================================ */

export type PlanetKind = "earth-special" | "rock" | "gas" | "ice" | "dwarf";

export interface MoonDef {
  id: string;
  name: string;
  parent: string;
  dist: number; // scene units from parent
  period: number; // days (negative = retrograde)
  radius: number;
  color: number;
  note: string;
}

export interface PlanetDef {
  id: string;
  name: string;
  a: number; // semimajor axis (AU)
  e: number; // eccentricity
  inc: number; // inclination to ecliptic (deg)
  lan: number; // longitude of ascending node Ω (deg)
  arg: number; // argument of perihelion ω (deg)
  m0: number; // mean anomaly at J2000 (deg)
  period: number; // orbital period (days)
  radius: number; // scene units (≈ real radius × 200 / 6371km-scale)
  tilt: number; // axial tilt (deg)
  spin: number; // rotation period (days, negative = retrograde)
  kind: PlanetKind;
  color: string;
  // shader palette
  colA: number;
  colB: number;
  colC: number;
  spot?: boolean; // great red spot (jupiter)
  caps?: boolean; // polar caps (mars)
  swirl?: boolean; // venus cloud deck
  ring?: { inner: number; outer: number; tint: number; alpha: number }; // saturn/uranus
  type: string;
  stats: [string, string][];
  notes: string[];
}

const EARTH_STATS: [string, string][] = [
  ["Mass", "5.972 × 10²⁴ kg"],
  ["Radius", "6,371 km"],
  ["Surface gravity", "9.807 m/s²  (1 g)"],
  ["Escape velocity", "11.19 km/s"],
  ["Mean temp", "288 K  (15 °C)"],
  ["Rotation", "23 h 56 m"],
  ["Axial tilt", "23.44°"],
  ["Atmosphere", "78% N₂ · 21% O₂"],
];

export const PLANETS: PlanetDef[] = [
  {
    id: "mercury", name: "MERCURY",
    a: 0.38710, e: 0.20563, inc: 7.005, lan: 48.331, arg: 29.127, m0: 174.796,
    period: 87.969, radius: 0.77, tilt: 0.03, spin: 58.646, kind: "rock", color: "#b8b0a4",
    colA: 0x8a8580, colB: 0x55504a, colC: 0x38352f,
    type: "Terrestrial planet — smallest",
    stats: [
      ["Mass", "3.301 × 10²³ kg (0.055 ⊕)"],
      ["Radius", "2,439.7 km"],
      ["Surface gravity", "3.70 m/s²"],
      ["Year", "88.0 days"],
      ["Day (sunrise→sunrise)", "176 days"],
      ["Temp range", "−173 °C to +427 °C"],
      ["Atmosphere", "Almost none"],
      ["Orbit speed", "47.4 km/s (fastest)"],
    ],
    notes: [
      "Sun ke sabse paas aur sabse chhota planet — poora surface craters me dhaka hai, bilkul Moon jaisa.",
      "Sun ki taraf ka chehra 427°C tapta hai, raat wala side −173°C — koi atmosphere nahi jo heat roke.",
    ],
  },
  {
    id: "venus", name: "VENUS",
    a: 0.72333, e: 0.00677, inc: 3.395, lan: 76.680, arg: 54.884, m0: 50.115,
    period: 224.701, radius: 1.9, tilt: 2.6, spin: -243.02, kind: "rock", color: "#e8c47a",
    colA: 0xd8b06a, colB: 0xb98c4a, colC: 0xf0e2b0, swirl: true,
    type: "Terrestrial planet — Earth's evil twin",
    stats: [
      ["Mass", "4.867 × 10²⁴ kg (0.815 ⊕)"],
      ["Radius", "6,051.8 km"],
      ["Surface gravity", "8.87 m/s²"],
      ["Year", "224.7 days"],
      ["Rotation", "243 days (RETROGRADE)"],
      ["Surface temp", "464 °C — hottest planet"],
      ["Pressure", "92 bar (90× Earth)"],
      ["Atmosphere", "96% CO₂ · sulfuric clouds"],
    ],
    notes: [
      "Sabse garam planet — Mercury bhi nahi! Greenhouse effect ne poora planet oven bana diya hai.",
      "Venus ulta ghoomta hai — yaha Sun paschim se ugta hai. Ek din ek saal se bhi lamba hai.",
    ],
  },
  {
    id: "earth", name: "EARTH",
    a: 1.00000, e: 0.0167, inc: 0.0, lan: 0.0, arg: 0.0, m0: 0.0,
    period: 365.256, radius: EARTH_R, tilt: 23.44, spin: 1.0, kind: "earth-special", color: "#4ea8ff",
    colA: 0x000000, colB: 0x000000, colC: 0x000000,
    type: "Terrestrial planet — Home",
    stats: EARTH_STATS,
    notes: [
      "Landmark: ZETA HQ — training grounds, command centre and launch complex of the agency.",
      "Night side shows city lights; the day/night terminator is lit by the real Sun direction.",
    ],
  },
  {
    id: "mars", name: "MARS",
    a: 1.52371, e: 0.09339, inc: 1.850, lan: 49.558, arg: 286.502, m0: 19.373,
    period: 686.980, radius: 1.07, tilt: 25.19, spin: 1.026, kind: "rock", color: "#e07043",
    colA: 0xb5563a, colB: 0x8a3f28, colC: 0xd98e5f, caps: true,
    type: "Terrestrial planet — Rust world",
    stats: [
      ["Mass", "6.417 × 10²³ kg (0.107 ⊕)"],
      ["Radius", "3,389.5 km"],
      ["Surface gravity", "3.71 m/s²"],
      ["Year", "687 days"],
      ["Day", "24 h 37 m"],
      ["Mean temp", "−63 °C"],
      ["Tallest mountain", "Olympus Mons — 21.9 km"],
      ["Atmosphere", "95% CO₂ (thin, 0.006 bar)"],
    ],
    notes: [
      "Rust-red iron-oxide dust poore planet par — isliye isse Red Planet kehte hain. Dono poles par ice caps.",
      "2057 me ZETA ki Mars training outpost bani hai — analog missions yahi se hoti hain.",
    ],
  },
  {
    id: "jupiter", name: "JUPITER",
    a: 5.20288, e: 0.04839, inc: 1.304, lan: 100.474, arg: 273.867, m0: 20.020,
    period: 4332.59, radius: 11.2, tilt: 3.13, spin: 0.414, kind: "gas", color: "#d2a76a",
    colA: 0xc9a06d, colB: 0x9c6b3f, colC: 0xe8d5b5, spot: true,
    type: "Gas giant — System ka badshah",
    stats: [
      ["Mass", "1.898 × 10²⁷ kg (317.8 ⊕)"],
      ["Radius", "69,911 km (11.2 ⊕)"],
      ["Surface gravity", "24.79 m/s²"],
      ["Year", "11.86 years"],
      ["Day", "9.9 hours (fastest spin)"],
      ["Cloud-top temp", "−145 °C"],
      ["Known moons", "95 (Galilean: 4)"],
      ["Great Red Spot", "Storm > Earth-sized, 350+ yr old"],
    ],
    notes: [
      "Solar system ka sabse bada planet — baaki saare planets milke bhi iske 2.5 guna wajan ke barabar nahi.",
      "Iske 4 bade moons (Io, Europa, Ganymede, Callisto) close-up me labels dikhte hain — Europa ke ice niche ocean hai.",
    ],
  },
  {
    id: "saturn", name: "SATURN",
    a: 9.53667, e: 0.05386, inc: 2.486, lan: 113.665, arg: 339.392, m0: 317.020,
    period: 10759.2, radius: 9.45, tilt: 26.73, spin: 0.444, kind: "gas", color: "#e3c98f",
    colA: 0xd9bd85, colB: 0xb39258, colC: 0xf2e4bc,
    ring: { inner: 1.24, outer: 2.27, tint: 0xd8c8a2, alpha: 0.95 },
    type: "Gas giant — Ring world",
    stats: [
      ["Mass", "5.683 × 10²⁶ kg (95.2 ⊕)"],
      ["Radius", "58,232 km (9.45 ⊕)"],
      ["Surface gravity", "10.44 m/s²"],
      ["Year", "29.45 years"],
      ["Day", "10.7 hours"],
      ["Ring span", "282,000 km — par sirf ~10 m thick!"],
      ["Density", "0.687 g/cm³ — paani se halka!"],
      ["Known moons", "146 (Titan sabse bada)"],
    ],
    notes: [
      "Rings billions of ice/rock chunks hain — ek flat disc me. Cassini division (dark gap) shader me real hai.",
      "Saturn itna halka hai ki paani me float kar sakta hai — bas ek itna bada bathtub chahiye!",
    ],
  },
  {
    id: "uranus", name: "URANUS",
    a: 19.18916, e: 0.04726, inc: 0.773, lan: 74.006, arg: 96.999, m0: 142.239,
    period: 30688.5, radius: 4.01, tilt: 97.77, spin: -0.718, kind: "ice", color: "#9fd8dc",
    colA: 0x9fd8dc, colB: 0x6fb2c4, colC: 0xd2f0f2,
    ring: { inner: 1.65, outer: 2.0, tint: 0x8899a8, alpha: 0.35 },
    type: "Ice giant — Rolling planet",
    stats: [
      ["Mass", "8.681 × 10²⁵ kg (14.5 ⊕)"],
      ["Radius", "25,362 km (4.0 ⊕)"],
      ["Surface gravity", "8.87 m/s²"],
      ["Year", "84 years"],
      ["Day", "17.2 h (RETROGRADE)"],
      ["Axial tilt", "97.8° — side pe let kar ghoomta hai"],
      ["Cloud-top temp", "−195 °C (coldest atmosphere)"],
      ["Known moons", "28"],
    ],
    notes: [
      "Uranus apni side pe rolled ho kar ghoomta hai — kisi giant impact ki wajah se aisa hua maana jata hai.",
      "Methane atmosphere red light absorb karta hai — isliye ye cyan/neela dikhta hai. Faint rings bhi hain.",
    ],
  },
  {
    id: "neptune", name: "NEPTUNE",
    a: 30.06992, e: 0.00859, inc: 1.770, lan: 131.784, arg: 276.336, m0: 256.228,
    period: 60182, radius: 3.88, tilt: 28.32, spin: 0.671, kind: "ice", color: "#4f7fe0",
    colA: 0x3f6fd6, colB: 0x27499e, colC: 0x9fd0f5,
    type: "Ice giant — Wind world",
    stats: [
      ["Mass", "1.024 × 10²⁶ kg (17.1 ⊕)"],
      ["Radius", "24,622 km (3.9 ⊕)"],
      ["Surface gravity", "11.15 m/s²"],
      ["Year", "164.8 years"],
      ["Day", "16.1 hours"],
      ["Fastest winds", "2,100 km/h — solar system record"],
      ["Cloud-top temp", "−201 °C"],
      ["Known moons", "16 (Triton retrograde)"],
    ],
    notes: [
      "Sabse tez winds — 2,100 km/h jets, Earth ke strongest hurricane se 10× zyada.",
      "Maths se discover hua pehla planet — calculation ne bata diya tha kaha hoga, telescope wahin gaya.",
    ],
  },
  {
    id: "pluto", name: "PLUTO",
    a: 39.48212, e: 0.24883, inc: 17.142, lan: 110.299, arg: 113.834, m0: 14.53,
    period: 90560, radius: 0.42, tilt: 57, spin: -6.387, kind: "dwarf", color: "#cdbba2",
    colA: 0xb9a58c, colB: 0x84705c, colC: 0xead9bf,
    type: "Dwarf planet — Kuiper Belt",
    stats: [
      ["Mass", "1.303 × 10²² kg (0.218% ⊕)"],
      ["Radius", "1,188.3 km (Moon se chhota)"],
      ["Surface gravity", "0.62 m/s²"],
      ["Year", "248 years"],
      ["Day", "6.4 days (RETROGRADE)"],
      ["Temp", "−229 °C"],
      ["Orbit tilt", "17° — sabse tilted orbit"],
      ["Moons", "5 (Charon sabse bada)"],
    ],
    notes: [
      "2006 tak 9th planet maana jata tha — ab 'dwarf planet'. Heart-shaped Tombaugh Regio iska landmark hai.",
      "Orbit itna eccentric hai ki kabhi kabhi Pluto, Neptune se bhi paas (Sun se) ho jata hai.",
    ],
  },
  {
    id: "ceres", name: "CERES",
    a: 2.7675, e: 0.076, inc: 10.593, lan: 80.3, arg: 73.6, m0: 95.0,
    period: 1680, radius: 0.19, tilt: 4, spin: 0.378, kind: "dwarf", color: "#9a9a94",
    colA: 0x8f8f8a, colB: 0x66665f, colC: 0xb0b0aa,
    type: "Dwarf planet — Asteroid Belt ka raja",
    stats: [
      ["Mass", "9.38 × 10²⁰ kg"],
      ["Radius", "469.7 km"],
      ["Surface gravity", "0.28 m/s²"],
      ["Year", "4.6 years"],
      ["Region", "Asteroid belt (2.77 AU)"],
      ["Belt share", "~25% of entire belt's mass"],
      ["Discovery", "1801 — pehla asteroid"],
      ["Water", "Ice-rich mantle (hints)"],
    ],
    notes: [
      "Asteroid belt ka sabse bada object — belt ki aadhi mass akela Ceres me hai.",
      "2057 me ZETA ka refuelling waypoint — water ice propellant ban sakta hai.",
    ],
  },
  {
    id: "haumea", name: "HAUMEA",
    a: 43.116, e: 0.19126, inc: 28.213, lan: 122.0, arg: 239.0, m0: 218.0,
    period: 103774, radius: 0.30, tilt: 0, spin: -0.163, kind: "dwarf", color: "#d8d8dc",
    colA: 0xd4d4da, colB: 0xa4a4ae, colC: 0xf2f2f6,
    type: "Dwarf planet — Egg world",
    stats: [
      ["Mass", "4.01 × 10²¹ kg"],
      ["Shape", "Egg-shaped (2,100 × 1,680 × 1,074 km)"],
      ["Day", "3.9 hours — fastest spinning large body"],
      ["Year", "284 years"],
      ["Region", "Kuiper belt (43 AU)"],
      ["Rings", "1 confirmed ring (2017)"],
      ["Moons", "2 (Hi'iaka, Namaka)"],
      ["Temp", "−241 °C"],
    ],
    notes: [
      "Itni tez spin (4 ghante) ki poora shape hi ellipsoid ban gaya hai — rugby ball jaisa.",
      "Yaha gravity 0.4 g nahi, shape hi weird hai — spin itna fast ki equator par utar jata hai.",
    ],
  },
  {
    id: "makemake", name: "MAKEMAKE",
    a: 45.43, e: 0.159, inc: 29.0, lan: 79.0, arg: 296.0, m0: 165.0,
    period: 111845, radius: 0.33, tilt: 0, spin: 0.951, kind: "dwarf", color: "#c9a075",
    colA: 0xbd9070, colB: 0x8a6448, colC: 0xdcb490,
    type: "Dwarf planet — Kuiper Belt",
    stats: [
      ["Mass", "~3.1 × 10²¹ kg"],
      ["Radius", "715 km"],
      ["Year", "306 years"],
      ["Day", "22.8 hours"],
      ["Region", "Kuiper belt (45.4 AU)"],
      ["Temp", "−239 °C"],
      ["Surface", "Methane ice (reddish)"],
      ["Moons", "1 (MK 2)"],
    ],
    notes: [
      "Easter Island ke creation god par naam rakha gaya — reddish methane-ice surface.",
      "Pluto jaisa hi cold Kuiper world hai, bas aur bhi door aur chhota.",
    ],
  },
  {
    id: "eris", name: "ERIS",
    a: 67.781, e: 0.43607, inc: 44.04, lan: 35.95, arg: 151.0, m0: 205.0,
    period: 203830, radius: 0.36, tilt: 0, spin: 0.659, kind: "dwarf", color: "#d8dde2",
    colA: 0xd4dae0, colB: 0xa4aeb6, colC: 0xf4f8fb,
    type: "Dwarf planet — Scattered Disc",
    stats: [
      ["Mass", "1.66 × 10²² kg (Pluto se 27% zyada)"],
      ["Radius", "1,163 km"],
      ["Year", "559 years"],
      ["Day", "15.8 days"],
      ["Orbit tilt", "44° — sabse tilted"],
      ["Aphelion", "97.5 AU (Sun se door)"],
      ["Temp", "−243 °C"],
      ["Moon", "Dysnomia"],
    ],
    notes: [
      "Eris ki discovery (2005) ne hi Pluto ko dwarf bana diya — 'Planet X' controversy isi se shuru hua.",
      "Poora solar system me sabse tilted aur door wala orbit — 44° par ecliptic ke upar niche ghoomta hai.",
    ],
  },
];

export const MOONS: MoonDef[] = [
  { id: "io", name: "IO", parent: "jupiter", dist: 15.0, period: 1.769, radius: 0.28, color: 0xd9c25a, note: "400 active volcanoes — sabse volcanic body" },
  { id: "europa", name: "EUROPA", parent: "jupiter", dist: 18.5, period: 3.551, radius: 0.26, color: 0xd8cfc0, note: "Ice shell ke niche liquid ocean" },
  { id: "ganymede", name: "GANYMEDE", parent: "jupiter", dist: 22.5, period: 7.155, radius: 0.42, color: 0x9a8f80, note: "Sabse bada moon — Mercury se bhi bada" },
  { id: "callisto", name: "CALLISTO", parent: "jupiter", dist: 27.5, period: 16.689, radius: 0.39, color: 0x6f655c, note: "Sabse crater-covered body" },
  { id: "titan", name: "TITAN", parent: "saturn", dist: 20.0, period: 15.945, radius: 0.42, color: 0xc98f4a, note: "Orange haze + methane lakes" },
  { id: "triton", name: "TRITON", parent: "neptune", dist: 8.5, period: -5.877, radius: 0.30, color: 0xc9d4dc, note: "Retrograde orbit — captured Kuiper object" },
  { id: "charon", name: "CHARON", parent: "pluto", dist: 1.8, period: 6.387, radius: 0.19, color: 0x9a918c, note: "Pluto ka aadha size — binary planet jaisa" },
];

/** Solve Kepler's equation & return heliocentric position in SCENE units (out) and distance (return). */
export function keplerPos(p: PlanetDef, tDays: number, out: V3): number {
  let M = (p.m0 * D2R + (TAU * (DAYS_SINCE_J2000 + tDays)) / p.period) % TAU;
  if (M < 0) M += TAU;
  const e = p.e;
  let E = M;
  for (let i = 0; i < 7; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xv = p.a * (Math.cos(E) - e);
  const yv = p.a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(p.arg * D2R), sw = Math.sin(p.arg * D2R);
  const ci = Math.cos(p.inc * D2R), si = Math.sin(p.inc * D2R);
  const co = Math.cos(p.lan * D2R), so = Math.sin(p.lan * D2R);
  // ω within orbital plane
  const x1 = xv * cw - yv * sw;
  const y1 = xv * sw + yv * cw;
  // inclination about node line
  const x2 = x1;
  const y2 = y1 * ci;
  const z2 = y1 * si;
  // Ω to ecliptic frame (X, Y, Z)
  const X = x2 * co - y2 * so;
  const Y = x2 * so + y2 * co;
  const Z = z2;
  // scene mapping (matches the existing sim: motion x→−z)
  out[0] = X * AU_UNITS;
  out[1] = Z * AU_UNITS;
  out[2] = -Y * AU_UNITS;
  return p.a * (1 - e * Math.cos(E)) * AU_UNITS;
}

/** Points along the full orbit ellipse (scene units, flat xyz triplets). */
export function orbitPoints(p: PlanetDef, n = 256): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const E = (i / n) * TAU;
    const xv = p.a * (Math.cos(E) - p.e);
    const yv = p.a * Math.sqrt(1 - p.e * p.e) * Math.sin(E);
    const cw = Math.cos(p.arg * D2R), sw = Math.sin(p.arg * D2R);
    const ci = Math.cos(p.inc * D2R), si = Math.sin(p.inc * D2R);
    const co = Math.cos(p.lan * D2R), so = Math.sin(p.lan * D2R);
    const x1 = xv * cw - yv * sw;
    const y1 = xv * sw + yv * cw;
    const X = x1 * co - y1 * ci * so;
    const Y = x1 * so + y1 * ci * co;
    const Z = y1 * si;
    pts.push(X * AU_UNITS, Z * AU_UNITS, -Y * AU_UNITS);
  }
  return pts;
}

const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

export interface Telemetry {
  days: number;
  earthSunKm: number;
  earthSpeed: number; // km/s
  earthFlux: number; // W/m2
  moonEarthKm: number;
  moonSpeed: number; // km/s (relative to Earth)
  moonSunAu: number;
  moonFlux: number;
  moonLit: number; // 0..1 illuminated fraction seen from Earth
  fps: number;
}

const V_CIRC_E = Math.sqrt(GM_SUN / AU_UNITS);
const V_CIRC_M = Math.sqrt(GM_EARTH / MOON_A);

export function getTelemetry(s: SimState, fps: number): Telemetry {
  const eAu = len(s.ep) / AU_UNITS;
  const mAu = len(s.mp) / AU_UNITS;
  const rel: V3 = [s.mp[0] - s.ep[0], s.mp[1] - s.ep[1], s.mp[2] - s.ep[2]];
  const relV: V3 = [s.mv[0] - s.ev[0], s.mv[1] - s.ev[1], s.mv[2] - s.ev[2]];
  // phase angle at the Moon between Sun and Earth directions
  const toSun: V3 = [-s.mp[0], -s.mp[1], -s.mp[2]];
  const toEarth: V3 = [-rel[0], -rel[1], -rel[2]];
  const cosI = (toSun[0] * toEarth[0] + toSun[1] * toEarth[1] + toSun[2] * toEarth[2]) / (len(toSun) * len(toEarth));
  return {
    days: s.t,
    earthSunKm: eAu * 149_597_870,
    earthSpeed: 29.78 * (len(s.ev) / V_CIRC_E),
    earthFlux: 1361 / (eAu * eAu),
    moonEarthKm: (len(rel) / MOON_A) * 384_400,
    moonSpeed: 1.022 * (len(relV) / V_CIRC_M),
    moonSunAu: mAu,
    moonFlux: 1361 / (mAu * mAu),
    moonLit: (1 + cosI) / 2,
    fps,
  };
}

export interface BodyTele {
  au: number;
  sunKm: number;
  speed: number; // km/s
  lightMin: number; // sun→body light time (min)
}

const _bp: V3 = [0, 0, 0];

/** Live per-body telemetry from the analytic Kepler orbit (vis-viva speed). */
export function bodyTelemetry(tDays: number, id: string): BodyTele | null {
  const p = PLANETS.find((x) => x.id === id);
  if (!p || p.kind === "earth-special") return null;
  const r = keplerPos(p, tDays, _bp);
  const au = r / AU_UNITS;
  const vCirc = 29.78 / Math.sqrt(p.a); // circular speed at a (km/s)
  const speed = vCirc * Math.sqrt(Math.max(2 * p.a / au - 1, 0));
  return {
    au,
    sunKm: au * 149_597_870,
    speed,
    lightMin: (au * 149_597_870) / 299_792.458 / 60,
  };
}

export function simDate(days: number): string {
  const d = new Date(Date.UTC(2057, 0, 3) + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export interface BodyInfo {
  name: string;
  type: string;
  color: string;
  stats: [string, string][];
  notes: string[];
}

export const INFO: Record<string, BodyInfo> = {
  ...Object.fromEntries(
    PLANETS.map((p) => [p.id, { name: p.name, type: p.type, color: p.color, stats: p.stats, notes: p.notes } as BodyInfo])
  ),
  ...Object.fromEntries(
    MOONS.map((m) => {
      const parent = PLANETS.find((p) => p.id === m.parent);
      return [
        m.id,
        {
          name: m.name,
          type: `Moon of ${parent?.name ?? m.parent}`,
          color: "#" + m.color.toString(16).padStart(6, "0"),
          stats: [
            ["Orbit radius", `${((m.dist / AU_UNITS) * 1).toFixed(2)} map units`],
            ["Orbital period", `${Math.abs(m.period).toFixed(2)} days${m.period < 0 ? " (retrograde)" : ""}`],
            ["Note", m.note],
          ] as [string, string][],
          notes: [`${m.name} — ${m.note}. (Moon sizes exaggerated for visibility; real physics for periods.)`],
        } as BodyInfo,
      ];
    })
  ),
  overview: {
    name: 'SOLAR OVERVIEW',
    type: 'Phase 1 — Complete system',
    color: '#5cc8ff',
    stats: [
      ['Timeline', '2057 — Helios era'],
      ['Scale', '1 AU = 400 map units'],
      ['Planets', '8 (Mercury → Neptune)'],
      ['Dwarf planets', '5 (Ceres, Pluto, Haumea, Makemake, Eris)'],
      ['Moons', '7 major (labels on approach)'],
      ['Belts', 'Asteroid belt + Kuiper belt'],
      ['Infrastructure', 'Helios Array (Dyson swarm)'],
      ['Physics', 'Kepler orbits + N-body (Earth–Moon)'],
    ],
    notes: [
      'Sizes aur distances compressed hain taaki phone pe sab dikhe — lekin orbital periods, eccentricities, inclinations, speeds aur gravity REAL values hain (J2000 orbital elements se propagate hota hai).',
      'Bottom bar se Inner / Outer / Dwarfs groups kholo — har planet par focus karke close-up dekho. Pluto ko dhundne ke liye Dwarfs group try karo!',
    ],
  },
  sun: {
    name: 'SUN',
    type: 'G2V Yellow Dwarf Star',
    color: '#ffb347',
    stats: [
      ['Mass', '1.989 × 10³⁰ kg (333,000 Earths)'],
      ['Radius', '695,700 km'],
      ['Surface gravity', '274 m/s²  (27.9 g)'],
      ['Escape velocity', '617.5 km/s'],
      ['Surface temp', '5,772 K'],
      ['Core temp', '15.7 million K'],
      ['Luminosity', '3.828 × 10²⁶ W'],
      ['Rotation', '≈ 25.4 days (equator)'],
    ],
    notes: [
      'Holds 99.86% of the entire solar system mass — its gravity is what keeps every planet in orbit.',
      'Energy comes from nuclear fusion in the core (hydrogen → helium). It reaches Earth as ~1,361 W/m² of sunlight.',
    ],
  },
  swarm: {
    name: 'HELIOS ARRAY',
    type: 'Dyson Swarm — 2057 solar energy grid',
    color: '#4fd1ff',
    stats: [
      ['Concept', 'Dyson swarm + collector rings'],
      ['Units', 'Independent mirror-collector panels'],
      ['Megastructure', '4 orbital collector rings'],
      ['Relay nodes', 'Glide along the equatorial ring'],
      ['Orbit', '≈ 0.09–0.13 AU from Sun'],
      ['Orbital period', '≈ 9–14 days'],
      ['Output', 'Beamed to Earth & ships'],
    ],
    notes: [
      'Sun ke aas-paas jo circular solar structure hota hai usse Dyson sphere / Dyson swarm kehte hain. Solid sphere gravity aur stability ki wajah se possible nahi, isliye 2057 tak ye lakho chhote mirror-panels + 4 badi collector rings ka network ban chuka hai.',
      'ENERGY RELAY spike equatorial ring par ghoomte hue Earth ko power beam bhejta hai. Gameplay: ye energy Earth grid, Moon bases, ship reactors, electric gun aur bike battery charge karegi. Array par attack = power cut.',
    ],
  },
  earthmoon: {
    name: 'EARTH–MOON SYSTEM',
    type: 'Double-body gravity system',
    color: '#9ad0ff',
    stats: [
      ['Distance', '384,400 km (mean)'],
      ['Mass ratio', 'Moon = 1.23% of Earth'],
      ['Orbital period', '27.32 days'],
      ['Orbit tilt', '5.145° to ecliptic'],
      ['Eccentricity', '0.0549'],
      ['Barycentre', '4,671 km from Earth centre'],
    ],
    notes: [
      'Earth and Moon both orbit their shared centre of mass — the Moon trail ring shows its last ~35 days.',
      'Radio travel time Earth ↔ Moon ≈ 1.28 s. The far side of the Moon can never see Earth directly.',
    ],
  },
  moon: {
    name: 'MOON',
    type: 'Natural satellite — Forward base',
    color: '#d7dce6',
    stats: [
      ['Mass', '7.342 × 10²² kg'],
      ['Radius', '1,737 km'],
      ['Surface gravity', '1.62 m/s²  (0.165 g)'],
      ['Escape velocity', '2.38 km/s'],
      ['Temperature', '+127 °C day / −173 °C night'],
      ['Shadowed craters', '≈ −230 °C'],
      ['Rotation', '27.32 d — tidally locked'],
      ['Atmosphere', 'Near-vacuum (exosphere)'],
    ],
    notes: [
      'Landmark: SOUTH POLE — crash-site zone. No air: suits / ship interior only. Low gravity makes bikes float & jump far.',
      'Landmark: FAR-SIDE SIGNAL — the encrypted transmission source. Far side has no line of sight to Earth, so comms drop there.',
    ],
  },
  belt: {
    name: 'ASTEROID BELT',
    type: 'Circumstellar disc — 2.1 to 3.3 AU',
    color: '#c9b18f',
    stats: [
      ['Region', '2.1–3.3 AU (between Mars & Jupiter)'],
      ['Known asteroids', '1.3+ million catalogued'],
      ['Largest', 'Ceres — 940 km (dwarf planet)'],
      ['Total mass', '~4% of the Moon'],
      ['Big 4', 'Ceres · Vesta · Pallas · Hygiea'],
      ['Jupiter effect', 'Kirkwood gaps from resonances'],
      ['Neo hazard', 'Some cross Earth orbit'],
      ['2057 role', 'Mining + ZETA cargo routes'],
    ],
    notes: [
      'Ye ek disc hai, koi solid ring nahi — average asteroids ke beech 1 million km ka gap hota hai. Movies wala dense field galat hai!',
      'Jupiter ki gravity resonances ne yaha gaps (Kirkwood) banaye hain — shader me ye belt bhi Kepler speeds par ghoomta hai.',
    ],
  },
};
