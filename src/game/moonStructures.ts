import * as THREE from "three";

/* =====================================================================
 * ZETA-LEGACY — Moon surface structures
 * Every structure is built from NAMED parts (e.g. habitat_body, wing_L,
 * engine_L, hatch, light_strip) so the GLB export keeps a clean node
 * hierarchy for animation in Godot 4.
 * ===================================================================== */

export const MATS = {
  hullLight: new THREE.MeshStandardMaterial({ color: 0xd7dde6, roughness: 0.5, metalness: 0.45 }),
  hullMid: new THREE.MeshStandardMaterial({ color: 0x8d949e, roughness: 0.6, metalness: 0.5 }),
  hullDark: new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.5, metalness: 0.7 }),
  padDark: new THREE.MeshStandardMaterial({ color: 0x43484f, roughness: 0.85, metalness: 0.3 }),
  tank: new THREE.MeshStandardMaterial({ color: 0xb8bfc7, roughness: 0.35, metalness: 0.65 }),
  frost: new THREE.MeshStandardMaterial({ color: 0xe8f2fa, roughness: 0.9, metalness: 0.0 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xa9d4ff, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.28 }),
  panel: new THREE.MeshStandardMaterial({ color: 0x14264e, roughness: 0.3, metalness: 0.75 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.95 }),
  bolt: new THREE.MeshStandardMaterial({ color: 0x565d66, roughness: 0.4, metalness: 0.85 }),
  rust: new THREE.MeshStandardMaterial({ color: 0x5a4638, roughness: 0.9, metalness: 0.15 }),
  scorchMat: new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 1, metalness: 0 }),
  suit: new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.75, metalness: 0.05 }),
  suitAccent: new THREE.MeshStandardMaterial({ color: 0xd96a2a, roughness: 0.7, metalness: 0.1 }),
  visor: new THREE.MeshStandardMaterial({ color: 0x0a1420, roughness: 0.15, metalness: 0.6, emissive: 0x2a5a7a, emissiveIntensity: 0.5 }),
  zetaGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0x35e0ff, emissiveIntensity: 2.0, roughness: 0.4, metalness: 0.5 }),
  redGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff3b30, emissiveIntensity: 2.4, roughness: 0.4 }),
  warmGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xffc94a, emissiveIntensity: 2.0, roughness: 0.4 }),
  amberGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xffa22e, emissiveIntensity: 2.2, roughness: 0.4 }),
  alienHull: new THREE.MeshStandardMaterial({ color: 0x0b0f15, roughness: 0.25, metalness: 0.9 }),
  alienHull2: new THREE.MeshStandardMaterial({ color: 0x131a24, roughness: 0.35, metalness: 0.8 }),
  alienGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0x19e0ff, emissiveIntensity: 2.0, roughness: 0.35, metalness: 0.4 }),
  alienRed: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff3524, emissiveIntensity: 2.6, roughness: 0.35 }),
  medkitWhite: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }),
  medkitRed: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xe23b30, emissiveIntensity: 1.8, roughness: 0.5 }),
};

export interface Pulse { mat: THREE.MeshStandardMaterial; base: number; speed: number; ph: number }
export interface Spinner { obj: THREE.Object3D; speed: number; axis: "x" | "y" | "z" }
export interface Drone { g: THREE.Group; cx: number; cz: number; r: number; y: number; sp: number; ph: number }
export interface Structure {
  group: THREE.Group;
  pulses: Pulse[];
  spinners: Spinner[];
  drones: Drone[];
  mothership?: THREE.Group;
}

