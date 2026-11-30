import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import moonUrl from "@/assets/moon.jpg";
import earthUrl from "@/assets/earth_day.jpg";
import milkywayUrl from "@/assets/tex_milkyway.jpg";
import {
  buildZetaOutpost,
  buildAlienBase,
  buildCrashSite,
  buildSignalSite,
  buildCaptainSite,
  buildOxygenDepot,
  buildBatteryStation,
  buildAlienPatrolShip,
  type Pulse,
  type Spinner,
  type Drone,
} from "@/game/moonStructures";

export type SurfaceQuality = "low" | "med" | "high";

interface Props {
  quality: SurfaceQuality;
  onExit: () => void;
  onReady: () => void;
}

/* =====================================================================
 * TERRAIN — south-polar sector, 4.2 km across
 * ===================================================================== */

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
function smooth01(t: number) {
  return t * t * (3 - 2 * t);
}

const WORLD = 4200; // metres across

interface Crater { x: number; z: number; r: number; d: number; psr?: boolean }
const rng = mulberry32(90210);
const CRATERS: Crater[] = [];
{
  const big: [number, number, number, number][] = [
    [-640, -520, 300, 46], [420, -780, 220, 34], [-150, 850, 260, 40],
    [980, 420, 180, 30], [-980, 220, 240, 36], [560, 980, 200, 32],
  ];
  for (const [x, z, r, d] of big) CRATERS.push({ x, z, r, d });
  // Shackleton-style giant: sunlit rim, dark interior
  CRATERS.push({ x: -1250, z: -1450, r: 520, d: 62 });
  // permanently shadowed region craters (south-facing, sun never reaches)
  const psr: [number, number, number, number][] = [
    [980, 1150, 170, 30], [1420, 620, 120, 22], [-680, 1420, 150, 26],
    [1560, -1020, 140, 24], [-1720, 520, 190, 32], [260, 1560, 130, 22],
    [-380, -1280, 160, 28], [1180, -1500, 180, 30],
  ];
  for (const [x, z, r, d] of psr) CRATERS.push({ x, z, r, d, psr: true });
  for (let i = 0; i < 52; i++) {
    const x = (rng() - 0.5) * WORLD * 0.92;
    const z = (rng() - 0.5) * WORLD * 0.92;
    const r = 22 + rng() * rng() * 130;
    CRATERS.push({ x, z, r, d: r * (0.12 + rng() * 0.1) });
  }
}

export interface SiteDef { x: number; z: number; r: number; name: string; color: string }
export const SITES: Record<string, SiteDef> = {
  zeta: { x: 0, z: -40, r: 110, name: "ZETA OUTPOST", color: "#35e0ff" },
  alien: { x: 620, z: 480, r: 130, name: "ALIEN BASE ALPHA", color: "#ff4a4a" },
  crash: { x: 880, z: -260, r: 60, name: "CRASH ZONE", color: "#ff8844" },
  signal: { x: -520, z: 640, r: 70, name: "SIGNAL ORIGIN", color: "#ffc94a" },
  captain: { x: 240, z: 320, r: 80, name: "CAPTAIN SITE", color: "#58e0b8" }, // ~860 m from Crash Zone
  o2a: { x: -160, z: -520, r: 30, name: "OXYGEN DEPOT A", color: "#57e0ff" },
  o2b: { x: 380, z: 60, r: 30, name: "OXYGEN DEPOT B", color: "#57e0ff" },
  bata: { x: -80, z: -260, r: 30, name: "BATTERY STATION A", color: "#ffb22e" },
  batb: { x: 520, z: -80, r: 30, name: "BATTERY STATION B", color: "#ffb22e" },
  rim: { x: -1250, z: -1450, r: 560, name: "SHACKLETON RIM", color: "#d8dce6" },
};

interface FlatZone { x: number; z: number; r: number; h: number }
const FLATS: FlatZone[] = [
  { x: SITES.zeta.x, z: SITES.zeta.z, r: 110, h: 0 },
  { x: SITES.alien.x, z: SITES.alien.z, r: 130, h: 0 },
  { x: SITES.crash.x, z: SITES.crash.z, r: 60, h: 0 },
  { x: SITES.signal.x, z: SITES.signal.z, r: 70, h: 0 },
  { x: SITES.captain.x, z: SITES.captain.z, r: 85, h: 0 },
  { x: SITES.o2a.x, z: SITES.o2a.z, r: 30, h: 0 },
  { x: SITES.o2b.x, z: SITES.o2b.z, r: 30, h: 0 },
  { x: SITES.bata.x, z: SITES.bata.z, r: 30, h: 0 },
  { x: SITES.batb.x, z: SITES.batb.z, r: 30, h: 0 },
];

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
        const bowl = 1 - d * d;
        h -= c.d * bowl * wob;
      }
      const rim = Math.exp(-Math.pow((d - 1) * 5.5, 2));
      h += c.d * 0.42 * rim * wob;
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
function mariaMask(x: number, z: number) {
  return Math.min(1, Math.max(0, (fbm2(x * 0.0009 + 7.7, z * 0.0009 + 2.2, 3) - 0.42) / 0.3));
}

