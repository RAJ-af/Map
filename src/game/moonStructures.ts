import * as THREE from "three";

/* ============ shared material kit ============ */
export const MATS = {
  hullLight: new THREE.MeshStandardMaterial({ color: 0xd7dde6, roughness: 0.5, metalness: 0.45 }),
  hullMid: new THREE.MeshStandardMaterial({ color: 0x8d949e, roughness: 0.6, metalness: 0.5 }),
  hullDark: new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.5, metalness: 0.7 }),
  padDark: new THREE.MeshStandardMaterial({ color: 0x43484f, roughness: 0.85, metalness: 0.3 }),
  tank: new THREE.MeshStandardMaterial({ color: 0xb8bfc7, roughness: 0.35, metalness: 0.65 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xa9d4ff, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.28 }),
  panel: new THREE.MeshStandardMaterial({ color: 0x14264e, roughness: 0.3, metalness: 0.75 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.95 }),
  zetaGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0x35e0ff, emissiveIntensity: 2.0, roughness: 0.4, metalness: 0.5 }),
  redGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff3b30, emissiveIntensity: 2.4, roughness: 0.4 }),
  warmGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xffc94a, emissiveIntensity: 2.0, roughness: 0.4 }),
  alienHull: new THREE.MeshStandardMaterial({ color: 0x0b0f15, roughness: 0.25, metalness: 0.9 }),
  alienHull2: new THREE.MeshStandardMaterial({ color: 0x131a24, roughness: 0.35, metalness: 0.8 }),
  alienGlow: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0x19e0ff, emissiveIntensity: 2.0, roughness: 0.35, metalness: 0.4 }),
  alienRed: new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff3524, emissiveIntensity: 2.6, roughness: 0.35 }),
};

export interface Pulse {
  mat: THREE.MeshStandardMaterial;
  base: number;
  speed: number;
  ph: number;
}
export interface Spinner {
  obj: THREE.Object3D;
  speed: number;
  axis: "x" | "y" | "z";
}
export interface Drone {
  g: THREE.Group;
  cx: number;
  cz: number;
  r: number;
  y: number;
  sp: number;
  ph: number;
}
export interface Structure {
  group: THREE.Group;
  pulses: Pulse[];
  spinners: Spinner[];
  drones: Drone[];
  mothership?: THREE.Group;
}

const TAU = Math.PI * 2;
function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadows = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (shadows) m.castShadow = true;
  return m;
}
function pulseOf(mat: THREE.MeshStandardMaterial, base: number, speed: number, ph: number, pulses: Pulse[]) {
  pulses.push({ mat, base, speed, ph });
  return mat;
}