const TAU = Math.PI * 2;

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadows = false, name?: string) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (shadows) m.castShadow = true;
  if (name) m.name = name;
  return m;
}
function grp(name: string, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
}
function pulseOf(mat: THREE.MeshStandardMaterial, base: number, speed: number, ph: number, pulses: Pulse[]) {
  pulses.push({ mat, base, speed, ph });
  return mat;
}
/** small hex bolt head */
function boltMesh(x: number, y: number, z: number, s = 0.09) {
  return mesh(new THREE.CylinderGeometry(s, s, s * 0.8, 6), MATS.bolt, x, y, z, false, "bolt");
}
/** dark damage decal patch (flat circle slightly above surface normal-ish) */
function damagePatch(x: number, y: number, z: number, r: number, rot?: THREE.Euler) {
  const m = mesh(new THREE.CircleGeometry(r, 10), new THREE.MeshBasicMaterial({ color: 0x08090b, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), x, y, z, false, "damage_mark");
  if (rot) m.rotation.copy(rot);
  return m;
}
/** glowing text sign panel (readable from far) */
export function textSign(text: string, color: string, w = 7, h = 3.2) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 112;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(4,10,14,0.92)";
  g.fillRect(0, 0, 256, 112);
  g.strokeStyle = color;
  g.lineWidth = 6;
  g.strokeRect(6, 6, 244, 100);
  g.fillStyle = color;
  g.font = "bold 64px monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 128, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide, toneMapped: false }), 0, 0, 0, false, `sign_${text.replace(/\W+/g, "")}`);
  return m;
}
function beamColumn(name: string, color: number, h: number, r = 2.0) {
  const m = mesh(
    new THREE.CylinderGeometry(r * 0.55, r, h, 12, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    0, h / 2, 0, false, name
  );
  return m;
}

/* =====================================================================
 * ZETA OUTPOST — habitat, dome, pad, solar farm, comm tower, fuel depot,
 * crates, floodlights, emergency bike, rover
 * ===================================================================== */
export function buildZetaOutpost(_h: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = grp("ZetaOutpost");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  /* landing pad */
  g.add(mesh(new THREE.CylinderGeometry(24, 26, 1.6, 28), MATS.padDark, 0, 0.8, 0, S, "landing_pad"));
  const padRing = mesh(new THREE.TorusGeometry(22.5, 0.35, 8, 56), MATS.zetaGlow, 0, 1.7, 0, false, "pad_ring_glow");
  padRing.rotation.x = Math.PI / 2;
  g.add(padRing);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.6, 6), MATS.hullMid, Math.cos(a) * 24.5, 2.4, Math.sin(a) * 24.5, S, `pad_light_post_${i}`));
    g.add(mesh(new THREE.SphereGeometry(0.32, 8, 8), MATS.zetaGlow, Math.cos(a) * 24.5, 3.9, Math.sin(a) * 24.5, false, `pad_light_${i}`));
  }
  for (const [ox, w] of [[-3, 1.1], [3, 1.1], [0, 6.4]] as [number, number][]) {
    const bar = mesh(new THREE.BoxGeometry(w, 0.06, 1.4), MATS.hullDark, ox, 1.66, 0, false, "pad_marking");
    if (ox === 0) bar.rotation.z = Math.PI / 2;
    g.add(bar);
  }

  /* habitat capsule */
  const hab = grp("habitat", -8, 0, -16);
  const body = mesh(new THREE.CapsuleGeometry(4.8, 13, 8, 20), MATS.hullLight, 0, 6.2, 0, S, "habitat_body");
  body.rotation.z = Math.PI / 2;
  hab.add(body);
  for (let i = 0; i < 4; i++) {
    const z = [-5.0, -3.2, 3.2, 5.0][i];
    hab.add(mesh(new THREE.BoxGeometry(11, 0.8, 0.25), MATS.zetaGlow, 0, 6.6, z, false, `habitat_window_${i}`));
  }
  // panel seam + bolts on habitat flank
  hab.add(mesh(new THREE.BoxGeometry(0.14, 2.2, 9), MATS.hullMid, 4.78, 6.2, 0, false, "habitat_seam"));
  for (let i = 0; i < 6; i++) hab.add(boltMesh(4.82, 3.6 + i * 1.05, -2.6 + (i % 2) * 5.2).clone());
  hab.add(mesh(new THREE.BoxGeometry(7, 0.3, 1.4), MATS.hullMid, 0, 11.2, 0, S, "habitat_roof_rack"));
  hab.add(mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.2, 6), MATS.hullMid, 3.2, 13, 0, S, "habitat_antenna"));
  hab.add(mesh(new THREE.SphereGeometry(0.3, 8, 8), MATS.redGlow, 3.2, 15.2, 0, false, "habitat_beacon"));
  for (const [x, z] of [[-7.5, -3], [-7.5, 3], [7.5, -3], [7.5, 3], [0, -4.4], [0, 4.4]] as [number, number][]) {
    const leg = mesh(new THREE.CylinderGeometry(0.42, 0.55, 3.6, 8), MATS.hullDark, x, 1.8, z, S, "habitat_leg");
    leg.rotation.x = z !== 0 ? Math.sign(z) * 0.1 : 0;
    leg.rotation.z = x !== 0 ? -Math.sign(x) * 0.1 : 0;
    hab.add(leg);
    hab.add(mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.3, 10), MATS.hullDark, x, 0.2, z, false, "habitat_foot"));
  }
  g.add(hab);

  /* observation dome */
  const dome = grp("observation_dome", 8, 0, -14);
  dome.add(mesh(new THREE.CylinderGeometry(5.4, 5.8, 1.1, 20), MATS.hullMid, 0, 0.55, 0, S, "dome_base"));
  dome.add(mesh(new THREE.SphereGeometry(4.6, 24, 16, 0, TAU, 0, Math.PI / 2), MATS.glass, 0, 1.1, 0, false, "dome_glass"));
  dome.add(mesh(new THREE.SphereGeometry(1.6, 12, 10), pulseOf(MATS.zetaGlow.clone(), 1.4, 1.1, 0.3, pulses), 0, 2.4, 0, false, "dome_inner_glow"));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    dome.add(mesh(new THREE.BoxGeometry(0.3, 4.6, 0.3), MATS.hullMid, Math.cos(a) * 3.9, 3.2, Math.sin(a) * 3.9, S, `dome_rib_${i}`));
  }
  const tube = mesh(new THREE.CylinderGeometry(1.3, 1.3, 12, 12), MATS.hullLight, -2.5, 2.3, -10.5, S, "connect_tube");
  tube.rotation.x = Math.PI / 2;
  tube.rotation.y = Math.PI / 2;
  dome.add(tube);
  const tubeRing = mesh(new THREE.TorusGeometry(1.35, 0.14, 8, 20), MATS.zetaGlow, 3.4, 2.3, -10.5, false, "tube_ring_glow");
  tubeRing.rotation.y = Math.PI / 2;
  dome.add(tubeRing);
  g.add(dome);

  /* solar farm */
  for (let i = 0; i < 3; i++) {
    const pv = grp(`solar_array_${i}`, 22 + i * 15, 0, 14);
    pv.add(mesh(new THREE.CylinderGeometry(0.3, 0.4, 3.2, 8), MATS.hullDark, 0, 1.6, 0, S, "solar_pole"));
    const panel = grp("solar_panel", 0, 3.4, 0);
    panel.add(mesh(new THREE.BoxGeometry(12, 0.22, 6.4), MATS.panel, 0, 0, 0, S, "panel_surface"));
    panel.add(mesh(new THREE.BoxGeometry(12.2, 0.08, 0.5), MATS.hullMid, 0, 0.12, 3.2, false, "panel_frame"));
    panel.add(mesh(new THREE.BoxGeometry(12.2, 0.08, 0.5), MATS.hullMid, 0, 0.12, -3.2, false, "panel_frame"));
    panel.rotation.z = -0.35;
    pv.add(panel);
    g.add(pv);
  }

  /* comm tower + rotating dish */
  const tower = grp("comm_tower", -24, 0, 12);
  tower.add(mesh(new THREE.CylinderGeometry(0.55, 0.9, 4, 8), MATS.hullDark, 0, 2, 0, S, "tower_base"));
  tower.add(mesh(new THREE.CylinderGeometry(0.26, 0.42, 17, 6), MATS.hullMid, 0, 12, 0, S, "tower_mast"));
  for (const hy of [7, 11, 15]) {
    const r = mesh(new THREE.TorusGeometry(0.55 - hy * 0.012, 0.07, 6, 16), MATS.hullDark, 0, hy, 0, false, "tower_ring");
    r.rotation.x = Math.PI / 2;
    tower.add(r);
  }
  const dishGroup = grp("dish_assembly", 0, 19, 0);
  const dish = mesh(new THREE.SphereGeometry(1.9, 14, 10, 0, TAU, 0, 1.15), MATS.hullLight, 0, 0, 0, S, "dish");
  dish.rotation.x = Math.PI - 0.9;
  dishGroup.add(dish);
  dishGroup.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 6), MATS.hullMid, 0, 0, 1.1, false, "dish_feed"));
  tower.add(dishGroup);
  spinners.push({ obj: dishGroup, speed: 0.55, axis: "y" });
  tower.add(mesh(new THREE.SphereGeometry(0.42, 8, 8), MATS.redGlow, 0, 20.6, 0, false, "tower_beacon"));
  g.add(tower);

  /* fuel depot */
  const fuel = grp("fuel_depot", 26, 0, -16);
  for (const [x, z] of [[-2.2, 0], [2.2, 0]] as [number, number][]) {
    const t = mesh(new THREE.CapsuleGeometry(1.5, 4.5, 6, 14), MATS.tank, x, 2.1, z, S, "fuel_tank");
    t.rotation.z = Math.PI / 2;
    fuel.add(t);
    const b1 = mesh(new THREE.TorusGeometry(1.52, 0.09, 6, 20), MATS.hullDark, x - 1.6, 2.1, z, false, "fuel_band");
    b1.rotation.y = Math.PI / 2;
    fuel.add(b1);
    const b2 = mesh(new THREE.TorusGeometry(1.52, 0.09, 6, 20), MATS.hullDark, x + 1.6, 2.1, z, false, "fuel_band");
    b2.rotation.y = Math.PI / 2;
    fuel.add(b2);
    for (const lx of [x - 1.6, x + 1.6]) fuel.add(mesh(new THREE.BoxGeometry(0.35, 1.4, 1.6), MATS.hullDark, lx, 0.7, z, S, "fuel_stand"));
  }
  fuel.add(mesh(new THREE.BoxGeometry(6.4, 0.1, 0.4), MATS.warmGlow, 0, 0.06, 2.2, false, "hazard_strip"));
  g.add(fuel);

  /* crates */
  for (let i = 0; i < 9; i++) {
    const s = 1.1 + (i % 3) * 0.28;
    const cr = mesh(new THREE.BoxGeometry(s, s, s), MATS.hullDark, -20 + (i % 3) * 2.1, s / 2 + Math.floor(i / 3) * s, 6 + Math.floor(i / 3) * 2.2, S, `crate_${i}`);
    cr.rotation.y = (i * 0.7) % TAU;
    g.add(cr);
  }
  g.add(mesh(new THREE.BoxGeometry(2.4, 0.12, 0.3), MATS.zetaGlow, -19, 0.07, 9.4, false, "crate_zone_strip"));

  /* floodlight masts */
  for (const [x, z] of [[-14, 10], [16, -2]] as [number, number][]) {
    const fm = grp(`floodlight_${x}_${z}`, x, 0, z);
    fm.add(mesh(new THREE.CylinderGeometry(0.18, 0.3, 7.5, 6), MATS.hullDark, 0, 3.75, 0, S, "floodlight_mast"));
    fm.add(mesh(new THREE.BoxGeometry(1.5, 0.5, 0.6), MATS.hullMid, 0, 7.6, 0, S, "floodlight_head"));
    fm.add(mesh(new THREE.BoxGeometry(1.3, 0.28, 0.15), MATS.zetaGlow, 0, 7.35, -0.25, false, "floodlight_lens"));
    g.add(fm);
  }

  /* emergency bike (story prop) */
  const bike = grp("emergency_bike", 12, 0, -22);
  bike.rotation.y = 0.65;
  const bFrame = mesh(new THREE.BoxGeometry(2.2, 0.5, 0.9), MATS.hullDark, 0, 0.95, 0, S, "bike_body");
  bFrame.rotation.z = -0.06;
  bike.add(bFrame);
  bike.add(mesh(new THREE.BoxGeometry(1.0, 0.34, 0.72), MATS.hullMid, 0.45, 1.25, 0, S, "bike_seat"));
  const bar = mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 14, Math.PI), MATS.hullMid, -1.0, 1.42, 0, S, "bike_handlebar");
  bar.rotation.y = Math.PI / 2;
  bike.add(bar);
  bike.add(mesh(new THREE.SphereGeometry(0.2, 8, 8), MATS.zetaGlow, -1.18, 1.3, 0, false, "bike_headlight"));
  bike.add(mesh(new THREE.BoxGeometry(1.7, 0.09, 0.16), MATS.zetaGlow, 0.1, 1.22, 0, false, "bike_glow_strip"));
  const wGeo = new THREE.TorusGeometry(0.58, 0.17, 10, 22);
  for (const wx of [-0.92, 0.92]) {
    const w = mesh(wGeo, MATS.tire, wx, 0.58, 0, S, "bike_wheel");
    w.rotation.y = Math.PI / 2;
    bike.add(w);
    const rim = mesh(new THREE.TorusGeometry(0.34, 0.05, 6, 18), MATS.zetaGlow, wx, 0.58, 0, false, "bike_rim_glow");
    rim.rotation.y = Math.PI / 2;
    bike.add(rim);
  }
  g.add(bike);

  /* rover */
  const rover = grp("rover", -4, 0, 22);
  rover.rotation.y = -0.5;
  rover.add(mesh(new THREE.BoxGeometry(3.4, 0.9, 2.0), MATS.hullLight, 0, 1.0, 0, S, "rover_body"));
  rover.add(mesh(new THREE.BoxGeometry(1.6, 0.8, 1.7), MATS.hullMid, -0.4, 1.8, 0, S, "rover_cabin"));
  rover.add(mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), MATS.zetaGlow, -0.4, 2.6, 0, false, "rover_sensor"));
  const wGeo6 = new THREE.CylinderGeometry(0.5, 0.5, 0.42, 12);
  for (const [wx, wz] of [[-1.25, -1.05], [0, -1.05], [1.25, -1.05], [-1.25, 1.05], [0, 1.05], [1.25, 1.05]] as [number, number][]) {
    const w = mesh(wGeo6, MATS.tire, wx, 0.5, wz, S, "rover_wheel");
    w.rotation.x = Math.PI / 2;
    rover.add(w);
  }
  g.add(rover);

  return { group: g, pulses, spinners, drones: [] };
}

