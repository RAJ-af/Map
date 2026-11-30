import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import moonUrl from "@/assets/moon.jpg";
import earthUrl from "@/assets/earth_day.jpg";
import milkywayUrl from "@/assets/tex_milkyway.jpg";

export type SurfaceQuality = "low" | "med" | "high";

interface Props {
  quality: SurfaceQuality;
  onExit: () => void;
  onReady: () => void;
}

/* ============================ terrain math ============================ */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm2(x: number, y: number, oct: number) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, y * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return s;
}

const WORLD = 4200; // metres across

interface Crater { x: number; z: number; r: number; d: number }
const rng = mulberry32(90210);
const CRATERS: Crater[] = [];
{
  // a few large landmark craters, then a field of smaller ones
  const big: [number, number, number, number][] = [
    [-640, -520, 300, 46], [420, -780, 220, 34], [-150, 850, 260, 40],
    [980, 420, 180, 30], [-980, 220, 240, 36], [560, 980, 200, 32],
  ];
  for (const [x, z, r, d] of big) CRATERS.push({ x, z, r, d });
  for (let i = 0; i < 52; i++) {
    const x = (rng() - 0.5) * WORLD * 0.92;
    const z = (rng() - 0.5) * WORLD * 0.92;
    const r = 22 + rng() * rng() * 130;
    CRATERS.push({ x, z, r, d: r * (0.12 + rng() * 0.1) });
  }
}

interface FlatZone { x: number; z: number; r: number; h: number }
const SITES = {
  zeta: { x: 0, z: -40, name: "ZETA OUTPOST", color: "#35e0ff" },
  alien: { x: 620, z: 480, name: "ALIEN BASE ALPHA", color: "#ff4a4a" },
  crash: { x: 880, z: -260, name: "CRASH ZONE", color: "#ff8844" },
  signal: { x: -520, z: 640, name: "SIGNAL ORIGIN", color: "#ffc94a" },
};
const FLATS: FlatZone[] = [
  { x: SITES.zeta.x, z: SITES.zeta.z, r: 110, h: 0 },
  { x: SITES.alien.x, z: SITES.alien.z, r: 130, h: 0 },
  { x: SITES.crash.x, z: SITES.crash.z, r: 60, h: 0 },
  { x: SITES.signal.x, z: SITES.signal.z, r: 70, h: 0 },
];
// precompute flatten target heights from raw terrain
function rawHeight(x: number, z: number) {
  let h = (fbm2(x * 0.0016 + 3.7, z * 0.0016 + 9.2, 4) - 0.5) * 90;
  h += (fbm2(x * 0.008 + 1.3, z * 0.008 + 5.1, 3) - 0.5) * 14;
  h += (fbm2(x * 0.045, z * 0.045, 2) - 0.5) * 2.2;
  for (const c of CRATERS) {
    const dx = x - c.x, dz = z - c.z;
    const dist = Math.hypot(dx, dz);
    const d = dist / c.r;
    if (d < 1.45) {
      const wob = 0.75 + 0.5 * vnoise(x * 0.02 + c.x, z * 0.02 + c.z);
      if (d < 1) {
        const bowl = 1 - d * d; // 1 at centre -> 0 at rim
        h -= c.d * bowl * wob;
      }
      // raised rim ring
      const rim = Math.exp(-Math.pow((d - 1) * 5.5, 2));
      h += c.d * 0.42 * rim * wob;
      // ejecta brightening handled in colours, gentle outer slope here
      if (d >= 1 && d < 1.45) h += c.d * 0.12 * (1 - (d - 1) / 0.45);
    }
  }
  return h;
}
for (const f of FLATS) f.h = rawHeight(f.x, f.z);
function heightAt(x: number, z: number) {
  let h = rawHeight(x, z);
  for (const f of FLATS) {
    const dist = Math.hypot(x - f.x, z - f.z);
    if (dist < f.r) {
      const w = smooth01(Math.min(1, (f.r - dist) / (f.r * 0.55)));
      h = h * (1 - w) + f.h * w;
    }
  }
  return h;
}
function smooth01(t: number) {
  return t * t * (3 - 2 * t);
}
function mariaMask(x: number, z: number) {
  return Math.min(1, Math.max(0, (fbm2(x * 0.0009 + 7.7, z * 0.0009 + 2.2, 3) - 0.42) / 0.3));
}

/* ============================ component ============================ */

const Q = {
  low: { seg: 160, rocks: 130, shadows: false, shadowRes: 512, stars: 1200, bloom: false, drones: 6, spires: 3 },
  med: { seg: 224, rocks: 240, shadows: true, shadowRes: 1024, stars: 2200, bloom: true, drones: 8, spires: 4 },
  high: { seg: 288, rocks: 360, shadows: true, shadowRes: 2048, stars: 3200, bloom: true, drones: 10, spires: 5 },
} as const;