/* =====================================================================
 * EXPORT HELPERS — 16-bit PNG heightmap, map JSON, GLB, README
 * ===================================================================== */

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function adler32(buf: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}
/** zlib deflate: native CompressionStream when available, stored-blocks fallback */
async function deflateZlib(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== "undefined") {
    const cs = new CompressionStream("deflate");
    const buf = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(cs)).arrayBuffer();
    return new Uint8Array(buf);
  }
  // fallback: zlib header + stored deflate blocks + adler32
  const n = data.length;
  const blocks = Math.ceil(n / 65535) || 1;
  const out = new Uint8Array(2 + n + blocks * 5 + 4);
  const dv = new DataView(out.buffer);
  let o = 0;
  out[o++] = 0x78; out[o++] = 0x01;
  let off = 0;
  while (off < n || blocks === 1) {
    const len = Math.min(65535, n - off);
    const final = off + len >= n ? 1 : 0;
    out[o++] = final;
    dv.setUint16(o, len, true); o += 2;
    dv.setUint16(o, ~len & 0xffff, true); o += 2;
    out.set(data.subarray(off, off + len), o); o += len;
    off += len;
    if (final) break;
  }
  dv.setUint32(o, adler32(data));
  return out.subarray(0, o + 4);
}
async function encodePNG16Gray(gray: Uint16Array, w: number, h: number): Promise<Blob> {
  const raw = new Uint8Array((1 + w * 2) * h);
  let o = 0;
  for (let y = 0; y < h; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      const v = gray[y * w + x];
      raw[o++] = v >> 8;
      raw[o++] = v & 0xff;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 16; // bit depth
  ihdr[9] = 0;  // colour type: grayscale
  const z = await deflateZlib(raw);
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new Blob([sig as BlobPart, pngChunk("IHDR", ihdr) as BlobPart, pngChunk("IDAT", z) as BlobPart, pngChunk("IEND", new Uint8Array(0)) as BlobPart], { type: "image/png" });
}
function saveBlob(name: string, blob: Blob, delay = 0) {
  window.setTimeout(() => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 2000);
  }, delay);
}
function buildHeightmapSamples(n = 1025) {
  const step = WORLD / (n - 1);
  const vals = new Float32Array(n * n);
  let min = Infinity, max = -Infinity;
  for (let y = 0; y < n; y++) {
    const z = -WORLD / 2 + y * step;
    for (let x = 0; x < n; x++) {
      const wx = -WORLD / 2 + x * step;
      const h = heightAt(wx, z);
      vals[y * n + x] = h;
      if (h < min) min = h;
      if (h > max) max = h;
    }
  }
  const gray = new Uint16Array(n * n);
  const scale = max - min || 1;
  for (let i = 0; i < vals.length; i++) gray[i] = Math.round(((vals[i] - min) / scale) * 65535);
  return { gray, min, max, scale, step, n };
}
async function runExport(onLog: (msg: string) => void) {
  onLog("Heightmap sampling…");
  const { gray, min, max, scale, step, n } = buildHeightmapSamples(1025);
  const png = await encodePNG16Gray(gray, n, n);
  saveBlob("heightmap.png", png, 0);

  onLog("Structure GLBs…");
  const zeroH = () => 0;
  const exportSet: { name: string; build: () => THREE.Group }[] = [
    { name: "ZetaOutpost", build: () => buildZetaOutpost(zeroH, true).group },
    { name: "AlienBase", build: () => buildAlienBase(zeroH, true, 6, 5).group },
    { name: "CrashSite", build: () => buildCrashSite(zeroH, true).group },
    { name: "SignalSite", build: () => buildSignalSite(zeroH, true).group },
    { name: "CaptainSite", build: () => buildCaptainSite(zeroH, true).group },
    { name: "OxygenDepot", build: () => buildOxygenDepot(zeroH, true).group },
    { name: "BatteryStation", build: () => buildBatteryStation(zeroH, true).group },
    { name: "AlienPatrolShip", build: () => buildAlienPatrolShip().group },
  ];
  const exporter = new GLTFExporter();
  for (let i = 0; i < exportSet.length; i++) {
    onLog(`Exporting ${exportSet[i].name}.glb (${i + 1}/${exportSet.length})…`);
    const g = exportSet[i].build();
    const ab = await new Promise<ArrayBuffer>((res, rej) =>
      exporter.parse(g, (r) => res(r as ArrayBuffer), (e) => rej(e), { binary: true })
    );
    saveBlob(`${exportSet[i].name}.glb`, new Blob([ab], { type: "model/gltf-binary" }), 350);
  }

  onLog("map_data.json…");
  const routeDefs: { name: string; pts: THREE.Vector3[] }[] = ROUTE_DEFS.map((r, i) => ({
    name: `AlienPatrol_${["Defense", "Crash", "Deep"][i] ?? i}`,
    pts: r.pts.map((p) => new THREE.Vector3(p[0], heightAt(p[0], p[1]) + r.alt, p[1])),
  }));
  const mapData = {
    project: "ZETA-LEGACY — Moon South-Polar Sector",
    world: { sizeMeters: WORLD, gravity: 1.62, units: "1 unit = 1 metre" },
    heightmap: { file: "heightmap.png", width: n, height: n, bitDepth: 16, samples: [min, max], heightScaleMeters: scale, metersPerPixel: step, worldExtentMeters: [-WORLD / 2, WORLD / 2] },
    sun: { elevationDeg: 1.8, azimuthDeg: 215, note: "polar sun — long hard shadows" },
    sites: Object.entries(SITES).map(([id, s]) => ({
      id,
      name: s.name,
      x: s.x,
      z: s.z,
      radius: s.r,
      groundY: Number(heightAt(s.x, s.z).toFixed(2)),
      distanceFromCrashZone: Number(Math.hypot(s.x - SITES.crash.x, s.z - SITES.crash.z).toFixed(1)),
    })),
    patrolRoutes: routeDefs.map((r) => ({ name: r.name, points: r.pts.map((p) => [Number(p.x.toFixed(1)), Number(p.y.toFixed(1)), Number(p.z.toFixed(1))]) })),
  };
  saveBlob("map_data.json", new Blob([JSON.stringify(mapData, null, 2)], { type: "application/json" }), 350);

  onLog("README.txt…");
  const readme = `ZETA-LEGACY — MOON SOUTH-POLAR SECTOR EXPORT
=============================================

FILES
  heightmap.png        16-bit grayscale, 1025x1025. Covers a ${WORLD} m x ${WORLD} m area
                       centred at (0,0). Pixel (0,0) = world (-${WORLD / 2}, -${WORLD / 2}).
                       Height range: ${min.toFixed(1)} m .. ${max.toFixed(1)} m (scale ${scale.toFixed(1)} m).
  map_data.json        World size, height scale, site X/Z + radius, patrol route points.
  *.glb                One file per structure. Node names are preserved.

IMPORT IN GODOT 4
1) Terrain:
   - Import heightmap.png (keep 16-bit). In the import dock set "Import as" = Image,
     or use it in a Texture2D.
   - Create a MeshInstance3D with a PlaneMesh or use the "HeightMap" terrain addon.
     Set mesh size = ${WORLD} x ${WORLD} m, then displace vertices:
       height = lerp(${min.toFixed(1)}, ${max.toFixed(1)}, pixel_value / 65535.0)
   - Map pixel axis to world: world_x = pixel_x * mPerPx - ${WORLD / 2},
     world_z = pixel_y * mPerPx - ${WORLD / 2}  (mPerPx = ${step.toFixed(2)})
2) Structures:
   - Drag any .glb into the FileSystem panel. Godot keeps the node names
     (habitat_body, wing_L, engine_L, hatch, light_strip, ...).
   - Instance them at the world positions from map_data.json
     (sites[].x, sites[].groundY, sites[].z).
3) Animation:
   - Every moving part is its own named node: rotate dish_assembly, spin
     orbit_ring_*, animate mothership (hover), drone_* (patrol circles),
     AlienPatrolShip parts (wings/engines for banking).
4) Physics / feel:
   - Gravity 1.62 m/s^2. Sun elevation 1.8 deg (polar): use a DirectionalLight3D
     with shadow enabled for long shadows.
5) Patrol routes:
   - patrolRoutes[] in map_data.json lists waypoint points (X,Y,Z) for each
     alien ship route. Feed them to a Path3D + PathFollow3D.
`;
  saveBlob("README.txt", new Blob([readme], { type: "text/plain" }), 350);
}