/* =====================================================================
 * ALIEN BASE — spire, orbit rings, monoliths, pods, mothership, drones
 * ===================================================================== */
export function buildAlienBase(_h: (x: number, z: number) => number, shadows: boolean, dronesN: number, spiresN: number): Structure {
  const g = grp("AlienBase");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const drones: Drone[] = [];
  const S = shadows;

  const ring = mesh(new THREE.CircleGeometry(74, 44), new THREE.MeshBasicMaterial({ color: 0x11181c, transparent: true, opacity: 0.6, depthWrite: false }), 0, 0.22, 0, false, "corrupted_ground");
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ch = mesh(new THREE.BoxGeometry(1.0, 0.12, 62), pulseOf(MATS.alienGlow.clone(), 0.8, 1.4 + (i % 3) * 0.4, i, pulses), Math.cos(a) * 34, 0.4, Math.sin(a) * 34, false, `ground_channel_${i}`);
    ch.rotation.y = -a + Math.PI / 2;
    g.add(ch);
  }

  const segs: [number, number, number][] = [[8.5, 12, 6], [6.6, 13, 19], [5.0, 13, 33], [3.6, 12, 47], [2.2, 10, 60]];
  segs.forEach(([r, h, y], i) => {
    g.add(mesh(new THREE.ConeGeometry(r, h, 6), MATS.alienHull, 0, y + h / 2 - 6, 0, S, `spire_segment_${i}`));
    const tr = mesh(new THREE.TorusGeometry(r * 0.92, 0.4, 8, 40), pulseOf(MATS.alienGlow.clone(), 1.9, 1.3, y, pulses), 0, y - 1.5, 0, false, `spire_ring_${i}`);
    tr.rotation.x = Math.PI / 2;
    g.add(tr);
  });
  g.add(mesh(new THREE.SphereGeometry(2.6, 14, 12), pulseOf(MATS.alienGlow.clone(), 2.6, 0.8, 0, pulses), 0, 72, 0, false, "spire_orb"));
  g.add(mesh(new THREE.ConeGeometry(0.5, 7, 6), MATS.alienHull2, 0, 76.5, 0, S, "spire_needle"));
  const pl = new THREE.PointLight(0x19c8e8, 2.4, 190, 1.7);
  pl.position.set(0, 40, 0);
  pl.name = "spire_light";
  g.add(pl);

  for (const [r, ty, tz, sp, i] of [[16, 30, 0.5, 0.32, 0], [12.5, 44, -0.35, -0.24, 1], [9.5, 56, 1.15, 0.42, 2]] as [number, number, number, number, number][]) {
    const rg = grp(`orbit_ring_${i}`, 0, 0, 0);
    rg.add(mesh(new THREE.TorusGeometry(r, 0.42, 8, 48), pulseOf(MATS.alienGlow.clone(), 2.0, 1.1, ty, pulses), 0, ty, 0, false, "ring_halo"));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU;
      rg.add(mesh(new THREE.OctahedronGeometry(0.9, 0), MATS.alienGlow, Math.cos(a) * r, ty, Math.sin(a) * r, false, "ring_node"));
    }
    rg.rotation.z = tz;
    g.add(rg);
    spinners.push({ obj: rg, speed: sp, axis: "y" });
  }

  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const mono = grp(`monolith_${i}`, Math.cos(a) * 36, 0, Math.sin(a) * 36);
    mono.add(mesh(new THREE.BoxGeometry(2.6, 16, 1.1), MATS.alienHull, 0, 8, 0, S, "monolith_slab"));
    mono.add(mesh(new THREE.BoxGeometry(0.28, 12, 0.1), pulseOf(MATS.alienGlow.clone(), 1.5, 0.9 + (i % 3) * 0.5, i * 1.3, pulses), 0, 8, 0.58, false, "monolith_glyph"));
    mono.rotation.y = -a + Math.PI / 2;
    mono.rotation.z = Math.sin(i * 2.7) * 0.06;
    g.add(mono);
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.35;
    const pod = grp(`egg_pod_${i}`, Math.cos(a) * 56, 0, Math.sin(a) * 56);
    const egg = mesh(new THREE.SphereGeometry(3.2, 14, 12), MATS.alienHull2, 0, 3.4, 0, S, "egg_shell");
    egg.scale.y = 1.55;
    pod.add(egg);
    const seam = mesh(new THREE.TorusGeometry(2.1, 0.14, 6, 26), pulseOf(MATS.alienGlow.clone(), 1.6, 1.0, i, pulses), 0, 3.4, 0, false, "egg_seam");
    seam.rotation.x = Math.PI / 2;
    pod.add(seam);
    g.add(pod);
  }

  for (let i = 0; i < spiresN; i++) {
    const a = (i / spiresN) * TAU + 1.2;
    const mx = Math.cos(a) * 66, mz = Math.sin(a) * 66;
    const h = 18 + (i % 3) * 9;
    g.add(mesh(new THREE.ConeGeometry(2.0, h, 5), MATS.alienHull, mx, h / 2, mz, S, `perimeter_spire_${i}`));
    g.add(mesh(new THREE.SphereGeometry(0.55, 8, 8), MATS.alienGlow, mx, h + 0.6, mz, false, `perimeter_tip_${i}`));
  }

  /* mothership */
  const mothership = grp("mothership", 0, 128, 0);
  const prof: [number, number][] = [[0, 12], [20, 14], [46, 7], [70, 3], [88, 6], [82, 13], [58, 18], [30, 20], [0, 15]];
  mothership.add(mesh(new THREE.LatheGeometry(prof.map(([rr, yy]) => new THREE.Vector2(rr, yy)), 44), MATS.alienHull, 0, 0, 0, S, "mothership_hull"));
  const orbRing = mesh(new THREE.TorusGeometry(66, 1.5, 8, 64), pulseOf(MATS.alienGlow.clone(), 2.4, 0.7, 0, pulses), 0, 9, 0, false, "mothership_ring");
  orbRing.rotation.x = Math.PI / 2;
  mothership.add(orbRing);
  const under = mesh(new THREE.SphereGeometry(10, 14, 10, 0, TAU, 0, 1.35), MATS.alienGlow, 0, -2, 0, false, "mothership_underglow");
  under.rotation.x = Math.PI;
  mothership.add(under);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    mothership.add(mesh(new THREE.ConeGeometry(0.8, 6, 5), MATS.alienHull2, Math.cos(a) * 14, 22, Math.sin(a) * 14, S, `mothership_spike_${i}`));
  }
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x19c8e8, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = mesh(new THREE.CylinderGeometry(10, 26, 120, 24, 1, true), beamMat, 0, -60, 0, false, "mothership_tractor_beam");
  mothership.add(beam);
  mothership.userData.beamMat = beamMat;
  g.add(mothership);

  /* patrol drones */
  for (let i = 0; i < dronesN; i++) {
    const dg = grp(`drone_${i}`, 0, 0, 0);
    dg.add(mesh(new THREE.SphereGeometry(1.3, 12, 10), MATS.alienHull2, 0, 0, 0, S, "drone_body"));
    dg.add(mesh(new THREE.SphereGeometry(0.44, 8, 8), MATS.alienRed, 0, 0, -1.15, false, "drone_eye"));
    const halo = mesh(new THREE.TorusGeometry(1.9, 0.09, 6, 22), MATS.alienGlow, 0, 0, 0, false, "drone_halo");
    halo.rotation.x = Math.PI / 2;
    dg.add(halo);
    dg.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5), MATS.alienHull2, 0, 1.4, 0, false, "drone_mast"));
    g.add(dg);
    drones.push({ g: dg, cx: 0, cz: 0, r: 30 + (i % 5) * 16, y: 14 + (i % 4) * 12, sp: (0.14 + (i % 3) * 0.09) * (i % 2 ? 1 : -1), ph: (i / Math.max(dronesN, 1)) * TAU });
  }

  return { group: g, pulses, spinners, drones, mothership };
}

