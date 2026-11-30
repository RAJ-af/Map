/**
 * ZETA-LEGACY — Solar system physics core (Phase 1: Sun · Earth · Moon · Solar swarm)
 *
 * Game units: 1 AU = 400 units. Distances / radii are COMPRESSED so everything is visible,
 * but orbital MECHANICS are real: GM values are derived from Kepler's 3rd law so the
 * periods are exact (Earth = 365.256 d, Moon = 27.32 d). Bodies are integrated with a
 * leapfrog (kick-drift-kick) N-body integrator: Sun gravity + Earth<->Moon mutual gravity.
 * Time unit = days.
 */

export const TAU = Math.PI * 2;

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

export type V3 = [number, number, number];

export interface SimState {
  t: number; // days since perihelion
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
  overview: {
    name: 'SOLAR OVERVIEW',
    type: 'Phase 1 — Inner system',
    color: '#5cc8ff',
    stats: [
      ['Timeline', '2057 — Helios era'],
      ['Scale', '1 AU = 400 map units'],
      ['Bodies', 'Sun · Earth · Moon'],
      ['Infrastructure', 'Helios Array (Dyson swarm)'],
      ['Physics', 'Kepler + N-body gravity'],
      ['Earth year', '365.256 days'],
      ['Lunar month', '27.32 days'],
    ],
    notes: [
      'Sizes and distances are compressed so you can see everything on a phone screen. Masses, speeds, gravity and periods shown in this panel are real values.',
      'Ye base map hai — baaki planets (Mars, Jupiter…) next phase me isi system me add honge.',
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
      'Har panel ka sun-facing side gold mirror foil hai (sunlight absorb karke), aur space-facing side dark photovoltaic cell with cyan status-frame. Panels Kepler orbits me ghoomte hain — speed real physics se aati hai.',
      'ENERGY RELAY spike equatorial ring par ghoomte hue Earth ko power beam bhejta hai. Gameplay: ye energy Earth grid, Moon bases, ship reactors, electric gun aur bike battery charge karegi. Array par attack = power cut.',
    ],
  },
  earth: {
    name: 'EARTH',
    type: 'Terrestrial planet — Home',
    color: '#4ea8ff',
    stats: [
      ['Mass', '5.972 × 10²⁴ kg'],
      ['Radius', '6,371 km'],
      ['Surface gravity', '9.807 m/s²  (1 g)'],
      ['Escape velocity', '11.19 km/s'],
      ['Mean temp', '288 K  (15 °C)'],
      ['Rotation', '23 h 56 m'],
      ['Axial tilt', '23.44°'],
      ['Atmosphere', '78% N₂ · 21% O₂'],
    ],
    notes: [
      'Landmark: ZETA HQ — training grounds, command centre and launch complex of the agency.',
      'Night side shows city lights; the day/night terminator is lit by the real Sun direction.',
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
};