export default function MoonSurface({ quality, onExit, onReady }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const compassRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ quality, onExit, onReady });
  propsRef.current = { quality, onExit, onReady };
  const [location, setLocation] = useState<string>("MOON — SOUTH SECTOR");
  const [distInfo, setDistInfo] = useState<{ name: string; color: string; m: number }[]>([]);
  const locRef = useRef(location);
  locRef.current = location;
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickKnob = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = mountRef.current!;
    const q = Q[propsRef.current.quality];
    const TAU = Math.PI * 2;

    /* ---------- renderer / scene ---------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    let pr = Math.min(window.devicePixelRatio || 1, propsRef.current.quality === "high" ? 2 : propsRef.current.quality === "med" ? 1.5 : 1);
    renderer.setPixelRatio(pr);
    renderer.setClearColor(0x000000);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = q.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    mount.insertBefore(renderer.domElement, mount.firstChild);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000000, 0.00023);
    const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 30000);

    let W = 1, H = 1;
    const resize = () => {
      W = mount.clientWidth || 1;
      H = mount.clientHeight || 1;
      renderer.setSize(W, H);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      composer?.setSize(W, H);
    };

    const loader = new THREE.TextureLoader();
    const moonTex = loader.load(moonUrl);
    moonTex.wrapS = moonTex.wrapT = THREE.RepeatWrapping;
    moonTex.repeat.set(14, 14);
    moonTex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    const earthTex = loader.load(earthUrl);
    earthTex.colorSpace = THREE.SRGBColorSpace;
    const mwTex = loader.load(milkywayUrl);
    mwTex.colorSpace = THREE.SRGBColorSpace;

    /* ---------- lights ---------- */
    const sunDir = new THREE.Vector3(-0.55, 0.72, -0.42).normalize();
    const sunLight = new THREE.DirectionalLight(0xfff3e2, 3.2);
    sunLight.castShadow = q.shadows;
    if (q.shadows) {
      sunLight.shadow.mapSize.set(q.shadowRes, q.shadowRes);
      const cam = sunLight.shadow.camera as THREE.OrthographicCamera;
      cam.left = -110; cam.right = 110; cam.top = 110; cam.bottom = -110;
      cam.near = 20; cam.far = 900;
      sunLight.shadow.bias = -0.0006;
    }
    scene.add(sunLight, sunLight.target);
    scene.add(new THREE.AmbientLight(0x2a3345, 0.14)); // faint earthshine

    /* ---------- sky ---------- */
    const sky = new THREE.Group();
    scene.add(sky);
    {
      const mw = new THREE.Mesh(
        new THREE.SphereGeometry(11000, 32, 20),
        new THREE.MeshBasicMaterial({ map: mwTex, side: THREE.BackSide, depthWrite: false, depthTest: false, color: 0x3d4454 })
      );
      mw.rotation.set(1.05, 0.4, 0);
      mw.renderOrder = -3;
      mw.frustumCulled = false;
      sky.add(mw);

      const n = q.stars;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(9000);
        pos.set([v.x, v.y, v.z], i * 3);
        const b = 0.35 + Math.pow(Math.random(), 2.2) * 0.85;
        const k = Math.random();
        col.set([b * (0.82 + 0.18 * k), b * (0.86 + 0.12 * k), b * (1 - 0.2 * k)], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: pr > 1.2 ? 2 : 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false }));
      stars.renderOrder = -2;
      stars.frustumCulled = false;
      sky.add(stars);

      // Earth in the black moon sky
      const earthSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: earthTex, depthWrite: false, fog: false }));
      earthSprite.position.set(2600, 3300, -5200);
      earthSprite.scale.setScalar(1150);
      sky.add(earthSprite);
      const earthGlowTex = glowCanvas("rgba(120,180,255,0.55)");
      const eg = new THREE.Sprite(new THREE.SpriteMaterial({ map: earthGlowTex, color: 0x6ab0ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      eg.position.copy(earthSprite.position);
      eg.scale.setScalar(2600);
      sky.add(eg);

      // sun sprite
      const sunGlowTex = glowCanvas("rgba(255,236,200,0.9)");
      const sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunGlowTex, color: 0xfff3dc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      sunSpr.position.copy(sunDir).multiplyScalar(9500);
      sunSpr.scale.setScalar(2100);
      sky.add(sunSpr);
    }

    /* ---------- terrain ---------- */
    const terrainGeo = new THREE.PlaneGeometry(WORLD, WORLD, q.seg, q.seg);
    terrainGeo.rotateX(-Math.PI / 2);
    {
      const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const h = heightAt(x, z);
        pos.setY(i, h);
        // colour: regolith base + maria darkening + crater ejecta brightening + slope AO
        let shade = 0.78 + 0.24 * vnoise(x * 0.02, z * 0.02);
        shade *= 1 - 0.42 * mariaMask(x, z);
        for (const cr of CRATERS) {
          const d = Math.hypot(x - cr.x, z - cr.z) / cr.r;
          if (d > 0.8 && d < 1.5) shade += 0.22 * Math.exp(-Math.pow((d - 1.05) * 4.5, 2)); // bright ejecta rays
        }
        // gentle large-scale variation
        shade *= 0.9 + 0.2 * fbm2(x * 0.004 + 11.1, z * 0.004 + 4.4, 2);
        c.setScalar(Math.min(1.05, shade));
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      terrainGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      terrainGeo.computeVertexNormals();
    }
    const terrain = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshStandardMaterial({ map: moonTex, vertexColors: true, roughness: 1, metalness: 0 })
    );
    terrain.receiveShadow = q.shadows;
    scene.add(terrain);

    /* ---------- boulders ---------- */
    {
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 1, metalness: 0 });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, q.rocks);
      rocks.castShadow = q.shadows;
      rocks.receiveShadow = q.shadows;
      const m = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3();
      for (let i = 0; i < q.rocks; i++) {
        let x = 0, z = 0;
        let ok = false;
        for (let t = 0; t < 12 && !ok; t++) {
          x = (rng() - 0.5) * WORLD * 0.9;
          z = (rng() - 0.5) * WORLD * 0.9;
          ok = FLATS.every((f) => Math.hypot(x - f.x, z - f.z) > f.r * 0.8);
        }
        const s = 0.5 + rng() * rng() * 3.4;
        e.set(rng() * TAU, rng() * TAU, rng() * TAU);
        qt.setFromEuler(e);
        sv.setScalar(s);
        const y = heightAt(x, z) + s * 0.3;
        m.compose(new THREE.Vector3(x, y, z), qt, sv);
        rocks.setMatrixAt(i, m);
      }
      scene.add(rocks);
    }

    /* ---------- helper builders ---------- */
    function glowCanvas(inner: string) {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const g = c.getContext("2d")!;
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, inner);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    const glowTex = glowCanvas("rgba(255,255,255,0.85)");
    const beacon = (x: number, z: number, color: number, h = 240) => {
      const y = heightAt(x, z);
      const pil = new THREE.Mesh(
        new THREE.CylinderGeometry(1.3, 2.2, h, 8, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
      );
      pil.position.set(x, y + h / 2, z);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      spr.position.set(x, y + h, z);
      spr.scale.setScalar(26);
      scene.add(pil, spr);
    };
    const emissiveMat = (color: number, intensity = 2) =>
      new THREE.MeshStandardMaterial({ color: 0x05070a, emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0.5 });

    /* ---------- ZETA outpost ---------- */
    {
      const g = new THREE.Group();
      const y0 = heightAt(SITES.zeta.x, SITES.zeta.z);
      g.position.set(SITES.zeta.x, y0, SITES.zeta.z);
      // landing pad
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(24, 26, 1.4, 24),
        new THREE.MeshStandardMaterial({ color: 0x3d434c, roughness: 0.9, metalness: 0.25 })
      );
      pad.position.y = 0.7;
      pad.receiveShadow = q.shadows;
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(23, 0.4, 6, 48), emissiveMat(0x35e0ff, 1.6));
      padRing.rotation.x = Math.PI / 2;
      padRing.position.y = 1.5;
      g.add(pad, padRing);
      // habitat capsule
      const hab = new THREE.Mesh(
        new THREE.CapsuleGeometry(4.6, 12, 6, 14),
        new THREE.MeshStandardMaterial({ color: 0xcdd5de, roughness: 0.55, metalness: 0.45 })
      );
      hab.rotation.z = Math.PI / 2;
      hab.position.set(-6, 5.4, -10);
      hab.castShadow = q.shadows;
      g.add(hab);
      for (let i = 0; i < 4; i++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 3.2, 8), new THREE.MeshStandardMaterial({ color: 0x6a707a, roughness: 0.7, metalness: 0.5 }));
        leg.position.set(-12 + i * 4, 1.9, -10);
        g.add(leg);
      }
      // window strip
      const win = new THREE.Mesh(new THREE.BoxGeometry(10, 0.9, 0.3), emissiveMat(0x9fdcff, 2.2));
      win.position.set(-6, 5.6, -5.15);
      g.add(win);
      // solar arrays
      for (let i = 0; i < 2; i++) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3, 6), new THREE.MeshStandardMaterial({ color: 0x767c86, metalness: 0.6, roughness: 0.5 }));
        pole.position.set(14 + i * 17, 1.5, 6);
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(13, 0.25, 7),
          new THREE.MeshStandardMaterial({ color: 0x16264f, metalness: 0.75, roughness: 0.3 })
        );
        panel.position.set(14 + i * 17, 3.4, 6);
        panel.rotation.z = -0.32;
        panel.castShadow = q.shadows;
        g.add(pole, panel);
      }
      // comm tower + blinking beacon
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 19, 6), new THREE.MeshStandardMaterial({ color: 0x9aa1ab, metalness: 0.7, roughness: 0.4 }));
      tower.position.set(-22, 9.5, 8);
      tower.castShadow = q.shadows;
      const blinkMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true });
      const blink = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), blinkMat);
      blink.position.set(-22, 19.4, 8);
      g.add(tower, blink);
      // the emergency bike (story!)
      const bike = new THREE.Group();
      const bBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 0.95), new THREE.MeshStandardMaterial({ color: 0x2b323c, metalness: 0.7, roughness: 0.35 }));
      bBody.position.y = 0.85;
      const bStrip = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.1, 0.2), emissiveMat(0x35e0ff, 2.4));
      bStrip.position.set(0, 1.12, 0);
      const wGeo = new THREE.TorusGeometry(0.55, 0.16, 8, 18);
      const wMat = new THREE.MeshStandardMaterial({ color: 0x191d23, roughness: 0.9 });
      const w1 = new THREE.Mesh(wGeo, wMat); w1.position.set(-0.85, 0.55, 0);
      const w2 = new THREE.Mesh(wGeo, wMat); w2.position.set(0.85, 0.55, 0);
      for (const w of [w1, w2]) w.rotation.y = Math.PI / 2;
      bike.add(bBody, bStrip, w1, w2);
      bike.position.set(10, 0, -18);
      bike.rotation.y = 0.7;
      bike.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = q.shadows; });
      g.add(bike);
      // crates
      for (let i = 0; i < 5; i++) {
        const cr = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 1.6, 1.6),
          new THREE.MeshStandardMaterial({ color: i % 2 ? 0x5a626e : 0x3f6e58, roughness: 0.8, metalness: 0.3 })
        );
        cr.position.set(-16 + rng() * 6, 0.8, -2 + rng() * 10);
        cr.rotation.y = rng() * TAU;
        cr.castShadow = q.shadows;
        g.add(cr);
      }
      scene.add(g);
      beacon(SITES.zeta.x, SITES.zeta.z, 0x35e0ff, 260);
    }

    /* ---------- Alien base ---------- */
    interface Pulse { mat: THREE.MeshStandardMaterial; base: number; speed: number; ph: number }
    const pulses: Pulse[] = [];
    let mothership: THREE.Group;
    const drones: { g: THREE.Group; cx: number; cz: number; r: number; y: number; sp: number; ph: number }[] = [];
    {
      const ax = SITES.alien.x, az = SITES.alien.z;
      const y0 = heightAt(ax, az);
      const g = new THREE.Group();
      g.position.set(ax, y0, az);
      // corrupted ground ring
      const ring = new THREE.Mesh(
        new THREE.CircleGeometry(72, 40),
        new THREE.MeshBasicMaterial({ color: 0x131a1c, transparent: true, opacity: 0.55, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.25;
      g.add(ring);
      const hull = new THREE.MeshStandardMaterial({ color: 0x0c1016, metalness: 0.85, roughness: 0.32 });
      // central spire
      const spire = new THREE.Mesh(new THREE.ConeGeometry(7, 64, 6), hull);
      spire.position.y = 32;
      spire.castShadow = q.shadows;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 10), emissiveMat(0x19e0ff, 3));
      tip.position.y = 64.6;
      g.add(spire, tip);
      for (const [hy, rr] of [[18, 9.5], [32, 7.5], [46, 5.5]] as [number, number][]) {
        const rm = emissiveMat(0x19e0ff, 1.8);
        pulses.push({ mat: rm, base: 1.8, speed: 1.6, ph: hy });
        const tr = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.5, 8, 40), rm);
        tr.rotation.x = Math.PI / 2;
        tr.position.y = hy;
        g.add(tr);
      }
      // minor spires
      for (let i = 0; i < q.spires; i++) {
        const a = (i / q.spires) * TAU + 0.5;
        const mx = Math.cos(a) * 52, mz = Math.sin(a) * 52;
        const my = heightAt(ax + mx, az + mz) - y0;
        const s = new THREE.Mesh(new THREE.ConeGeometry(3.2, 26 + rng() * 14, 5), hull);
        s.position.set(mx, my + 14, mz);
        s.rotation.y = rng() * TAU;
        s.castShadow = q.shadows;
        const rm = emissiveMat(0x19e0ff, 1.5);
        pulses.push({ mat: rm, base: 1.5, speed: 1.2 + rng(), ph: rng() * TAU });
        const tr = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.35, 8, 30), rm);
        tr.rotation.x = Math.PI / 2;
        tr.position.set(mx, my + 12, mz);
        g.add(s, tr);
      }
      // monolith circle
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const mono = new THREE.Mesh(new THREE.BoxGeometry(2.6, 15, 1.1), hull);
        mono.position.set(Math.cos(a) * 34, 7.2, Math.sin(a) * 34);
        mono.rotation.y = -a + Math.PI / 2;
        mono.rotation.z = (rng() - 0.5) * 0.12;
        mono.castShadow = q.shadows;
        g.add(mono);
      }
      // alien point light
      const pl = new THREE.PointLight(0x19c8e8, 2.2, 160, 1.6);
      pl.position.set(0, 30, 0);
      g.add(pl);
      scene.add(g);
      beacon(ax, az, 0xff4a4a, 280);

      // mothership hovering above
      mothership = new THREE.Group();
      const prof: [number, number][] = [[0, 10], [22, 12], [58, 5], [84, 3], [98, 8], [72, 15], [30, 17], [0, 13]];
      const pts = prof.map(([rr, yy]) => new THREE.Vector2(rr, yy));
      const hullGeo = new THREE.LatheGeometry(pts, 40);
      const ship = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color: 0x0a0e14, metalness: 0.9, roughness: 0.28 }));
      const band = emissiveMat(0x19e0ff, 2.4);
      pulses.push({ mat: band, base: 2.4, speed: 0.9, ph: 0 });
      const bandMesh = new THREE.Mesh(new THREE.TorusGeometry(62, 1.6, 8, 60), band);
      bandMesh.rotation.x = Math.PI / 2;
      bandMesh.position.y = 8;
      const under = new THREE.Mesh(new THREE.SphereGeometry(9, 12, 10, 0, TAU, 0, 1.4), emissiveMat(0x19e0ff, 2.8));
      under.rotation.x = Math.PI;
      under.position.y = -3;
      mothership.add(ship, bandMesh, under);
      mothership.position.set(ax, y0 + 120, az);
      scene.add(mothership);

      // patrol drones
      for (let i = 0; i < q.drones; i++) {
        const dg = new THREE.Group();
        const body = new THREE.Mesh(new THREE.SphereGeometry(1.25, 10, 8), new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.85, roughness: 0.3 }));
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), emissiveMat(0xff3524, 3));
        eye.position.z = -1.05;
        dg.add(body, eye);
        scene.add(dg);
        drones.push({ g: dg, cx: ax, cz: az, r: 28 + rng() * 55, y: 16 + rng() * 42, sp: (0.14 + rng() * 0.22) * (rng() < 0.5 ? 1 : -1), ph: rng() * TAU });
      }
    }

    /* ---------- crash zone ---------- */
    {
      const cx = SITES.crash.x, cz = SITES.crash.z;
      const y0 = heightAt(cx, cz);
      const scorch = new THREE.Mesh(
        new THREE.CircleGeometry(34, 28),
        new THREE.MeshBasicMaterial({ color: 0x0b0b0d, transparent: true, opacity: 0.8, depthWrite: false })
      );
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(cx, y0 + 0.3, cz);
      scene.add(scorch);
      const debrisMat = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.7, roughness: 0.5 });
      for (let i = 0; i < 16; i++) {
        const a = rng() * TAU;
        const rr = 4 + rng() * 26;
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        const d = new THREE.Mesh(new THREE.BoxGeometry(1 + rng() * 3.4, 0.5 + rng() * 1.6, 0.8 + rng() * 2.6), debrisMat);
        d.position.set(x, heightAt(x, z) + 0.6, z);
        d.rotation.set(rng() * 1.2 - 0.6, rng() * TAU, rng() * 1.2 - 0.6);
        d.castShadow = q.shadows;
        scene.add(d);
      }
      // flickering wreck light
      const flick = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), emissiveMat(0xff8844, 2.6));
      flick.position.set(cx + 5, y0 + 1.4, cz - 3);
      scene.add(flick);
      pulses.push({ mat: flick.material as THREE.MeshStandardMaterial, base: 2.6, speed: 5, ph: 1 });
      beacon(cx, cz, 0xff8844, 220);
    }

    /* ---------- signal site ---------- */
    {
      const sx = SITES.signal.x, sz = SITES.signal.z;
      const y0 = heightAt(sx, sz);
      const g = new THREE.Group();
      g.position.set(sx, y0, sz);
      const mast = new THREE.Mesh(new THREE.ConeGeometry(2.2, 52, 5), new THREE.MeshStandardMaterial({ color: 0x101319, metalness: 0.85, roughness: 0.3 }));
      mast.position.y = 26;
      mast.castShadow = q.shadows;
      g.add(mast);
      for (const hy of [14, 26, 38]) {
        const rm = emissiveMat(0xffc94a, 2);
        pulses.push({ mat: rm, base: 2, speed: 2.2, ph: hy });
        const tr = new THREE.Mesh(new THREE.TorusGeometry(3.6 - hy * 0.04, 0.3, 8, 30), rm);
        tr.rotation.x = Math.PI / 2;
        tr.position.y = hy;
        g.add(tr);
      }
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 10), emissiveMat(0xffc94a, 3.2));
      cap.position.y = 52.6;
      g.add(cap);
      scene.add(g);
      beacon(sx, sz, 0xffc94a, 240);
    }

    /* ---------- post ---------- */
    let composer: EffectComposer | null = null;
    if (q.bloom) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.4, 0.9));
      composer.addPass(new OutputPass());
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    /* ---------- player ---------- */
    const player = { x: 0, z: -150, y: heightAt(0, -150) + 1.7, vx: 0, vz: 0, vy: 0, grounded: true };
    let yaw = Math.PI; // face +z? spawn south of base looking north(-z toward base)
    // base is at z=-40; player at z=-150 -> look towards -(-z)?? base dir = (0, +110) => +z. yaw such that forward = +z: forward=(-sin, -cos): want (0,1): sin=-0 -> yaw=PI
    let pitch = -0.05;
    const keys = new Set<string>();
    const moveStick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
    let lookId = -1, lookLX = 0, lookLY = 0;
    let wantJump = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      keys.add(e.code);
      if (e.code === "Space") wantJump = true;
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === renderer.domElement) {
        yaw -= e.movementX * 0.0024;
        pitch -= e.movementY * 0.0024;
        pitch = Math.max(-1.35, Math.min(1.35, pitch));
      }
    };
    const onCanvasClick = () => {
      if (!("ontouchstart" in window)) renderer.domElement.requestPointerLock?.();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const el = e.target as HTMLElement;
      if (el.dataset.ui) return;
      if (e.clientX < W * 0.45 && !moveStick.active) {
        moveStick.active = true; moveStick.id = e.pointerId;
        moveStick.ox = e.clientX; moveStick.oy = e.clientY; moveStick.x = 0; moveStick.y = 0;
      } else if (lookId === -1) {
        lookId = e.pointerId; lookLX = e.clientX; lookLY = e.clientY;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId === moveStick.id) {
        let dx = e.clientX - moveStick.ox, dy = e.clientY - moveStick.oy;
        const l = Math.hypot(dx, dy);
        if (l > 52) { dx *= 52 / l; dy *= 52 / l; }
        moveStick.x = dx / 52; moveStick.y = dy / 52;
        if (stickKnob.current) stickKnob.current.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (e.pointerId === lookId) {
        yaw -= (e.clientX - lookLX) * 0.0042;
        pitch -= (e.clientY - lookLY) * 0.0042;
        pitch = Math.max(-1.35, Math.min(1.35, pitch));
        lookLX = e.clientX; lookLY = e.clientY;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === moveStick.id) {
        moveStick.active = false; moveStick.id = -1; moveStick.x = 0; moveStick.y = 0;
        if (stickKnob.current) stickKnob.current.style.transform = "translate(0px,0px)";
        if (stickRef.current) stickRef.current.style.opacity = "0.25";
      }
      if (e.pointerId === lookId) lookId = -1;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousemove", onMouseMove);
    renderer.domElement.addEventListener("click", onCanvasClick);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    /* ---------- HUD refs ---------- */
    const markerEls: Record<string, HTMLDivElement | null> = { zeta: null, alien: null, crash: null, signal: null, N: null, E: null, S: null, W: null };
    // create compass markers in the React-provided container
    const compass = compassRef.current!;
    const mkMarker = (id: string, label: string, color: string) => {
      const el = document.createElement("div");
      el.className = "absolute top-0 -translate-x-1/2 whitespace-nowrap";
      el.innerHTML =
        id.length <= 1
          ? `<span class="text-[10px] font-bold tracking-widest" style="color:${color}">${label}</span>`
          : `<span class="inline-block h-1.5 w-1.5 rounded-full" style="background:${color};box-shadow:0 0 8px ${color}"></span><span class="ml-1 text-[9px] font-bold tracking-wider" style="color:${color}">${label}</span>`;
      compass.appendChild(el);
      markerEls[id] = el;
    };
    mkMarker("N", "N", "#ffffff66");
    mkMarker("E", "E", "#ffffff66");
    mkMarker("S", "S", "#ffffff66");
    mkMarker("W", "W", "#ffffff66");
    mkMarker("zeta", "ZETA", SITES.zeta.color);
    mkMarker("alien", "ALIEN", SITES.alien.color);
    mkMarker("crash", "CRASH", SITES.crash.color);
    mkMarker("signal", "SIGNAL", SITES.signal.color);

    /* ---------- loop ---------- */
    const GRAV = 1.62;
    const WALK = 4.2, SPRINT = 9.5, JUMP = 3.4;
    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const bearing = (dx: number, dz: number) => Math.atan2(dx, -dz);
    const wrapPi = (a: number) => {
      while (a > Math.PI) a -= TAU;
      while (a < -Math.PI) a += TAU;
      return a;
    };
    let last = performance.now();
    let bob = 0;
    let locT = 0;
    let fpsAcc = 0, fpsN = 0;

    propsRef.current.onReady();

    renderer.setAnimationLoop((now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const secs = now / 1000;

      /* input */
      let ix = 0, iz = 0;
      if (keys.has("KeyW") || keys.has("ArrowUp")) iz -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) iz += 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;
      if (moveStick.active) { ix += moveStick.x; iz += moveStick.y; }
      const il = Math.hypot(ix, iz);
      if (il > 1) { ix /= il; iz /= il; }
      const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight") || il > 0.92;
      const speed = sprint ? SPRINT : WALK;

      fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.crossVectors(fwd, up).normalize();
      // movement
      const wx = fwd.x * -iz + right.x * ix;
      const wz = fwd.z * -iz + right.z * ix;
      const accel = player.grounded ? 26 : 7;
      player.vx += (wx * speed - player.vx) * Math.min(1, accel * dt);
      player.vz += (wz * speed - player.vz) * Math.min(1, accel * dt);
      // gravity & jump
      if (wantJump && player.grounded) { player.vy = JUMP; player.grounded = false; }
      wantJump = false;
      player.vy -= GRAV * dt;
      player.x += player.vx * dt;
      player.z += player.vz * dt;
      player.y += player.vy * dt;
      // world bounds
      const lim = WORLD * 0.47;
      player.x = Math.max(-lim, Math.min(lim, player.x));
      player.z = Math.max(-lim, Math.min(lim, player.z));
      const ground = heightAt(player.x, player.z) + 1.7;
      if (player.y <= ground) { player.y = ground; player.vy = 0; player.grounded = true; }
      else if (player.y > ground + 0.05) player.grounded = false;

      // head bob
      const hSpeed = Math.hypot(player.vx, player.vz);
      if (player.grounded && hSpeed > 0.5) bob += dt * hSpeed * 1.9;
      const bobY = Math.sin(bob) * 0.05 * Math.min(1, hSpeed / WALK);

      camera.position.set(player.x, player.y + bobY, player.z);
      camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));

      /* sun shadow follows player */
      sunLight.position.copy(camera.position).addScaledVector(sunDir, 420);
      sunLight.target.position.copy(camera.position).addScaledVector(fwd, 30);
      sky.position.set(camera.position.x, 0, camera.position.z);

      /* animated stuff */
      mothership.rotation.y = secs * 0.05;
      mothership.position.y = heightAt(SITES.alien.x, SITES.alien.z) + 120 + Math.sin(secs * 0.5) * 2.4;
      for (const p of pulses) p.mat.emissiveIntensity = p.base * (0.75 + 0.35 * Math.sin(secs * p.speed + p.ph));
      for (const d of drones) {
        const a = d.ph + secs * d.sp;
        d.g.position.set(d.cx + Math.cos(a) * d.r, heightAt(d.cx, d.cz) + d.y + Math.sin(secs * 1.3 + d.ph) * 1.6, d.cz + Math.sin(a) * d.r);
        d.g.lookAt(d.cx, d.g.position.y, d.cz);
      }

      /* compass + markers */
      const bearingF = bearing(fwd.x, fwd.z);
      const pxPerRad = 150;
      const siteList = Object.entries(SITES);
      for (const [id, el] of Object.entries(markerEls)) {
        if (!el) continue;
        let diff: number;
        if (id === "N") diff = wrapPi(0 - bearingF);
        else if (id === "E") diff = wrapPi(Math.PI / 2 - bearingF);
        else if (id === "S") diff = wrapPi(Math.PI - bearingF);
        else if (id === "W") diff = wrapPi(-Math.PI / 2 - bearingF);
        else {
          const s = SITES[id as keyof typeof SITES];
          diff = wrapPi(bearing(s.x - player.x, s.z - player.z) - bearingF);
        }
        const ax2 = Math.abs(diff);
        if (ax2 < 1.45) {
          el.style.opacity = String(1 - Math.pow(ax2 / 1.45, 3));
          el.style.left = `calc(50% + ${(diff * pxPerRad).toFixed(0)}px)`;
          el.style.display = "block";
        } else el.style.display = "none";
      }

      /* location + distances (2Hz) */
      locT += dt;
      if (locT > 0.5) {
        locT = 0;
        const dists = siteList.map(([id, s]) => ({ id, name: s.name, color: s.color, m: Math.hypot(s.x - player.x, s.z - player.z) }));
        setDistInfo(dists.map((d) => ({ name: d.name, color: d.color, m: Math.round(d.m) })));
        const near = dists.find((d) => d.m < 170);
        const newLoc = near ? near.name : "MOON — SOUTH SECTOR";
        if (newLoc !== locRef.current) setLocation(newLoc);
      }
      fpsAcc += dt; fpsN++; if (fpsAcc > 2) { fpsAcc = 0; fpsN = 0; }

      if (composer) composer.render();
      else renderer.render(scene, camera);
    });

    const cleanup = () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousemove", onMouseMove);
      renderer.domElement.removeEventListener("click", onCanvasClick);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      if (document.pointerLockElement) document.exitPointerLock?.();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
      [moonTex, earthTex, mwTex, glowTex].forEach((t) => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      Object.values(markerEls).forEach((el) => el?.remove());
    };
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black text-white">
      <div ref={mountRef} className="absolute inset-0" />

      {/* helmet vignette */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_62%,rgba(0,0,6,0.5)_100%)]" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40" />

      {/* top-left: exit + location */}
      <div className="absolute left-3 top-3 z-20 flex flex-col gap-2">
        <button
          onClick={propsRef.current.onExit}
          data-ui="1"
          className="w-fit rounded-lg border border-cyan-300/40 bg-black/70 px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-cyan-100 backdrop-blur hover:bg-cyan-400/10"
        >
          ◀ Orbit Map
        </button>
        <div className="rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 backdrop-blur">
          <div className="text-[9px] uppercase tracking-[0.3em] text-white/40">Location</div>
          <div className="text-sm font-bold tracking-[0.18em]" style={{ color: location.startsWith("ALIEN") ? "#ff4a4a" : "#35e0ff" }}>
            {location}
          </div>
        </div>
      </div>

      {/* compass */}
      <div className="absolute left-1/2 top-3 z-10 w-[340px] max-w-[80vw] -translate-x-1/2">
        <div ref={compassRef} className="relative h-7 overflow-visible rounded-lg border border-white/10 bg-black/50 backdrop-blur" />
        <div className="mx-auto mt-1 h-2 w-px bg-white/50" />
      </div>

      {/* distances */}
      <div className="pointer-events-none absolute bottom-24 left-3 z-10 space-y-1 sm:bottom-16">
        {distInfo.map((d) => (
          <div key={d.name} className="flex items-center gap-2 rounded-md border border-white/10 bg-black/55 px-2 py-1 font-mono text-[10px] backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: d.color, boxShadow: `0 0 6px ${d.color}` }} />
            <span className="text-white/70">{d.name}</span>
            <span className="ml-auto text-cyan-100">{d.m} m</span>
          </div>
        ))}
      </div>

      {/* controls hint */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-white/10 bg-black/55 px-3 py-1.5 text-center text-[10px] tracking-wider text-white/60 backdrop-blur">
        <span className="hidden sm:inline">WASD MOVE · SHIFT SPRINT · SPACE JUMP · MOUSE LOOK (CLICK TO LOCK)</span>
        <span className="sm:hidden">LEFT: MOVE · RIGHT: LOOK</span>
      </div>

      {/* jump button (touch) */}
      <button
        data-ui="1"
        onPointerDown={(e) => {
          e.preventDefault();
          const ev = new KeyboardEvent("keydown", { code: "Space" });
          window.dispatchEvent(ev);
          window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
        }}
        className="absolute bottom-10 right-5 z-20 flex h-16 w-16 items-center justify-center rounded-full border border-cyan-300/50 bg-cyan-400/10 text-xs font-bold tracking-widest text-cyan-100 backdrop-blur active:bg-cyan-400/25 sm:hidden"
      >
        JUMP
      </button>

      {/* move joystick visual */}
      <div
        ref={(el) => {
          stickRef.current = el;
        }}
        className="pointer-events-none absolute bottom-10 left-6 z-10 h-28 w-28 rounded-full border border-white/20 bg-white/5 opacity-25 sm:hidden"
      >
        <div
          ref={(el) => {
            stickKnob.current = el;
          }}
          className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40 bg-white/20"
        />
      </div>
    </div>
  );
}