/* =====================================================================
 * CRASH ZONE — torn hull, panels, bolts, damage marks, skid marks
 * ===================================================================== */
export function buildCrashSite(_h: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = grp("CrashSite");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  const scorch = mesh(new THREE.CircleGeometry(36, 30), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.85, depthWrite: false }), 0, 0.3, 0, false, "scorch_ground");
  scorch.rotation.x = -Math.PI / 2;
  g.add(scorch);

  const hullA = mesh(new THREE.CylinderGeometry(4.2, 4.9, 14, 12, 1, true), MATS.hullMid, -7, 2.6, 3, S, "hull_section_a");
  hullA.rotation.set(0.9, 0.5, 1.35);
  g.add(hullA);
  g.add(damagePatch(-7, 2.6, 3, 1.6, new THREE.Euler(1.2, 0.5, 0)).clone());
  const hullB = mesh(new THREE.CylinderGeometry(3.6, 4.2, 9, 12, 1, true), MATS.hullLight, 9, 1.8, -6, S, "hull_section_b");
  hullB.rotation.set(-0.4, -0.9, 0.6);
  g.add(hullB);

  /* torn panels with bolt rows */
  for (let i = 0; i < 7; i++) {
    const px = -3 + i * 1.9, py = 0.7 + (i % 3) * 0.4, pz = -2 + (i % 4) * 2.4;
    const p = mesh(new THREE.BoxGeometry(2.6 + (i % 3), 0.14, 0.9), MATS.hullDark, px, py, pz, S, `torn_panel_${i}`);
    p.rotation.set((i % 3) * 0.4, i * 0.9, (i % 2) * 0.7);
    g.add(p);
    if (i % 2 === 0) {
      for (let b = 0; b < 3; b++) {
        const bt = boltMesh(px - 0.8 + b * 0.8, py + 0.12, pz);
        bt.rotation.copy(p.rotation);
        g.add(bt);
      }
    }
    if (i % 3 === 0) {
      const d = damagePatch(px, py + 0.09, pz, 0.55);
      d.rotation.x = -Math.PI / 2;
      g.add(d);
    }
  }

  /* big wing panel with bolt rows + broken glow strip */
  const wing = mesh(new THREE.BoxGeometry(11, 0.28, 4.4), MATS.hullLight, 4, 1.2, 12, S, "wing_panel");
  wing.rotation.set(-0.28, 0.7, 0.12);
  g.add(wing);
  for (let b = 0; b < 8; b++) {
    const bt = boltMesh(4 + (b - 3.5) * 1.25, 1.42, 10.6 + (b % 2) * 2.4);
    bt.rotation.set(-0.28, 0.7, 0.12);
    g.add(bt);
  }
  const stripOk = mesh(new THREE.BoxGeometry(3.2, 0.08, 0.14), MATS.zetaGlow, 6.8, 1.44, 13.2, false, "light_strip_intact");
  stripOk.rotation.set(-0.28, 0.7, 0.12);
  g.add(stripOk);
  const stripDead = mesh(new THREE.BoxGeometry(2.6, 0.08, 0.14), MATS.hullDark, 2.4, 1.3, 11.0, false, "light_strip_dead");
  stripDead.rotation.set(-0.28, 0.7, 0.12);
  g.add(stripDead);
  const dWing = damagePatch(8.2, 1.35, 11.0, 1.1, wing.rotation);
  g.add(dWing);

  /* skid marks + debris */
  for (let i = 0; i < 5; i++) {
    const sk = mesh(new THREE.BoxGeometry(1.1, 0.06, 9 + i * 3), new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, opacity: 0.7, depthWrite: false }), -14 + i * 6, 0.32, 18 + i * 2, false, `skid_mark_${i}`);
    sk.rotation.y = 0.35;
    g.add(sk);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + (i % 3) * 0.4;
    const rr = 8 + (i % 5) * 5.5;
    const d = mesh(new THREE.BoxGeometry(0.8 + (i % 3), 0.4 + (i % 2) * 0.5, 0.7 + (i % 4) * 0.6), MATS.hullDark, Math.cos(a) * rr, 0.5, Math.sin(a) * rr, S, `debris_${i}`);
    d.rotation.set((i % 3) * 0.5, i, (i % 2) * 0.8);
    g.add(d);
  }
  /* scorched engine block with rust streaks */
  const engine = mesh(new THREE.CylinderGeometry(1.6, 2.0, 3.4, 10), MATS.rust, -12, 1.1, -8, S, "engine_block");
  engine.rotation.z = 1.35;
  g.add(engine);
  g.add(mesh(new THREE.TorusGeometry(1.62, 0.14, 6, 18), MATS.hullDark, -12, 1.1, -8, false, "engine_ring")).children;
  (g.children[g.children.length - 1] as THREE.Mesh).rotation.y = Math.PI / 2;
  for (let i = 0; i < 4; i++) g.add(damagePatch(-12 + (i - 1.5) * 0.9, 1.1 + (i % 2) * 0.6, -8 + (i % 3), 0.5));

  const flickMat = new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff8844, emissiveIntensity: 2.6, roughness: 0.4 });
  pulses.push({ mat: flickMat, base: 2.6, speed: 6.5, ph: 1 });
  g.add(mesh(new THREE.SphereGeometry(0.4, 8, 8), flickMat, 6.2, 1.0, -4.5, false, "wreck_light"));
  const pl = new THREE.PointLight(0xff8844, 1.4, 46, 2);
  pl.position.set(6.2, 3, -4.5);
  pl.name = "wreck_point_light";
  g.add(pl);

  return { group: g, pulses, spinners, drones: [] };
}