/* ==================== ZETA OUTPOST ==================== */
export function buildZetaOutpost(_heightAt: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = new THREE.Group();
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  // --- landing pad + edge lights ---
  g.add(mesh(new THREE.CylinderGeometry(24, 26, 1.6, 28), MATS.padDark, 0, 0.8, 0));
  g.add(mesh(new THREE.TorusGeometry(22.5, 0.35, 8, 56), MATS.zetaGlow, 0, 1.7, 0)).children;
  const padRing = g.children[g.children.length - 1] as THREE.Mesh;
  padRing.rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.6, 6), MATS.hullMid, Math.cos(a) * 24.5, 2.4, Math.sin(a) * 24.5, S));
    g.add(mesh(new THREE.SphereGeometry(0.32, 8, 8), MATS.zetaGlow, Math.cos(a) * 24.5, 3.9, Math.sin(a) * 24.5));
  }
  // painted H on pad
  for (const [ox, w] of [[-3, 1.1], [3, 1.1], [0, 6.4]] as [number, number][]) {
    const bar = mesh(new THREE.BoxGeometry(w, 0.06, 1.4), MATS.hullDark, ox, 1.66, 0);
    if (ox === 0) bar.rotation.z = Math.PI / 2;
    g.add(bar);
  }

  // --- habitat capsule on legs ---
  const hab = new THREE.Group();
  const body = mesh(new THREE.CapsuleGeometry(4.8, 13, 8, 20), MATS.hullLight, 0, 6.2, 0, S);
  body.rotation.z = Math.PI / 2;
  hab.add(body);
  // window strips
  for (const z of [-5.0, -3.2, 3.2, 5.0]) {
    const w = mesh(new THREE.BoxGeometry(11, 0.8, 0.25), MATS.zetaGlow, 0, 6.6, z);
    hab.add(w);
  }
  // roof rack + antenna
  hab.add(mesh(new THREE.BoxGeometry(7, 0.3, 1.4), MATS.hullMid, 0, 11.2, 0, S));
  hab.add(mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.2, 6), MATS.hullMid, 3.2, 13, 0, S));
  hab.add(mesh(new THREE.SphereGeometry(0.3, 8, 8), MATS.redGlow, 3.2, 15.2, 0));
  // legs
  for (const [x, z] of [[-7.5, -3], [-7.5, 3], [7.5, -3], [7.5, 3], [0, -4.4], [0, 4.4]] as [number, number][]) {
    const leg = mesh(new THREE.CylinderGeometry(0.42, 0.55, 3.6, 8), MATS.hullDark, x, 1.8, z, S);
    leg.rotation.x = z !== 0 ? Math.sign(z) * 0.1 : 0;
    leg.rotation.z = x !== 0 ? -Math.sign(x) * 0.1 : 0;
    hab.add(leg);
    hab.add(mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.3, 10), MATS.hullDark, x, 0.2, z));
  }
  hab.position.set(-8, 0, -16);
  g.add(hab);

  // --- glass observation dome + base ring ---
  const dome = new THREE.Group();
  dome.add(mesh(new THREE.CylinderGeometry(5.4, 5.8, 1.1, 20), MATS.hullMid, 0, 0.55, 0, S));
  dome.add(mesh(new THREE.SphereGeometry(4.6, 24, 16, 0, TAU, 0, Math.PI / 2), MATS.glass, 0, 1.1, 0));
  const domeInner = mesh(new THREE.SphereGeometry(1.6, 12, 10), pulseOf(MATS.zetaGlow.clone(), 1.4, 1.1, 0.3, pulses), 0, 2.4, 0);
  dome.add(domeInner);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    dome.add(mesh(new THREE.BoxGeometry(0.3, 4.6, 0.3), MATS.hullMid, Math.cos(a) * 3.9, 3.2, Math.sin(a) * 3.9, S));
  }
  // connecting tube habitat -> dome
  const tube = mesh(new THREE.CylinderGeometry(1.3, 1.3, 12, 12), MATS.hullLight, -2.5, 2.3, -10.5, S);
  tube.rotation.x = Math.PI / 2;
  tube.rotation.y = Math.PI / 2;
  dome.add(tube);
  const tubeRing = mesh(new THREE.TorusGeometry(1.35, 0.14, 8, 20), MATS.zetaGlow, 3.4, 2.3, -10.5);
  tubeRing.rotation.y = Math.PI / 2;
  dome.add(tubeRing);
  dome.position.set(8, 0, -14);
  g.add(dome);

  // --- solar farm: 3 tilting panels ---
  for (let i = 0; i < 3; i++) {
    const px = 22 + i * 15;
    const pv = new THREE.Group();
    pv.add(mesh(new THREE.CylinderGeometry(0.3, 0.4, 3.2, 8), MATS.hullDark, 0, 1.6, 0, S));
    const panel = new THREE.Group();
    panel.add(mesh(new THREE.BoxGeometry(12, 0.22, 6.4), MATS.panel, 0, 0, 0, S));
    panel.add(mesh(new THREE.BoxGeometry(12.2, 0.08, 0.5), MATS.hullMid, 0, 0.12, 3.2));
    panel.add(mesh(new THREE.BoxGeometry(12.2, 0.08, 0.5), MATS.hullMid, 0, 0.12, -3.2));
    panel.position.y = 3.4;
    panel.rotation.z = -0.35;
    pv.add(panel);
    pv.position.set(px, 0, 14);
    g.add(pv);
  }

  // --- comm tower with rotating dish ---
  const tower = new THREE.Group();
  tower.add(mesh(new THREE.CylinderGeometry(0.55, 0.9, 4, 8), MATS.hullDark, 0, 2, 0, S));
  tower.add(mesh(new THREE.CylinderGeometry(0.26, 0.42, 17, 6), MATS.hullMid, 0, 12, 0, S));
  for (const hy of [7, 11, 15]) {
    tower.add(mesh(new THREE.TorusGeometry(0.55 - hy * 0.012, 0.07, 6, 16), MATS.hullDark, 0, hy, 0)).children;
    (tower.children[tower.children.length - 1] as THREE.Mesh).rotation.x = Math.PI / 2;
  }
  const dishGroup = new THREE.Group();
  const dish = mesh(new THREE.SphereGeometry(1.9, 14, 10, 0, TAU, 0, 1.15), MATS.hullLight, 0, 0, 0, S);
  dish.rotation.x = Math.PI - 0.9;
  dishGroup.add(dish);
  dishGroup.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 6), MATS.hullMid, 0, 0, 1.1));
  dishGroup.position.y = 19;
  tower.add(dishGroup);
  spinners.push({ obj: dishGroup, speed: 0.55, axis: "y" });
  tower.add(mesh(new THREE.SphereGeometry(0.42, 8, 8), MATS.redGlow, 0, 20.6, 0));
  tower.position.set(-24, 0, 12);
  g.add(tower);

  // --- fuel depot ---
  const fuel = new THREE.Group();
  for (const [x, z] of [[-2.2, 0], [2.2, 0]] as [number, number][]) {
    const t = mesh(new THREE.CapsuleGeometry(1.5, 4.5, 6, 14), MATS.tank, x, 2.1, z, S);
    t.rotation.z = Math.PI / 2;
    fuel.add(t);
    fuel.add(mesh(new THREE.TorusGeometry(1.52, 0.09, 6, 20), MATS.hullDark, x - 1.6, 2.1, z)).children;
    (fuel.children[fuel.children.length - 1] as THREE.Mesh).rotation.y = Math.PI / 2;
    fuel.add(mesh(new THREE.TorusGeometry(1.52, 0.09, 6, 20), MATS.hullDark, x + 1.6, 2.1, z)).children;
    (fuel.children[fuel.children.length - 1] as THREE.Mesh).rotation.y = Math.PI / 2;
    for (const lx of [x - 1.6, x + 1.6]) fuel.add(mesh(new THREE.BoxGeometry(0.35, 1.4, 1.6), MATS.hullDark, lx, 0.7, z, S));
  }
  // hazard stripe
  fuel.add(mesh(new THREE.BoxGeometry(6.4, 0.1, 0.4), MATS.warmGlow, 0, 0.06, 2.2));
  fuel.position.set(26, 0, -16);
  g.add(fuel);

  // --- supply crates ---
  for (let i = 0; i < 9; i++) {
    const s = 1.1 + (i % 3) * 0.28;
    const cr = mesh(new THREE.BoxGeometry(s, s, s), MATS.hullDark, -20 + (i % 3) * 2.1, s / 2 + Math.floor(i / 3) * s, 6 + Math.floor(i / 3) * 2.2, S);
    cr.rotation.y = (i * 0.7) % TAU;
    g.add(cr);
  }
  g.add(mesh(new THREE.BoxGeometry(2.4, 0.12, 0.3), MATS.zetaGlow, -19, 0.07, 9.4));

  // --- floodlight masts ---
  for (const [x, z] of [[-14, 10], [16, -2]] as [number, number][]) {
    const fm = new THREE.Group();
    fm.add(mesh(new THREE.CylinderGeometry(0.18, 0.3, 7.5, 6), MATS.hullDark, 0, 3.75, 0, S));
    const head = mesh(new THREE.BoxGeometry(1.5, 0.5, 0.6), MATS.hullMid, 0, 7.6, 0, S);
    fm.add(head);
    fm.add(mesh(new THREE.BoxGeometry(1.3, 0.28, 0.15), MATS.zetaGlow, 0, 7.35, -0.25));
    fm.position.set(x, 0, z);
    g.add(fm);
  }

  // --- story bike (detailed) ---
  const bike = new THREE.Group();
  const bFrame = mesh(new THREE.BoxGeometry(2.2, 0.5, 0.9), MATS.hullDark, 0, 0.95, 0, S);
  bFrame.rotation.z = -0.06;
  bike.add(bFrame);
  bike.add(mesh(new THREE.BoxGeometry(1.0, 0.34, 0.72), MATS.hullMid, 0.45, 1.25, 0, S)); // seat block
  const bar = mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 14, Math.PI), MATS.hullMid, -1.0, 1.42, 0, S);
  bar.rotation.y = Math.PI / 2;
  bike.add(bar);
  bike.add(mesh(new THREE.SphereGeometry(0.2, 8, 8), MATS.zetaGlow, -1.18, 1.3, 0)); // headlight
  const strip = mesh(new THREE.BoxGeometry(1.7, 0.09, 0.16), MATS.zetaGlow, 0.1, 1.22, 0);
  bike.add(strip);
  const wGeo = new THREE.TorusGeometry(0.58, 0.17, 10, 22);
  for (const wx of [-0.92, 0.92]) {
    const w = mesh(wGeo, MATS.tire, wx, 0.58, 0, S);
    w.rotation.y = Math.PI / 2;
    bike.add(w);
    const rim = mesh(new THREE.TorusGeometry(0.34, 0.05, 6, 18), MATS.zetaGlow, wx, 0.58, 0);
    rim.rotation.y = Math.PI / 2;
    bike.add(rim);
  }
  bike.position.set(12, 0, -22);
  bike.rotation.y = 0.65;
  g.add(bike);

  // --- rover ---
  const rover = new THREE.Group();
  rover.add(mesh(new THREE.BoxGeometry(3.4, 0.9, 2.0), MATS.hullLight, 0, 1.0, 0, S));
  rover.add(mesh(new THREE.BoxGeometry(1.6, 0.8, 1.7), MATS.hullMid, -0.4, 1.8, 0, S));
  rover.add(mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), MATS.zetaGlow, -0.4, 2.6, 0)); // sensor head
  const wGeo6 = new THREE.CylinderGeometry(0.5, 0.5, 0.42, 12);
  for (const [wx, wz] of [[-1.25, -1.05], [0, -1.05], [1.25, -1.05], [-1.25, 1.05], [0, 1.05], [1.25, 1.05]] as [number, number][]) {
    const w = mesh(wGeo6, MATS.tire, wx, 0.5, wz, S);
    w.rotation.x = Math.PI / 2;
    rover.add(w);
  }
  rover.position.set(-4, 0, 22);
  rover.rotation.y = -0.5;
  g.add(rover);

  return { group: g, pulses, spinners, drones: [] };
}

