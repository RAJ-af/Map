import { useCallback, useMemo, useRef, useState } from "react";
import SolarScene, { type FocusId, type Quality, type Toggles } from "@/game/SolarScene";
import MoonSurface from "@/game/MoonSurface";
import { INFO, PLANETS, bodyTelemetry, createSim, simDate, type Telemetry } from "@/game/solarSystem";

interface FocusItem {
  id: FocusId;
  label: string;
  color: string;
}
interface FocusGroup {
  id: string;
  label: string;
  color: string;
  items?: FocusItem[];
}

const FOCUS_BTNS: FocusGroup[] = [
  { id: "overview", label: "Overview", color: "#5cc8ff" },
  { id: "sun", label: "Sun", color: "#ffb347" },
  { id: "swarm", label: "Helios", color: "#4fd1ff" },
  {
    id: "g-inner",
    label: "Inner",
    color: "#9ad0ff",
    items: [
      { id: "mercury", label: "Mercury", color: "#b8b0a4" },
      { id: "venus", label: "Venus", color: "#e8c47a" },
      { id: "earth", label: "Earth", color: "#4ea8ff" },
      { id: "earthmoon", label: "E–Moon", color: "#9ad0ff" },
      { id: "moon", label: "Moon", color: "#d7dce6" },
      { id: "mars", label: "Mars", color: "#e07043" },
    ],
  },
  { id: "belt", label: "Belt", color: "#c9b18f" },
  {
    id: "g-outer",
    label: "Outer",
    color: "#ffd27a",
    items: [
      { id: "jupiter", label: "Jupiter", color: "#d2a76a" },
      { id: "saturn", label: "Saturn", color: "#e3c98f" },
      { id: "uranus", label: "Uranus", color: "#9fd8dc" },
      { id: "neptune", label: "Neptune", color: "#4f7fe0" },
    ],
  },
  {
    id: "g-dwarf",
    label: "Dwarfs",
    color: "#b8c6e0",
    items: [
      { id: "ceres", label: "Ceres", color: "#9a9a94" },
      { id: "pluto", label: "Pluto", color: "#cdbba2" },
      { id: "haumea", label: "Haumea", color: "#d8d8dc" },
      { id: "makemake", label: "Makemake", color: "#c9a075" },
      { id: "eris", label: "Eris", color: "#d8dde2" },
    ],
  },
];

const SPEEDS = [
  { v: 0.02, label: "0.02" },
  { v: 0.1, label: "0.1" },
  { v: 1, label: "1" },
  { v: 10, label: "10" },
  { v: 60, label: "60" },
  { v: 365, label: "1y" },
];

const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });

function detectQuality(): Quality {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 8;
  return mobile || cores <= 4 ? "low" : "med";
}