/* =====================================================================
 * SIGNAL SITE — stepped pyramid, mast, rings, rotating halo
 * ===================================================================== */
export function buildSignalSite(_h: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = grp("SignalSite");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  for (const [s, h, y, i] of [[12, 1.6, 0.8, 0], [8.6, 1.6, 2.4, 1], [5.4, 1.6, 4.0, 2]] as [number, number, number, number][]) {
    g.add(mesh(new THREE.BoxGeometry(s, h, s), MATS.hullDark, 0, y, 0, S, `base_step_${i}`));
  }
  g.add(mesh(new THREE.ConeGeometry(1.7, 54, 6), MATS.alienHull, 0, 31, 0, S, "signal_mast"));
  for (const hy of [16, 28, 40, 50]) {
    const tr = mesh(new THREE.TorusGeometry(3.4 - hy * 0.035, 0.24, 8, 30), pulseOf(MATS.warmGlow.clone(), 2.0, 2.1, hy, pulses), 0, hy, 0, false, "signal_ring");
    tr.rotation.x = Math.PI / 2;
    g.add(tr);
  }
  g.add(mesh(new THREE.SphereGeometry(1.7, 12, 10), pulseOf(MATS.warmGlow.clone(), 3.0, 1.2, 0, pulses), 0, 55.4, 0, false, "emitter_orb"));
  const halo = grp("emitter_halo", 0, 0, 0);
  halo.add(mesh(new THREE.TorusGeometry(4.4, 0.14, 6, 30), MATS.warmGlow, 0, 55.4, 0, false, "halo_ring"));
  halo.rotation.x = 0.5;
  g.add(halo);
  spinners.push({ obj: halo, speed: 0.8, axis: "y" });
  g.add(mesh(new THREE.BoxGeometry(0.22, 50, 0.22), MATS.warmGlow, 0, 30, 0, false, "mast_glow_strip"));
  for (let b = 0; b < 4; b++) {
    const a = (b / 4) * TAU + 0.7;
    g.add(boltMesh(Math.cos(a) * 4.6, 1.9, Math.sin(a) * 4.6, 0.12));
  }

  return { group: g, pulses, spinners, drones: [] };
}