/* ==================== ALIEN BASE ==================== */
export function buildAlienBase(_heightAt: (x: number, z: number) => number, shadows: boolean, dronesN: number, spiresN: number): Structure {
  const g = new THREE.Group();
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const drones: Drone[] = [];
  const S = shadows;

  // corrupted ground disc + radial channels
  const ring = mesh(new THREE.CircleGeometry(74, 44), new THREE.MeshBasicMaterial({ color: 0x11181c, transparent: true, opacity: 0.6, depthWrite: false }), 0, 0.22, 0);
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ch = mesh(
      new THREE.BoxGeometry(1.0, 0.12, 62),
      pulseOf(MATS.alienGlow.clone(), 0.8, 1.4 + (i % 3) * 0.4, i, pulses),
      Math.cos(a) * 34,
      0.4,
      Math.sin(a) * 34
    );
    ch.rotation.y = -a + Math.PI / 2;
    g.add(ch);
  }

  // --- central spire: 5 stacked segments with glowing gaps ---
  const segs: [number, number, number][] = [
    [8.5, 12, 6], [6.6, 13, 19], [5.0, 13, 33], [3.6, 12, 47], [2.2, 10, 60],
  ];
  for (const [r, h, y] of segs) {
    g.add(mesh(new THREE.ConeGeometry(r, h, 6), MATS.alienHull, 0, y + h / 2 - 6, 0, S));
    const rm = pulseOf(MATS.alienGlow.clone(), 1.9, 1.3, y, pulses);
    const tr = mesh(new THREE.TorusGeometry(r * 0.92, 0.4, 8, 40), rm, 0, y - 1.5, 0);
    tr.rotation.x = Math.PI / 2;
    g.add(tr);
  }
  // top orb + needle
  const orb = mesh(new THREE.SphereGeometry(2.6, 14, 12), pulseOf(MATS.alienGlow.clone(), 2.6, 0.8, 0, pulses), 0, 72, 0);
  g.add(orb);
  g.add(mesh(new THREE.ConeGeometry(0.5, 7, 6), MATS.alienHull2, 0, 76.5, 0, S));
  const pl = new THREE.PointLight(0x19c8e8, 2.4, 190, 1.7);
  pl.position.set(0, 40, 0);
  g.add(pl);

  // --- 3 large orbiting rings (spinners) ---
  for (const [r, ty, tz, sp] of [
    [16, 30, 0.5, 0.32], [12.5, 44, -0.35, -0.24], [9.5, 56, 1.15, 0.42],
  ] as [number, number, number, number][]) {
    const rg = new THREE.Group();
    const rm = pulseOf(MATS.alienGlow.clone(), 2.0, 1.1, ty, pulses);
    rg.add(mesh(new THREE.TorusGeometry(r, 0.42, 8, 48), rm, 0, ty, 0));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU;
      rg.add(mesh(new THREE.OctahedronGeometry(0.9, 0), MATS.alienGlow, Math.cos(a) * r, ty, Math.sin(a) * r));
    }
    rg.rotation.z = tz;
    g.add(rg);
    spinners.push({ obj: rg, speed: sp, axis: "y" });
  }

  // --- monolith circle (9) with glyph strips ---
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const mx = Math.cos(a) * 36, mz = Math.sin(a) * 36;
    const mono = new THREE.Group();
    mono.add(mesh(new THREE.BoxGeometry(2.6, 16, 1.1), MATS.alienHull, 0, 8, 0, S));
    const gm = pulseOf(MATS.alienGlow.clone(), 1.5, 0.9 + (i % 3) * 0.5, i * 1.3, pulses);
    mono.add(mesh(new THREE.BoxGeometry(0.28, 12, 0.1), gm, 0, 8, 0.58));
    mono.position.set(mx, 0, mz);
    mono.rotation.y = -a + Math.PI / 2;
    mono.rotation.z = Math.sin(i * 2.7) * 0.06;
    g.add(mono);
  }

  // --- egg pods ---
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.35;
    const px = Math.cos(a) * 56, pz = Math.sin(a) * 56;
    const pod = new THREE.Group();
    const egg = mesh(new THREE.SphereGeometry(3.2, 14, 12), MATS.alienHull2, 0, 3.4, 0, S);
    egg.scale.y = 1.55;
    pod.add(egg);
    const rm = pulseOf(MATS.alienGlow.clone(), 1.6, 1.0, i, pulses);
    const seam = mesh(new THREE.TorusGeometry(2.1, 0.14, 6, 26), rm, 0, 3.4, 0);
    seam.rotation.x = Math.PI / 2;
    pod.add(seam);
    pod.position.set(px, 0, pz);
    g.add(pod);
  }

  // --- perimeter mini-spires ---
  for (let i = 0; i < spiresN; i++) {
    const a = (i / spiresN) * TAU + 1.2;
    const mx = Math.cos(a) * 66, mz = Math.sin(a) * 66;
    const h = 18 + (i % 3) * 9;
    g.add(mesh(new THREE.ConeGeometry(2.0, h, 5), MATS.alienHull, mx, h / 2, mz, S));
    g.add(mesh(new THREE.SphereGeometry(0.55, 8, 8), MATS.alienGlow, mx, h + 0.6, mz));
  }

  // --- mothership ---
  const mothership = new THREE.Group();
  const prof: [number, number][] = [[0, 12], [20, 14], [46, 7], [70, 3], [88, 6], [82, 13], [58, 18], [30, 20], [0, 15]];
  const pts = prof.map(([rr, yy]) => new THREE.Vector2(rr, yy));
  mothership.add(mesh(new THREE.LatheGeometry(pts, 44), MATS.alienHull, 0, 0, 0, S));
  const om = pulseOf(MATS.alienGlow.clone(), 2.4, 0.7, 0, pulses);
  const orbRing = mesh(new THREE.TorusGeometry(66, 1.5, 8, 64), om, 0, 9, 0);
  orbRing.rotation.x = Math.PI / 2;
  mothership.add(orbRing);
  const under = mesh(new THREE.SphereGeometry(10, 14, 10, 0, TAU, 0, 1.35), MATS.alienGlow, 0, -2, 0);
  under.rotation.x = Math.PI;
  mothership.add(under);
  // top spike crown
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    mothership.add(mesh(new THREE.ConeGeometry(0.8, 6, 5), MATS.alienHull2, Math.cos(a) * 14, 22, Math.sin(a) * 14, S));
  }
  // tractor beam (additive cone to ground)
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x19c8e8, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = mesh(new THREE.CylinderGeometry(10, 26, 120, 24, 1, true), beamMat, 0, -60, 0);
  mothership.add(beam);
  mothership.userData.beamMat = beamMat;
  mothership.position.y = 128;
  g.add(mothership);

  // --- patrol drones ---
  for (let i = 0; i < dronesN; i++) {
    const dg = new THREE.Group();
    dg.add(mesh(new THREE.SphereGeometry(1.3, 12, 10), MATS.alienHull2, 0, 0, 0, S));
    dg.add(mesh(new THREE.SphereGeometry(0.44, 8, 8), MATS.alienRed, 0, 0, -1.15));
    const halo = mesh(new THREE.TorusGeometry(1.9, 0.09, 6, 22), MATS.alienGlow, 0, 0, 0);
    halo.rotation.x = Math.PI / 2;
    dg.add(halo);
    dg.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5), MATS.alienHull2, 0, 1.4, 0));
    g.add(dg);
    drones.push({ g: dg, cx: 0, cz: 0, r: 30 + (i % 5) * 16, y: 14 + (i % 4) * 12, sp: (0.14 + (i % 3) * 0.09) * (i % 2 ? 1 : -1), ph: (i / dronesN) * TAU });
  }

  return { group: g, pulses, spinners, drones, mothership };
}