function Chip({ active, onClick, children, color }: { active?: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
  return (
    <button
      onClick={onClick}
      style={active && color ? { borderColor: color, boxShadow: `0 0 14px ${color}55`, color } : undefined}
      className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition ${
        active ? "bg-white/10" : "border-white/10 bg-black/50 text-white/60 hover:bg-white/10 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-white/80 hover:bg-white/5">
      <span>{label}</span>
      <span className={`relative h-4 w-8 rounded-full transition ${on ? "bg-cyan-400/80" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function Live({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/5 py-1.5">
      <span className="text-[11px] uppercase tracking-wider text-cyan-200/60">{label}</span>
      <span className="font-mono text-xs text-cyan-100">
        {value}
        {unit && <span className="ml-1 text-white/40">{unit}</span>}
      </span>
    </div>
  );
}

function groupOfFocus(f: FocusId): string | null {
  for (const g of FOCUS_BTNS) if (g.items?.some((i) => i.id === f)) return g.id;
  return null;
}

export default function App() {
  const sim = useRef(createSim()).current;
  const [mode, setMode] = useState<"orbit" | "surface">("orbit");
  const [quality, setQuality] = useState<Quality>(detectQuality);
  const [ready, setReady] = useState(false);
  const [focus, setFocus] = useState<FocusId>("earthmoon");
  const [speed, setSpeed] = useState(0.1);
  const [paused, setPaused] = useState(false);
  const [toggles, setToggles] = useState<Toggles>({ orbits: true, labels: true, swarm: true, energy: true, zones: false, belt: true });
  const [tele, setTele] = useState<Telemetry | null>(null);
  const [panel, setPanel] = useState(() => (typeof window !== "undefined" ? window.innerWidth >= 900 : true));
  const [opts, setOpts] = useState(false);

  const onTelemetry = useCallback((t: Telemetry) => setTele(t), []);
  const onReady = useCallback(() => setReady(true), []);
  const onFocus = useCallback((f: FocusId) => setFocus(f), []);

  const info = INFO[focus];
  const days = tele?.days ?? 0;
  const date = useMemo(() => simDate(days), [days]);
  const activeGroup = groupOfFocus(focus);
  const groupItems = FOCUS_BTNS.find((g) => g.id === activeGroup)?.items;

  const bt = useMemo(() => bodyTelemetry(days, focus), [days, focus]);

  const changeQuality = (q: Quality) => {
    if (q === quality) return;
    setReady(false);
    setQuality(q);
  };

  const live = (() => {
    if (!tele) return null;
    if (bt) {
      const dwarfIds = ["ceres", "pluto", "haumea", "makemake", "eris"];
      const p = dwarfIds.includes(focus) ? PLANETS.find((x) => x.id === focus) : null;
      const years = p ? p.period / 365.25 : null;
      return (
        <>
          <Live label="Distance to Sun" value={fmt(bt.au, 2)} unit="AU" />
          <Live label="Orbital speed" value={fmt(bt.speed, 2)} unit="km/s" />
          <Live label="Light time to Sun" value={fmt(bt.lightMin, 1)} unit="min" />
          <Live label="Solar flux" value={fmt(1361 / (bt.au * bt.au))} unit="W/m²" />
          {p && years && <Live label="Year length" value={fmt(years, 1)} unit="yr" />}
        </>
      );
    }
    switch (focus) {
      case "earth":
        return (
          <>
            <Live label="Distance to Sun" value={fmt(tele.earthSunKm / 1e6, 2)} unit="M km" />
            <Live label="Orbital speed" value={fmt(tele.earthSpeed, 2)} unit="km/s" />
            <Live label="Solar flux" value={fmt(tele.earthFlux)} unit="W/m²" />
            <Live label="Solar charge potential" value={`${fmt((tele.earthFlux / 1361) * 100)}%`} />
          </>
        );
      case "moon":
        return (
          <>
            <Live label="Distance to Earth" value={fmt(tele.moonEarthKm)} unit="km" />
            <Live label="Orbital speed" value={fmt(tele.moonSpeed, 3)} unit="km/s" />
            <Live label="Sunlit (from Earth)" value={`${fmt(tele.moonLit * 100)}%`} />
            <Live label="Solar flux" value={fmt(tele.moonFlux)} unit="W/m²" />
            <Live label="Radio delay to Earth" value={fmt(tele.moonEarthKm / 299_792.458, 2)} unit="s" />
          </>
        );
      case "earthmoon":
        return (
          <>
            <Live label="Earth–Moon distance" value={fmt(tele.moonEarthKm)} unit="km" />
            <Live label="Moon speed" value={fmt(tele.moonSpeed, 3)} unit="km/s" />
            <Live label="Moon sunlit" value={`${fmt(tele.moonLit * 100)}%`} />
            <Live label="Earth–Sun distance" value={fmt(tele.earthSunKm / 1e6, 2)} unit="M km" />
          </>
        );
      case "sun":
        return (
          <>
            <Live label="Earth distance" value={fmt(tele.earthSunKm / 1e6, 2)} unit="M km" />
            <Live label="Light travel time" value={fmt(tele.earthSunKm / 299_792.458 / 60, 2)} unit="min" />
            <Live label="Flux at Earth" value={fmt(tele.earthFlux)} unit="W/m²" />
          </>
        );
      case "swarm":
        return (
          <>
            <Live label="Flux at array (0.1 AU)" value={fmt(1361 * 100)} unit="W/m²" />
            <Live label="Flux at Earth" value={fmt(tele.earthFlux)} unit="W/m²" />
            <Live label="Gain vs Earth orbit" value="× 100" />
          </>
        );
      case "belt":
        return (
          <>
            <Live label="Region" value="2.1 – 3.3 AU" />
            <Live label="Largest object" value="Ceres — 940 km" />
            <Live label="Belt orbital speed" value="≈ 18 – 22" unit="km/s" />
            <Live label="Earth–Sun distance" value={fmt(tele.earthSunKm / 1e6, 2)} unit="M km" />
          </>
        );
      default:
        return (
          <>
            <Live label="Earth–Sun" value={fmt(tele.earthSunKm / 1e6, 2)} unit="M km" />
            <Live label="Earth speed" value={fmt(tele.earthSpeed, 2)} unit="km/s" />
            <Live label="Moon–Earth" value={fmt(tele.moonEarthKm)} unit="km" />
          </>
        );
    }
  })();

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black font-sans text-white">
      {mode === "orbit" ? (
        <SolarScene
          quality={quality}
          focus={focus}
          speed={speed}
          paused={paused}
          toggles={toggles}
          sim={sim}
          onTelemetry={onTelemetry}
          onFocus={onFocus}
          onReady={onReady}
        />
      ) : (
        <MoonSurface quality={quality} onExit={() => setMode("orbit")} onReady={onReady} />
      )}

      {/* vignette */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,10,0.55)_100%)]" />

      {/* header */}
      <div className={`pointer-events-none absolute left-3 top-3 sm:left-5 sm:top-4 ${mode === "orbit" ? "" : "hidden"}`}>
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-md border border-cyan-300/60 bg-cyan-400/10 p-[3px] shadow-[0_0_14px_rgba(34,211,238,0.5)]">
            <div className="h-full w-full rounded-sm bg-gradient-to-br from-cyan-300 to-blue-500" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-[0.3em] text-white">ZETA·LEGACY</div>
            <div className="text-[9px] uppercase tracking-[0.25em] text-cyan-200/70">
              {mode === "orbit" ? "Orbital Map · Phase 1 · 2057" : "Surface Ops · Moon Sector"}
            </div>
          </div>
        </div>
        {mode === "orbit" && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-md border border-white/10 bg-black/50 px-2 py-1 font-mono text-[10px] text-cyan-100/90 backdrop-blur">
            <span className="text-white/40">DATE</span> {date}
            <span className="text-white/40">T+</span> {fmt(days, 1)} d
            {tele && <span className="text-white/30">· {Math.round(tele.fps)} fps</span>}
          </div>
        )}
      </div>

      {/* top-right buttons */}
      <div className="absolute right-3 top-3 z-20 flex gap-2 sm:right-5 sm:top-4">
        {mode === "orbit" && (
          <>
            <Chip onClick={() => setMode("surface")} color="#7ee0b0">
              🌘 Moon Surface
            </Chip>
            <Chip active={opts} onClick={() => setOpts((o) => !o)} color="#5cc8ff">
              ⚙ Options
            </Chip>
            <Chip active={panel} onClick={() => setPanel((p) => !p)} color="#5cc8ff">
              ▤ Data
            </Chip>
          </>
        )}
      </div>

      {/* options */}
      {mode === "orbit" && opts && (
        <div className="absolute right-3 top-14 z-20 w-60 rounded-xl border border-white/10 bg-black/75 p-3 backdrop-blur-md sm:right-5">
          <div className="mb-1 text-[10px] uppercase tracking-[0.25em] text-cyan-200/60">Layers</div>
          <Toggle on={toggles.orbits} onClick={() => setToggles((t) => ({ ...t, orbits: !t.orbits }))} label="Orbits" />
          <Toggle on={toggles.labels} onClick={() => setToggles((t) => ({ ...t, labels: !t.labels }))} label="Labels & landmarks" />
          <Toggle on={toggles.swarm} onClick={() => setToggles((t) => ({ ...t, swarm: !t.swarm }))} label="Helios array (Dyson swarm)" />
          <Toggle on={toggles.energy} onClick={() => setToggles((t) => ({ ...t, energy: !t.energy }))} label="Energy link (Relay→Earth)" />
          <Toggle on={toggles.belt} onClick={() => setToggles((t) => ({ ...t, belt: !t.belt }))} label="Asteroid & Kuiper belts" />
          <Toggle on={toggles.zones} onClick={() => setToggles((t) => ({ ...t, zones: !t.zones }))} label="Gravity zones (SOI)" />
          <div className="mb-1 mt-3 text-[10px] uppercase tracking-[0.25em] text-cyan-200/60">Graphics</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(["low", "med", "high"] as Quality[]).map((q) => (
              <button
                key={q}
                onClick={() => changeQuality(q)}
                className={`rounded-md border py-1.5 text-[11px] font-semibold uppercase tracking-wider ${
                  quality === q ? "border-cyan-300 bg-cyan-400/15 text-cyan-100" : "border-white/10 text-white/60 hover:bg-white/5"
                }`}
              >
                {q}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-white/40">Resolution auto-lowers if FPS drops. Drag to rotate · pinch / scroll to zoom.</p>
        </div>
      )}

      {/* info panel */}
      {mode === "orbit" && panel && (
        <div className="absolute inset-x-3 bottom-[11.5rem] z-10 max-h-[42vh] overflow-y-auto rounded-xl border border-white/10 bg-black/70 p-3.5 backdrop-blur-md sm:inset-x-auto sm:right-5 sm:top-16 sm:bottom-[7.2rem] sm:max-h-none sm:w-[330px]">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: info?.color, boxShadow: `0 0 10px ${info?.color}` }} />
            <div className="text-sm font-bold tracking-[0.18em]" style={{ color: info?.color }}>
              {info?.name}
            </div>
          </div>
          <div className="mb-2 mt-0.5 text-[11px] text-white/50">{info?.type}</div>

          <div className="mb-1 text-[10px] uppercase tracking-[0.25em] text-emerald-300/70">● Live telemetry</div>
          <div className="mb-3 rounded-lg border border-cyan-300/10 bg-cyan-400/5 px-2.5 py-1">{live}</div>

          <div className="mb-1 text-[10px] uppercase tracking-[0.25em] text-white/40">Real data</div>
          <div className="mb-3">
            {info?.stats.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-white/5 py-1">
                <span className="text-[11px] text-white/45">{k}</span>
                <span className="text-right text-[11px] text-white/90">{v}</span>
              </div>
            ))}
          </div>

          {info?.notes.map((n, i) => (
            <p key={i} className="mb-2 text-[11px] leading-relaxed text-white/65">
              {n}
            </p>
          ))}
          <p className="mt-1 rounded-md border border-amber-300/15 bg-amber-300/5 p-2 text-[10px] leading-snug text-amber-100/60">
            Map scale: sizes & distances compressed for visibility. Orbital periods, eccentricities, inclinations, speeds & masses are REAL (J2000 elements). Time controls run the actual simulation.
          </p>
        </div>
      )}

      {/* bottom controls */}
      <div className={`absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-1.5 px-3 pb-2 sm:gap-2 sm:pb-4 ${mode === "orbit" ? "" : "hidden"}`}>
        <div className="flex w-full max-w-full justify-start gap-1.5 overflow-x-auto pb-0.5 sm:justify-center [&::-webkit-scrollbar]:hidden">
          {FOCUS_BTNS.map((g) => (
            <Chip
              key={g.id}
              active={activeGroup === g.id || focus === g.id}
              color={g.color}
              onClick={() => setFocus(g.items ? g.items[0].id : g.id)}
            >
              {g.label}
            </Chip>
          ))}
        </div>
        {groupItems && (
          <div className="flex w-full max-w-full justify-start gap-1.5 overflow-x-auto pb-0.5 sm:justify-center [&::-webkit-scrollbar]:hidden">
            {groupItems.map((i) => (
              <Chip key={i.id} active={focus === i.id} color={i.color} onClick={() => setFocus(i.id)}>
                {i.label}
              </Chip>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 backdrop-blur-md">
          <button
            onClick={() => setPaused((p) => !p)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-300/40 bg-cyan-400/10 text-sm text-cyan-100 hover:bg-cyan-400/20"
            aria-label={paused ? "Play" : "Pause"}
          >
            {paused ? "▶" : "❚❚"}
          </button>
          <div className="flex items-center gap-1">
            {SPEEDS.map((s) => (
              <button
                key={s.v}
                onClick={() => {
                  setSpeed(s.v);
                  setPaused(false);
                }}
                className={`rounded-md px-2 py-1.5 font-mono text-[11px] ${
                  speed === s.v && !paused ? "bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/60" : "text-white/55 hover:bg-white/10"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className="hidden text-[10px] uppercase tracking-wider text-white/35 sm:inline">days / sec</span>
        </div>
      </div>

      {/* loading */}
      {mode === "orbit" && !ready && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black">
          <div className="mb-4 h-12 w-12 animate-spin rounded-full border-2 border-cyan-300/20 border-t-cyan-300" />
          <div className="text-sm font-bold tracking-[0.35em]">ZETA·LEGACY</div>
          <div className="mt-2 text-[10px] uppercase tracking-[0.3em] text-cyan-200/60">Initialising solar system…</div>
        </div>
      )}
    </div>
  );
}