/* =====================================================================
 * CAPTAIN SITE — wrecked circular emergency robot + unconscious captain
 * rescue spot (story: P1 wake-up scene)
 * ===================================================================== */
export function buildCaptainSite(_h: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = grp("CaptainSite");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  /* wrecked circular emergency robot */
  const robot = grp("emergency_robot", -6, 0, -4);
  robot.rotation.y = 0.9;
  const ringSeg = mesh(new THREE.TorusGeometry(2.6, 0.75, 10, 30, 4.6), MATS.hullDark, 0, 0.75, 0, S, "robot_ring_body");
  ringSeg.rotation.x = Math.PI / 2;
  robot.add(ringSeg);
  const ringPanel = mesh(new THREE.BoxGeometry(3.4, 0.5, 1.3), MATS.hullLight, 0.9, 0.72, 0.6, S, "robot_chest_panel");
  robot.add(ringPanel);
  for (let b = 0; b < 4; b++) robot.add(boltMesh(0.3 + b * 0.5, 1.0, 0.6, 0.07));
  const head = mesh(new THREE.SphereGeometry(0.95, 12, 10), MATS.hullMid, -1.7, 0.85, -0.8, S, "robot_head");
  robot.add(head);
  const visor = mesh(new THREE.SphereGeometry(0.55, 10, 8, 0, TAU, 0, 1.25), MATS.visor, -1.7, 0.9, -0.35, false, "robot_visor");
  visor.rotation.x = 1.35;
  robot.add(visor);
  const dmg = damagePatch(0.9, 0.98, 0.6, 0.7);
  dmg.rotation.x = -Math.PI / 2;
  robot.add(dmg);
  /* medkit arm still attached */
  const arm = grp("medkit_arm", 1.4, 0.5, -1.4);
  arm.add(mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.6, 8), MATS.hullMid, 0.4, 0.35, 0, S, "arm_segment"));
  arm.add(mesh(new THREE.BoxGeometry(1.0, 0.55, 0.7), MATS.medkitWhite, 1.25, 0.3, 0, S, "medkit_case"));
  arm.add(mesh(new THREE.BoxGeometry(0.5, 0.14, 0.14), MATS.medkitRed, 1.26, 0.58, 0, false, "medkit_cross_h"));
  arm.add(mesh(new THREE.BoxGeometry(0.14, 0.4, 0.14), MATS.medkitRed, 1.26, 0.58, 0, false, "medkit_cross_v"));
  robot.add(arm);
  /* status light barely alive */
  const stMat = new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff3b30, emissiveIntensity: 1.2, roughness: 0.4 });
  pulses.push({ mat: stMat, base: 1.2, speed: 1.4, ph: 0.4 });
  robot.add(mesh(new THREE.SphereGeometry(0.16, 8, 8), stMat, 0.9, 1.05, 0.6, false, "robot_status_light"));
  /* detached limbs scattered */
  const limb1 = mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.8, 8), MATS.hullMid, -2.6, 0.25, 1.6, S, "robot_arm_detached");
  limb1.rotation.set(0.4, 1.1, 1.4);
  g.add(limb1);
  const limb2 = mesh(new THREE.BoxGeometry(1.2, 0.35, 0.5), MATS.hullDark, -9.4, 0.25, -2.4, S, "robot_panel_detached");
  limb2.rotation.set(0.2, 2.0, 0.5);
  g.add(limb2);
  /* scorch under robot */
  const rs = mesh(new THREE.CircleGeometry(6, 20), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.7, depthWrite: false }), 0, 0.26, 0, false, "robot_scorch");
  rs.rotation.x = -Math.PI / 2;
  robot.add(rs);
  g.add(robot);

  /* unconscious captain */
  const captain = grp("captain", 4.5, 0, 3.5);
  captain.rotation.y = -0.7;
  const cBody = mesh(new THREE.CapsuleGeometry(0.52, 1.55, 6, 12), MATS.suit, 0, 0.52, 0, S, "captain_body");
  cBody.rotation.set(0, 0, Math.PI / 2 - 0.06);
  cBody.rotation.y = 0.35;
  captain.add(cBody);
  captain.add(mesh(new THREE.BoxGeometry(0.55, 0.3, 0.5), MATS.suitAccent, 0.15, 0.86, 0.1, S, "captain_backpack"));
  captain.add(mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), MATS.suitAccent, -0.2, 0.9, 0.42, false, "captain_shoulder_pad"));
  const helm = grp("captain_helmet", -1.28, 0.62, 0.18);
  helm.add(mesh(new THREE.SphereGeometry(0.42, 14, 12), MATS.suit, 0, 0, 0, S, "helmet_shell"));
  const vis = mesh(new THREE.SphereGeometry(0.3, 12, 10, 0, TAU, 0, 1.15), MATS.visor, 0, 0.02, -0.2, false, "helmet_visor");
  vis.rotation.x = 1.45;
  helm.add(vis);
  captain.add(helm);
  const armC = mesh(new THREE.CapsuleGeometry(0.14, 0.8, 4, 8), MATS.suit, 0.9, 0.3, 0.9, S, "captain_arm");
  armC.rotation.set(1.35, 0.4, 0);
  captain.add(armC);
  g.add(captain);

  /* rescue spot: pulsing ring + beacon column + medkit */
  const rescue = grp("rescue_spot", 0.5, 0, -0.6);
  const rr = mesh(new THREE.TorusGeometry(4.2, 0.14, 8, 40), pulseOf(MATS.zetaGlow.clone(), 2.2, 1.6, 0, pulses), 0, 0.14, 0, false, "rescue_ring");
  rr.rotation.x = -Math.PI / 2;
  rescue.add(rr);
  rescue.add(beamColumn("rescue_light_column", 0x35e0ff, 30, 1.6));
  rescue.add(mesh(new THREE.BoxGeometry(1.1, 0.6, 0.7), MATS.medkitWhite, 2.6, 0.35, 1.6, S, "medkit_spare"));
  rescue.add(mesh(new THREE.BoxGeometry(0.5, 0.12, 0.12), MATS.medkitRed, 2.6, 0.68, 1.6, false, "medkit_spare_cross_h"));
  rescue.add(mesh(new THREE.BoxGeometry(0.12, 0.4, 0.12), MATS.medkitRed, 2.6, 0.68, 1.6, false, "medkit_spare_cross_v"));
  g.add(rescue);

  return { group: g, pulses, spinners, drones: [] };
}