/* ==================== CRASH SITE ==================== */
export function buildCrashSite(_heightAt: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = new THREE.Group();
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  // scorch
  const scorch = mesh(new THREE.CircleGeometry(36, 30), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.85, depthWrite: false }), 0, 0.3, 0);
  scorch.rotation.x = -Math.PI / 2;
  g.add(scorch);

  // broken hull: two halves of a capsule, torn apart
  const hullA = mesh(new THREE.CylinderGeometry(4.2, 4.9, 14, 12, 1, true), MATS.hullMid, -7, 2.6, 3, S);
  hullA.rotation.set(0.9, 0.5, 1.35);
  g.add(hullA);
  const hullB = mesh(new THREE.CylinderGeometry(3.6, 4.2, 9, 12, 1, true), MATS.hullLight, 9, 1.8, -6, S);
  hullB.rotation.set(-0.4, -0.9, 0.6);
  g.add(hullB);
  // torn panel edges (jagged strips)
  for (let i = 0; i < 7; i++) {
    const p = mesh(new THREE.BoxGeometry(2.6 + (i % 3), 0.14, 0.9), MATS.hullDark, -3 + i * 1.9, 0.7 + (i % 3) * 0.4, -2 + (i % 4) * 2.4, S);
    p.rotation.set((i % 3) * 0.4, i * 0.9, (i % 2) * 0.7);
    g.add(p);
  }
  // big wing panel half-buried
  const wing = mesh(new THREE.BoxGeometry(11, 0.28, 4.4), MATS.hullLight, 4, 1.2, 12, S);
  wing.rotation.set(-0.28, 0.7, 0.12);
  g.add(wing);
  // skid marks
  for (let i = 0; i < 5; i++) {
    const sk = mesh(new THREE.BoxGeometry(1.1, 0.06, 9 + i * 3), new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, opacity: 0.7, depthWrite: false }), -14 + i * 6, 0.32, 18 + i * 2);
    sk.rotation.y = 0.35;
    g.add(sk);
  }
  // scattered debris + one flickering wreck light
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + (i % 3) * 0.4;
    const rr = 8 + (i % 5) * 5.5;
    const d = mesh(new THREE.BoxGeometry(0.8 + (i % 3), 0.4 + (i % 2) * 0.5, 0.7 + (i % 4) * 0.6), MATS.hullDark, Math.cos(a) * rr, 0.5, Math.sin(a) * rr, S);
    d.rotation.set((i % 3) * 0.5, i, (i % 2) * 0.8);
    g.add(d);
  }
  const flickMat = new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: 0xff8844, emissiveIntensity: 2.6, roughness: 0.4 });
  pulses.push({ mat: flickMat, base: 2.6, speed: 6.5, ph: 1 });
  g.add(mesh(new THREE.SphereGeometry(0.4, 8, 8), flickMat, 6.2, 1.0, -4.5));
  const pl = new THREE.PointLight(0xff8844, 1.4, 46, 2);
  pl.position.set(6.2, 3, -4.5);
  g.add(pl);

  return { group: g, pulses, spinners, drones: [] };
}