/* =====================================================================
 * ALIEN PATROL ROUTES (closed loops, metres)
 * ===================================================================== */
const ROUTE_DEFS: { alt: number; pts: [number, number][] }[] = [
  {
    alt: 45,
    pts: Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return [SITES.alien.x + Math.cos(a) * 150, SITES.alien.z + Math.sin(a) * 150] as [number, number];
    }),
  },
  {
    alt: 65,
    pts: [
      [SITES.alien.x, SITES.alien.z], [320, 150], [SITES.crash.x, SITES.crash.z], [660, -60], [380, 180],
    ],
  },
  {
    alt: 95,
    pts: [
      [SITES.alien.x, SITES.alien.z], [SITES.captain.x, SITES.captain.z], [SITES.signal.x, SITES.signal.z], [-150, 320],
    ],
  },
];

/* =====================================================================
 * COMPONENT — quality is always HIGH (no LOD downgrade, no low models)
 * ===================================================================== */

export default function MoonSurface({ quality: _quality, onExit, onReady }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const compassRef = useRef<HTMLDivElement>(null);
  const mapLabelsRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ onExit, onReady });
  propsRef.current = { onExit, onReady };
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickKnob = useRef<HTMLDivElement | null>(null);
  const [location, setLocation] = useState<string>("SOUTH POLAR SECTOR");
  const [distInfo, setDistInfo] = useState<{ name: string; color: string; m: number }[]>([]);
  const [aerial, setAerial] = useState(false);
  const aerialRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const locRef = useRef(location);
  locRef.current = location;

  useEffect(() => {
    const mount = mountRef.current!;
    const TAU = Math.PI * 2;
    const q = { seg: 300, rocks: 340, shadowRes: 2048, stars: 3200, drones: 10, spires: 5 };

    /* ---------- renderer / scene ---------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr);
    renderer.setClearColor(0x000000);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    mount.insertBefore(renderer.domElement, mount.firstChild);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000000, 0.00016);
    const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 30000);

    let W = 1, H = 1;
    const composerRef: { c: EffectComposer | null } = { c: null };
    const resize = () => {
      W = mount.clientWidth || 1;
      H = mount.clientHeight || 1;
      renderer.setSize(W, H);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      composerRef.c?.setSize(W, H);
    };

    const loader = new THREE.TextureLoader();
    const moonTex = loader.load(moonUrl);
    moonTex.colorSpace = THREE.SRGBColorSpace;
    moonTex.wrapS = moonTex.wrapT = THREE.RepeatWrapping;
    moonTex.repeat.set(14, 14);
    moonTex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    const earthTex = loader.load(earthUrl);
    earthTex.colorSpace = THREE.SRGBColorSpace;
    const mwTex = loader.load(milkywayUrl);
    mwTex.colorSpace = THREE.SRGBColorSpace;

    /* ---------- lights: polar sun 1.8 deg above horizon ---------- */
    const sunDir = new THREE.Vector3(-0.86, 0.0315, -0.51).normalize();
    const sunLight = new THREE.DirectionalLight(0xfff3e2, 3.4);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(q.shadowRes, q.shadowRes);
    {
      const cam = sunLight.shadow.camera as THREE.OrthographicCamera;
      cam.left = -130; cam.right = 130; cam.top = 130; cam.bottom = -130;
      cam.near = 10; cam.far = 1400;
      sunLight.shadow.bias = -0.0007;
      sunLight.shadow.normalBias = 0.6;
    }
    scene.add(sunLight, sunLight.target);
    scene.add(new THREE.AmbientLight(0x2a3a52, 0.1)); // faint earthshine + starlight

    /* ---------- helpers ---------- */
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
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
      );
      pil.position.set(x, y + h / 2, z);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      spr.position.set(x, y + h, z);
      spr.scale.setScalar(26);
      scene.add(pil, spr);
    };

    /* ---------- sky ---------- */
    const sky = new THREE.Group();
    scene.add(sky);
    let earthSky: THREE.Mesh | null = null;
    {
      const mw = new THREE.Mesh(
        new THREE.SphereGeometry(11000, 32, 20),
        new THREE.MeshBasicMaterial({ map: mwTex, side: THREE.BackSide, depthWrite: false, depthTest: false, color: 0x39404f })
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

      /* Earth — small, hangs low near the horizon */
      earthSky = new THREE.Mesh(
        new THREE.SphereGeometry(150, 36, 24),
        new THREE.MeshStandardMaterial({ map: earthTex, roughness: 1, metalness: 0 })
      );
      earthSky.position.set(2500, 1950, 8500);
      sky.add(earthSky);
      const atmo = new THREE.Mesh(
        new THREE.SphereGeometry(164, 36, 24),
        new THREE.MeshBasicMaterial({ color: 0x6ab6ff, transparent: true, opacity: 0.14, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
      );
      atmo.position.copy(earthSky.position);
      sky.add(atmo);

      /* low polar sun sprite */
      const sunGlowTex = glowCanvas("rgba(255,236,200,0.9)");
      const sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunGlowTex, color: 0xfff3dc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      sunSpr.position.copy(sunDir).multiplyScalar(9300);
      sunSpr.scale.setScalar(2300);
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
        let shade = 0.78 + 0.24 * vnoise(x * 0.02, z * 0.02);
        shade *= 1 - 0.3 * mariaMask(x, z); // polar highlands: less maria
        const cr = CRATERS.find((cr2) => {
          const d = Math.hypot(x - cr2.x, z - cr2.z) / cr2.r;
          return cr2.psr && d < 0.85;
        });
        if (cr) {
          const s2 = shade * 0.3; // permanently shadowed: near-black regolith
          colors[i * 3] = s2 * 0.88; // cold blue-grey tint
          colors[i * 3 + 1] = s2 * 0.97;
          colors[i * 3 + 2] = s2 * 1.15;
        } else {
          shade *= 0.9 + 0.2 * fbm2(x * 0.004 + 11.1, z * 0.004 + 4.4, 2);
          for (const cr3 of CRATERS) {
            const d = Math.hypot(x - cr3.x, z - cr3.z) / cr3.r;
            if (d > 0.8 && d < 1.5) shade += 0.22 * Math.exp(-Math.pow((d - 1.05) * 4.5, 2));
          }
          shade = Math.min(1.05, shade);
          c.setScalar(shade);
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }
      }
      terrainGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      terrainGeo.computeVertexNormals();
    }
    const terrain = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshStandardMaterial({ map: moonTex, vertexColors: true, roughness: 1, metalness: 0 })
    );
    terrain.receiveShadow = true;
    scene.add(terrain);

    /* boulders */
    {
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 1, metalness: 0 });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, q.rocks);
      rocks.castShadow = true;
      rocks.receiveShadow = true;
      const m = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3();
      for (let i = 0; i < q.rocks; i++) {
        let x = 0, z = 0, ok = false;
        for (let t = 0; t < 12 && !ok; t++) {
          x = (rng() - 0.5) * WORLD * 0.9;
          z = (rng() - 0.5) * WORLD * 0.9;
          ok = FLATS.every((f) => Math.hypot(x - f.x, z - f.z) > f.r * 0.8);
        }
        const s = 0.5 + rng() * rng() * 3.4;
        e.set(rng() * TAU, rng() * TAU, rng() * TAU);
        qt.setFromEuler(e);
        sv.setScalar(s);
        m.compose(new THREE.Vector3(x, heightAt(x, z) + s * 0.3, z), qt, sv);
        rocks.setMatrixAt(i, m);
      }
      scene.add(rocks);
    }

    /* ice sheen inside PSR craters — faint blue-white glint */
    {
      const sheenTex = glowCanvas("rgba(190,225,255,0.9)");
      for (const cr of CRATERS) {
        if (!cr.psr) continue;
        const y = heightAt(cr.x, cr.z);
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(cr.r * 0.68, 26),
          new THREE.MeshBasicMaterial({ map: sheenTex, color: 0xbfe0ff, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
        );
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(cr.x, y + 0.8, cr.z);
        scene.add(disc);
      }
    }

    /* ---------- sites: detailed named builders ---------- */
    const pulses: Pulse[] = [];
    const spinners: Spinner[] = [];
    const drones: Drone[] = [];
    let mothership: THREE.Group | undefined;
    {
      const z = buildZetaOutpost(heightAt, true);
      z.group.position.set(SITES.zeta.x, heightAt(SITES.zeta.x, SITES.zeta.z), SITES.zeta.z);
      scene.add(z.group);
      pulses.push(...z.pulses);
      spinners.push(...z.spinners);
      beacon(SITES.zeta.x, SITES.zeta.z, 0x35e0ff, 260);

      const a = buildAlienBase(heightAt, true, q.drones, q.spires);
      a.group.position.set(SITES.alien.x, heightAt(SITES.alien.x, SITES.alien.z), SITES.alien.z);
      scene.add(a.group);
      pulses.push(...a.pulses);
      spinners.push(...a.spinners);
      mothership = a.mothership;
      for (const d of a.drones) {
        d.cx = SITES.alien.x;
        d.cz = SITES.alien.z;
        drones.push(d);
      }
      beacon(SITES.alien.x, SITES.alien.z, 0xff4a4a, 280);

      const c = buildCrashSite(heightAt, true);
      c.group.position.set(SITES.crash.x, heightAt(SITES.crash.x, SITES.crash.z), SITES.crash.z);
      scene.add(c.group);
      pulses.push(...c.pulses);
      beacon(SITES.crash.x, SITES.crash.z, 0xff8844, 220);

      const sg = buildSignalSite(heightAt, true);
      sg.group.position.set(SITES.signal.x, heightAt(SITES.signal.x, SITES.signal.z), SITES.signal.z);
      scene.add(sg.group);
      pulses.push(...sg.pulses);
      spinners.push(...sg.spinners);
      beacon(SITES.signal.x, SITES.signal.z, 0xffc94a, 240);

      const cap = buildCaptainSite(heightAt, true);
      cap.group.position.set(SITES.captain.x, heightAt(SITES.captain.x, SITES.captain.z), SITES.captain.z);
      scene.add(cap.group);
      pulses.push(...cap.pulses);
      beacon(SITES.captain.x, SITES.captain.z, 0x58e0b8, 200);

      for (const id of ["o2a", "o2b"] as const) {
        const d = buildOxygenDepot(heightAt, true);
        d.group.position.set(SITES[id].x, heightAt(SITES[id].x, SITES[id].z), SITES[id].z);
        scene.add(d.group);
        pulses.push(...d.pulses);
      }
      for (const id of ["bata", "batb"] as const) {
        const d = buildBatteryStation(heightAt, true);
        d.group.position.set(SITES[id].x, heightAt(SITES[id].x, SITES[id].z), SITES[id].z);
        scene.add(d.group);
        pulses.push(...d.pulses);
      }
    }

    /* ---------- alien patrol ships on visible routes ---------- */
    interface Ship { g: THREE.Group; curve: THREE.CatmullRomCurve3; t: number; speed: number }
    const ships: Ship[] = [];
    {
      for (let ri = 0; ri < ROUTE_DEFS.length; ri++) {
        const rd = ROUTE_DEFS[ri];
        const pts = rd.pts.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + rd.alt, z));
        const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.6);
        // visible path line
        const lp = curve.getPoints(96);
        const lg = new THREE.BufferGeometry().setFromPoints(lp);
        const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x19e0ff, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        line.name = `route_line_${ri}`;
        scene.add(line);
        // two ships per route, staggered
        for (let k = 0; k < 2; k++) {
          const s = buildAlienPatrolShip();
          scene.add(s.group);
          ships.push({ g: s.group, curve, t: k / 2 + ri * 0.13, speed: [0.014, 0.010, 0.0075][ri] });
          pulses.push(...s.pulses);
        }
      }
    }

    /* ---------- post ---------- */
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.4, 0.9));
    composer.addPass(new OutputPass());
    composerRef.c = composer;
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    /* ---------- player ---------- */
    const player = { x: 0, z: -150, y: heightAt(0, -150) + 1.7, vx: 0, vz: 0, vy: 0, grounded: true };
    let yaw = Math.PI;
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

    /* ---------- HUD markers ---------- */
    const markerEls: Record<string, HTMLDivElement | null> = {};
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
    mkMarker("signal", "SIG", SITES.signal.color);
    mkMarker("captain", "CAPTN", SITES.captain.color);
    mkMarker("rim", "RIM", SITES.rim.color);
    mkMarker("o2", "O2", SITES.o2a.color);
    mkMarker("bat", "PWR", SITES.bata.color);
    /* dynamic nearest depot targets for O2 / PWR markers */
    const dynTargets: Record<string, { x: number; z: number }> = { o2: { ...SITES.o2a }, bat: { ...SITES.bata } };

    /* aerial map labels */
    const mapLabels = mapLabelsRef.current!;
    const mapEls: { el: HTMLDivElement; pos: THREE.Vector3 }[] = [];
    for (const s of Object.values(SITES)) {
      const el = document.createElement("div");
      el.className = "absolute whitespace-nowrap";
      el.style.display = "none";
      el.innerHTML = `<span class="inline-block h-2 w-2 rounded-full" style="background:${s.color};box-shadow:0 0 10px ${s.color}"></span><span class="ml-1 text-[10px] font-bold tracking-wider" style="color:${s.color}">${s.name}</span>`;
      mapLabels.appendChild(el);
      mapEls.push({ el, pos: new THREE.Vector3(s.x, 0, s.z) });
    }
    const youEl = document.createElement("div");
    youEl.className = "absolute whitespace-nowrap";
    youEl.style.display = "none";
    youEl.innerHTML = `<span class="inline-block h-2.5 w-2.5 rotate-45 border-2 border-cyan-300 bg-cyan-400/40"></span><span class="ml-1 text-[10px] font-black tracking-wider text-cyan-200">YOU</span>`;
    mapLabels.appendChild(youEl);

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
    let aerialBlend = 0;
    const fpPos = new THREE.Vector3();
    const fpQuat = new THREE.Quaternion();
    const aerPos = new THREE.Vector3();
    const aerQuat = new THREE.Quaternion();
    const lookMat = new THREE.Matrix4();
    const AER_UP = new THREE.Vector3(0, 0, -1);
    const pv = new THREE.Vector3();
    const shipTan = new THREE.Vector3();
    const shipTan2 = new THREE.Vector3();
    const shipLook = new THREE.Vector3();
    const shipRight = new THREE.Vector3();
    const eulerTmp = new THREE.Euler();

    propsRef.current.onReady();

    renderer.setAnimationLoop((now) => {
      const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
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
      const gate = 1 - smooth01(Math.min(1, aerialBlend));
      ix *= gate;
      iz *= gate;
      const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight") || il > 0.92;
      const speed = sprint ? SPRINT : WALK;

      fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.crossVectors(fwd, up).normalize();
      const wx = fwd.x * -iz + right.x * ix;
      const wz = fwd.z * -iz + right.z * ix;
      const accel = player.grounded ? 26 : 7;
      player.vx += (wx * speed - player.vx) * Math.min(1, accel * dt);
      player.vz += (wz * speed - player.vz) * Math.min(1, accel * dt);
      if (wantJump && player.grounded && aerialBlend < 0.35) { player.vy = JUMP; player.grounded = false; }
      wantJump = false;
      player.vy -= GRAV * dt;
      player.x += player.vx * dt;
      player.z += player.vz * dt;
      player.y += player.vy * dt;
      const lim = WORLD * 0.47;
      player.x = Math.max(-lim, Math.min(lim, player.x));
      player.z = Math.max(-lim, Math.min(lim, player.z));
      const ground = heightAt(player.x, player.z) + 1.7;
      if (player.y <= ground) { player.y = ground; player.vy = 0; player.grounded = true; }
      else if (player.y > ground + 0.05) player.grounded = false;

      const hSpeed = Math.hypot(player.vx, player.vz);
      if (player.grounded && hSpeed > 0.5) bob += dt * hSpeed * 1.9;
      const bobY = Math.sin(bob) * 0.05 * Math.min(1, hSpeed / WALK);

      /* camera: fp <-> aerial blend */
      const gh = heightAt(player.x, player.z);
      aerialBlend = Math.max(0, Math.min(1, aerialBlend + (aerialRef.current ? 1 : -1) * dt * 1.7));
      const eb = smooth01(aerialBlend);
      fpPos.set(player.x, player.y + bobY, player.z);
      eulerTmp.set(pitch, yaw, 0, "YXZ");
      fpQuat.setFromEuler(eulerTmp);
      aerPos.set(player.x, gh + 1150, player.z + 0.001);
      lookMat.lookAt(aerPos, new THREE.Vector3(player.x, gh, player.z), AER_UP);
      aerQuat.setFromRotationMatrix(lookMat);
      camera.position.lerpVectors(fpPos, aerPos, eb);
      camera.quaternion.slerpQuaternions(fpQuat, aerQuat, eb);

      /* sun shadow follows player */
      sunLight.position.copy(camera.position).addScaledVector(sunDir, 420);
      sunLight.target.position.copy(camera.position).addScaledVector(fwd, 30);
      sunLight.target.updateMatrixWorld();
      sky.position.set(camera.position.x, 0, camera.position.z);
      if (earthSky) earthSky.rotation.y = secs * 0.02;

      /* animated structures */
      if (mothership) {
        mothership.rotation.y = secs * 0.05;
        mothership.position.y = 128 + Math.sin(secs * 0.5) * 2.6;
        const bm = mothership.userData.beamMat as THREE.MeshBasicMaterial | undefined;
        if (bm) bm.opacity = 0.055 + 0.045 * (0.5 + 0.5 * Math.sin(secs * 1.7));
      }
      for (const p of pulses) p.mat.emissiveIntensity = p.base * (0.75 + 0.35 * Math.sin(secs * p.speed + p.ph));
      for (const sp of spinners) sp.obj.rotation[sp.axis] += sp.speed * dt;
      for (const d of drones) {
        const a = d.ph + secs * d.sp;
        d.g.position.set(d.cx + Math.cos(a) * d.r, heightAt(d.cx, d.cz) + d.y + Math.sin(secs * 1.3 + d.ph) * 1.6, d.cz + Math.sin(a) * d.r);
        d.g.lookAt(d.cx, d.g.position.y, d.cz);
      }
      /* patrol ships on routes with banking */
      for (const s of ships) {
        s.t = ((s.t + dt * s.speed) % 1 + 1) % 1;
        const p = s.curve.getPointAt(s.t);
        s.curve.getTangentAt(s.t, shipTan);
        s.g.position.copy(p);
        shipLook.copy(p).add(shipTan);
        s.g.lookAt(shipLook);
        s.curve.getTangentAt((s.t + 0.004) % 1, shipTan2);
        shipRight.crossVectors(shipTan, up).normalize();
        const bank = THREE.MathUtils.clamp(shipRight.dot(shipTan2) * -2.4, -0.55, 0.55);
        s.g.rotateZ(bank);
        s.g.position.y += Math.sin(secs * 1.1 + s.t * 30) * 1.4;
      }

      /* compass + markers */
      const bearingF = bearing(fwd.x, fwd.z);
      const pxPerRad = 150;
      for (const [id, el] of Object.entries(markerEls)) {
        if (!el) continue;
        let diff: number;
        if (id === "N") diff = wrapPi(0 - bearingF);
        else if (id === "E") diff = wrapPi(Math.PI / 2 - bearingF);
        else if (id === "S") diff = wrapPi(Math.PI - bearingF);
        else if (id === "W") diff = wrapPi(-Math.PI / 2 - bearingF);
        else {
          const t = dynTargets[id] ?? SITES[id];
          diff = wrapPi(bearing(t.x - player.x, t.z - player.z) - bearingF);
        }
        const ax2 = Math.abs(diff);
        if (ax2 < 1.45) {
          el.style.opacity = String(1 - Math.pow(ax2 / 1.45, 3));
          el.style.left = `calc(50% + ${(diff * pxPerRad).toFixed(0)}px)`;
          el.style.display = "block";
        } else el.style.display = "none";
      }

      /* aerial map labels */
      const showMap = aerialBlend > 0.04;
      for (const m of mapEls) {
        if (!showMap) {
          if (m.el.style.display !== "none") m.el.style.display = "none";
          continue;
        }
        pv.set(m.pos.x, heightAt(m.pos.x, m.pos.z) + 30, m.pos.z).project(camera);
        if (pv.z < 1 && Math.abs(pv.x) < 1.15 && Math.abs(pv.y) < 1.15) {
          m.el.style.display = "block";
          m.el.style.opacity = String(eb);
          m.el.style.left = `${((pv.x * 0.5 + 0.5) * W).toFixed(0)}px`;
          m.el.style.top = `${((-pv.y * 0.5 + 0.5) * H).toFixed(0)}px`;
          m.el.style.transform = "translate(-50%,-50%)";
        } else m.el.style.display = "none";
      }
      if (showMap) {
        pv.set(player.x, ground + 6, player.z).project(camera);
        youEl.style.display = pv.z < 1 ? "block" : "none";
        youEl.style.opacity = String(eb);
        youEl.style.left = `${((pv.x * 0.5 + 0.5) * W).toFixed(0)}px`;
        youEl.style.top = `${((-pv.y * 0.5 + 0.5) * H).toFixed(0)}px`;
        youEl.style.transform = "translate(-50%,-50%)";
      } else youEl.style.display = "none";

      /* location + distances (2Hz) */
      locT += dt;
      if (locT > 0.5) {
        locT = 0;
        const nearO2 = Math.hypot(SITES.o2a.x - player.x, SITES.o2a.z - player.z) < Math.hypot(SITES.o2b.x - player.x, SITES.o2b.z - player.z) ? SITES.o2a : SITES.o2b;
        const nearBat = Math.hypot(SITES.bata.x - player.x, SITES.bata.z - player.z) < Math.hypot(SITES.batb.x - player.x, SITES.batb.z - player.z) ? SITES.bata : SITES.batb;
        dynTargets.o2 = { x: nearO2.x, z: nearO2.z };
        dynTargets.bat = { x: nearBat.x, z: nearBat.z };
        const rows = [SITES.zeta, SITES.alien, SITES.crash, SITES.captain, SITES.signal, SITES.rim, nearO2, nearBat];
        setDistInfo(rows.map((s) => ({ name: s.name, color: s.color, m: Math.round(Math.hypot(s.x - player.x, s.z - player.z)) })));
        const priority = ["o2a", "o2b", "bata", "batb", "captain", "crash", "signal", "zeta", "alien"] as const;
        let newLoc = "SOUTH POLAR SECTOR";
        for (const id of priority) {
          const s = SITES[id];
          if (Math.hypot(s.x - player.x, s.z - player.z) < s.r) { newLoc = s.name; break; }
        }
        if (newLoc === "SOUTH POLAR SECTOR" && Math.hypot(SITES.rim.x - player.x, SITES.rim.z - player.z) < SITES.rim.r) newLoc = SITES.rim.name;
        if (newLoc !== locRef.current) setLocation(newLoc);
      }

      composer.render();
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
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      Object.values(markerEls).forEach((el) => el?.remove());
      Object.values(mapEls).forEach((m) => m.el.remove());
      youEl.remove();
    };
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportMsg("Preparing…");
    try {
      await runExport((m) => setExportMsg(m));
      setExportMsg("Downloaded ✓");
      window.setTimeout(() => setExportMsg(null), 4000);
    } catch (e) {
      setExportMsg("Export failed: " + String(e).slice(0, 80));
      window.setTimeout(() => setExportMsg(null), 6000);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black text-white">
      <div ref={mountRef} className="absolute inset-0" />

      {/* aerial map labels */}
      <div ref={mapLabelsRef} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" />

      {/* export + map buttons */}
      <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
        <div className="flex gap-2">
          <button
            data-ui="1"
            onClick={onExport}
            disabled={exporting}
            className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest backdrop-blur ${
              exporting ? "border-white/20 bg-black/60 text-white/50" : "border-emerald-300/50 bg-black/70 text-emerald-100 hover:bg-emerald-400/10"
            }`}
          >
            {exporting ? "PACKING…" : "EXPORT"}
          </button>
          <button
            data-ui="1"
            onClick={() => {
              const v = !aerial;
              setAerial(v);
              aerialRef.current = v;
            }}
            className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest backdrop-blur ${
              aerial ? "border-amber-300/60 bg-amber-400/15 text-amber-100" : "border-cyan-300/40 bg-black/70 text-cyan-100 hover:bg-cyan-400/10"
            }`}
          >
            {aerial ? "CLOSE MAP" : "MAP VIEW"}
          </button>
        </div>
        {exportMsg && (
          <div className="rounded-md border border-emerald-300/30 bg-black/80 px-2.5 py-1 font-mono text-[10px] text-emerald-200 backdrop-blur">{exportMsg}</div>
        )}
      </div>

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
          <div className="text-sm font-bold tracking-[0.18em]" style={{ color: location.startsWith("ALIEN") ? "#ff4a4a" : location.startsWith("SHACKLETON") ? "#d8dce6" : "#35e0ff" }}>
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
        {aerial ? (
          <span className="font-bold text-amber-200/90">MAP VIEW — MOVE LOCKED · SITES LABELLED</span>
        ) : (
          <>
            <span className="hidden sm:inline">WASD MOVE · SHIFT SPRINT · SPACE JUMP · MOUSE LOOK (CLICK TO LOCK)</span>
            <span className="sm:hidden">LEFT: MOVE · RIGHT: LOOK</span>
          </>
        )}
      </div>

      {/* jump button (touch) */}
      <button
        data-ui="1"
        onPointerDown={(e) => {
          e.preventDefault();
          window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
          window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
        }}
        className={`absolute bottom-10 right-5 z-20 flex h-16 w-16 items-center justify-center rounded-full border border-cyan-300/50 bg-cyan-400/10 text-xs font-bold tracking-widest text-cyan-100 backdrop-blur active:bg-cyan-400/25 sm:hidden ${aerial ? "hidden" : ""}`}
      >
        JUMP
      </button>

      {/* move joystick visual */}
      <div
        ref={(el) => { stickRef.current = el; }}
        className={`pointer-events-none absolute bottom-10 left-6 z-10 h-28 w-28 rounded-full border border-white/20 bg-white/5 opacity-25 sm:hidden ${aerial ? "hidden" : ""}`}
      >
        <div
          ref={(el) => { stickKnob.current = el; }}
          className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40 bg-white/20"
        />
      </div>
    </div>
  );
}