/* =====================================================================
 * OXYGEN DEPOT — glowing O2 tank cluster, readable from far
 * ===================================================================== */
export function buildOxygenDepot(_h: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = grp("OxygenDepot");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  g.add(mesh(new THREE.CylinderGeometry(6.2, 6.6, 0.5, 22), MATS.padDark, 0, 0.25, 0, S, "depot_pad"));
  const pr = mesh(new THREE.TorusGeometry(5.9, 0.12, 6, 40), MATS.zetaGlow, 0, 0.55, 0, false, "pad_ring_glow");
  pr.rotation.x = Math.PI / 2;
  g.add(pr);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    const t = grp(`o2_tank_${i}`, Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1);
    t.add(mesh(new THREE.CapsuleGeometry(1.05, 4.2, 6, 14), MATS.tank, 0, 3.1, 0, S, "tank_body"));
    t.add(mesh(new THREE.TorusGeometry(1.06, 0.13, 6, 20), MATS.frost, 0, 2.2, 0, false, "tank_frost_band"));
    const cap = mesh(new THREE.SphereGeometry(0.5, 10, 8), MATS.hullMid, 0, 5.85, 0, false, "tank_valve");
    t.add(cap);
    g.add(t);
  }
  const mani = mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.0, 8), MATS.hullDark, 0, 5.6, 0, S, "manifold_pipe");
  mani.rotation.z = Math.PI / 2;
  g.add(mani);
  /* big O2 sign on pole */
  const pole = grp("sign_assembly", 3.4, 0, -2.6);
  pole.add(mesh(new THREE.CylinderGeometry(0.14, 0.2, 7.2, 6), MATS.hullDark, 0, 3.6, 0, S, "sign_pole"));
  const sign = textSign("O₂", "#57e0ff", 6.4, 2.8);
  sign.position.set(0, 6.6, 0.12);
  sign.name = "o2_sign";
  pole.add(sign);
  const signBack = mesh(new THREE.PlaneGeometry(6.4, 2.8), new THREE.MeshBasicMaterial({ color: 0x0a0f14, side: THREE.DoubleSide, toneMapped: false }), 0, 6.6, -0.02, false, "sign_backing");
  pole.add(signBack);
  g.add(pole);
  g.add(beamColumn("o2_light_column", 0x35e0ff, 60, 1.8));

  return { group: g, pulses, spinners, drones: [] };
}

/* =====================================================================
 * BATTERY CHARGING STATION — glowing charge pad + battery props
 * ===================================================================== */