/* ==================== SIGNAL SITE ==================== */
export function buildSignalSite(_heightAt: (x: number, z: number) => number, shadows: boolean): Structure {
  const g = new THREE.Group();
  const pulses: Pulse[] = [];
  const spinners: Spinner[] = [];
  const S = shadows;

  // stepped pyramid base
  for (const [s, h, y] of [[12, 1.6, 0.8], [8.6, 1.6, 2.4], [5.4, 1.6, 4.0]] as [number, number, number][]) {
    g.add(mesh(new THREE.BoxGeometry(s, h, s), MATS.hullDark, 0, y, 0, S));
  }
  // mast
  g.add(mesh(new THREE.ConeGeometry(1.7, 54, 6), MATS.alienHull, 0, 31, 0, S));
  // pulsing rings up the mast
  for (const hy of [16, 28, 40, 50]) {
    const rm = pulseOf(MATS.warmGlow.clone(), 2.0, 2.1, hy, pulses);
    const tr = mesh(new THREE.TorusGeometry(3.4 - hy * 0.035, 0.24, 8, 30), rm, 0, hy, 0);
    tr.rotation.x = Math.PI / 2;
    g.add(tr);
  }
  // emitter orb + rotating halo ring
  g.add(mesh(new THREE.SphereGeometry(1.7, 12, 10), pulseOf(MATS.warmGlow.clone(), 3.0, 1.2, 0, pulses), 0, 55.4, 0));
  const halo = new THREE.Group();
  halo.add(mesh(new THREE.TorusGeometry(4.4, 0.14, 6, 30), MATS.warmGlow, 0, 55.4, 0));
  halo.rotation.x = 0.5;
  g.add(halo);
  spinners.push({ obj: halo, speed: 0.8, axis: "y" });
  // vertical glow strip
  g.add(mesh(new THREE.BoxGeometry(0.22, 50, 0.22), MATS.warmGlow, 0, 30, 0)).children;
  (g.children[g.children.length - 1] as THREE.Mesh).position.set(0, 30, 0);

  return { group: g, pulses, spinners, drones: [] };
}