export function buildBatteryStation(_h: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = grp("BatteryStation");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  g.add(mesh(new THREE.CylinderGeometry(5.6, 6.0, 0.55, 22), MATS.padDark, 0, 0.27, 0, S, "charge_pad"));
  const arcs = mesh(new THREE.TorusGeometry(5.2, 0.14, 6, 40, Math.PI * 1.5), MATS.amberGlow, 0, 0.58, 0, false, "charge_ring_glow");
  arcs.rotation.x = Math.PI / 2;
  arcs.rotation.z = Math.PI * 0.25;
  g.add(arcs);
  for (let i = 0; i < 2; i++) {
    const b = grp(`battery_${i}`, -1.2 + i * 2.4, 0, 0.2);
    b.rotation.y = i * 0.5;
    b.add(mesh(new THREE.BoxGeometry(1.5, 1.05, 0.95), MATS.hullDark, 0, 1.1, 0, S, "battery_case"));
    b.add(mesh(new THREE.BoxGeometry(1.52, 0.16, 0.2), MATS.amberGlow, 0, 1.28, 0.38, false, "battery_glow_strip"));
    b.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 8), MATS.bolt, 0.55, 1.75, 0, false, "battery_terminal"));
    b.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 8), MATS.bolt, -0.55, 1.75, 0, false, "battery_terminal"));
    g.add(b);
  }
  /* charging arc + cables */
  const arcGrp = grp("charging_arch", 0, 0, -2.2);
  arcGrp.add(mesh(new THREE.TorusGeometry(2.6, 0.16, 8, 30, Math.PI), MATS.hullMid, 0, 0, 0, S, "charging_arch"));
  arcGrp.add(mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), MATS.hullDark, -2.6, 0.45, 0, S, "arch_foot"));
  arcGrp.add(mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), MATS.hullDark, 2.6, 0.45, 0, S, "arch_foot"));
  const cg = pulseOf(MATS.amberGlow.clone(), 2.4, 3.2, 0, pulses);
  const chargeBeam = mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 6), cg, 0, 2.35, 0, false, "charge_link_glow");
  arcGrp.add(chargeBeam);
  g.add(arcGrp);
  /* PWR sign */
  const pole = grp("sign_assembly", -3.2, 0, -3.0);
  pole.add(mesh(new THREE.CylinderGeometry(0.14, 0.2, 7.2, 6), MATS.hullDark, 0, 3.6, 0, S, "sign_pole"));
  const sign = textSign("PWR", "#ffb22e", 6.4, 2.8);
  sign.position.set(0, 6.6, 0.12);
  sign.name = "pwr_sign";
  pole.add(sign);
  pole.add(mesh(new THREE.PlaneGeometry(6.4, 2.8), new THREE.MeshBasicMaterial({ color: 0x140f06, side: THREE.DoubleSide, toneMapped: false }), 0, 6.6, -0.02, false, "sign_backing"));
  g.add(pole);
  const stMat = new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xffa22e, emissiveIntensity: 2.0, roughness: 0.4 });
  pulses.push({ mat: stMat, base: 2.0, speed: 2.6, ph: 1 });
  g.add(mesh(new THREE.SphereGeometry(0.22, 8, 8), stMat, 2.6, 2.6, 0.3, false, "status_light"));
  g.add(beamColumn("power_light_column", 0xffa22e, 52, 1.6));

  return { group: g, pulses, spinners, drones: [] };
}

/* =====================================================================
 * ALIEN PATROL SHIP — small fighter with named parts, nose +Z
 * ===================================================================== */
export function buildAlienPatrolShip(): Structure {
  const g = grp("AlienPatrolShip");
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = true;

  const body = mesh(new THREE.CapsuleGeometry(1.05, 3.6, 6, 14), MATS.alienHull, 0, 0, 0, S, "body");
  body.rotation.x = Math.PI / 2;
  g.add(body);
  g.add(mesh(new THREE.SphereGeometry(0.62, 12, 10), MATS.alienHull2, 0, 0.55, 0.9, S, "canopy"));
  const vis = mesh(new THREE.SphereGeometry(0.4, 10, 8, 0, TAU, 0, 1.1), MATS.alienRed, 0, 0.42, 1.32, false, "canopy_visor");
  vis.rotation.x = 1.2;
  g.add(vis);
  /* swept wings */
  const wingL = grp("wing_L", -1.9, 0, -0.6);
  const wl = mesh(new THREE.BoxGeometry(2.6, 0.12, 1.7), MATS.alienHull, -0.6, 0, -0.35, S, "wing_surface");
  wl.rotation.z = 0.16;
  wingL.add(wl);
  wingL.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.4, 6), MATS.alienHull2, -1.6, -0.1, -1.0, S, "wing_strut"));
  g.add(wingL);
  const wingR = grp("wing_R", 1.9, 0, -0.6);
  const wr = mesh(new THREE.BoxGeometry(2.6, 0.12, 1.7), MATS.alienHull, 0.6, 0, -0.35, S, "wing_surface");
  wr.rotation.z = -0.16;
  wingR.add(wr);
  wingR.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.4, 6), MATS.alienHull2, 1.6, -0.1, -1.0, S, "wing_strut"));
  g.add(wingR);
  /* guns under wings */
  for (const [x, nm] of [[-2.4, "gun_L"], [2.4, "gun_R"]] as [number, string][]) {
    const gun = mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.0, 6), MATS.alienHull2, x, -0.12, 0.7, S, nm);
    gun.rotation.x = Math.PI / 2;
    g.add(gun);
    g.add(mesh(new THREE.SphereGeometry(0.09, 6, 6), MATS.alienRed, x, -0.12, 1.75, false, `${nm}_tip`));
  }
  /* engines */
  for (const [x, nm] of [[-0.85, "L"], [0.85, "R"]] as [number, string][]) {
    const e = mesh(new THREE.CylinderGeometry(0.42, 0.5, 1.5, 10), MATS.alienHull2, x, 0, -2.5, S, `engine_${nm}`);
    e.rotation.x = Math.PI / 2;
    g.add(e);
    g.add(mesh(new THREE.SphereGeometry(0.3, 8, 8), pulseOf(MATS.alienGlow.clone(), 2.6, 2.2, x, pulses), x, 0, -3.3, false, `engine_glow_${nm}`));
  }
  /* tail fin */
  const fin = mesh(new THREE.BoxGeometry(0.12, 1.0, 1.1), MATS.alienHull, 0, 0.72, -1.9, S, "tail_fin");
  fin.rotation.z = 0.14;
  g.add(fin);
  /* glow strips */
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.06, 3.2), MATS.alienGlow, -0.78, 0.28, -0.2, false, "light_strip_L"));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.06, 3.2), MATS.alienGlow, 0.78, 0.28, -0.2, false, "light_strip_R"));
  g.add(mesh(new THREE.SphereGeometry(0.14, 6, 6), MATS.alienRed, 0, -0.5, 2.05, false, "hatch_light"));

  return { group: g, pulses, spinners, drones: [] };
}
