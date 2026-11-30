import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import dayUrl from "@/assets/earth_day.jpg";
import nightUrl from "@/assets/earth_night.jpg";
import specUrl from "@/assets/earth_spec.jpg";
import cloudUrl from "@/assets/earth_clouds.jpg";
import moonUrl from "@/assets/moon.jpg";
import jupiterTex from "@/assets/tex_jupiter.jpg";
import saturnTex from "@/assets/tex_saturn.jpg";
import saturnRingTex from "@/assets/tex_saturnring.png";
import marsTex from "@/assets/tex_mars.jpg";
import mercuryTex from "@/assets/tex_mercury.jpg";
import uranusTex from "@/assets/tex_uranus.jpg";
import venusTex from "@/assets/tex_venus.jpg";
import neptuneTex from "@/assets/tex_neptune.jpg";
import plutoTex from "@/assets/tex_pluto.jpg";
import {
  AU_UNITS,
  EARTH_R,
  EARTH_TILT,
  GM_EARTH,
  GM_MOON,
  GM_SUN,
  MOONS,
  MOON_A,
  MOON_R,
  PLANETS,
  SUN_R,
  TAU,
  getTelemetry,
  keplerPos,
  orbitPoints,
  stepSim,
  type PlanetDef,
  type SimState,
  type Telemetry,
  type V3,
} from "./solarSystem";

export type Quality = "low" | "med" | "high";
export type FocusId = string;
export interface Toggles {
  orbits: boolean;
  labels: boolean;
  swarm: boolean;
  energy: boolean;
  zones: boolean;
  belt: boolean;
}

interface Props {
  quality: Quality;
  focus: FocusId;
  speed: number; // days per real second
  paused: boolean;
  toggles: Toggles;
  sim: SimState;
  onTelemetry: (t: Telemetry) => void;
  onFocus: (f: FocusId) => void;
  onReady: () => void;
}

const QUALITY = {
  low: { seg: 40, sunSeg: 32, pseg: 24, stars: 3200, bright: 130, swarm: 520, planes: 12, rings: 2, stations: 4, scan: false, tube: 110, belt: 1100, kuiper: 600, orbitSeg: 128, oct: 3, pr: 1, aa: false, clouds: false, std: false, bloom: false, bloomStr: 0 },
  med: { seg: 64, sunSeg: 48, pseg: 40, stars: 7000, bright: 360, swarm: 1400, planes: 16, rings: 3, stations: 6, scan: true, tube: 160, belt: 2400, kuiper: 1500, orbitSeg: 200, oct: 4, pr: 1.5, aa: true, clouds: true, std: true, bloom: true, bloomStr: 0.45 },
  high: { seg: 96, sunSeg: 64, pseg: 64, stars: 13000, bright: 700, swarm: 3200, planes: 20, rings: 4, stations: 8, scan: true, tube: 220, belt: 4400, kuiper: 3000, orbitSeg: 256, oct: 5, pr: 2, aa: true, clouds: true, std: true, bloom: true, bloomStr: 0.6 },
} as const;

const FOCUS_SPECIAL: Record<string, { dist: number; min: number }> = {
  overview: { dist: 30000, min: 6000 },
  sun: { dist: 95, min: 32 },
  swarm: { dist: 150, min: 45 },
  earth: { dist: 7.5, min: 2.6 },
  earthmoon: { dist: 48, min: 10 },
  moon: { dist: 2.4, min: 0.85 },
  belt: { dist: 1500, min: 220 },
};

function cfgFor(id: FocusId): { dist: number; min: number } {
  if (FOCUS_SPECIAL[id]) return FOCUS_SPECIAL[id];
  const p = PLANETS.find((x) => x.id === id);
  if (p) return { dist: Math.max(p.radius * 8, 3.2), min: Math.max(p.radius * 1.5, 0.35) };
  const m = MOONS.find((x) => x.id === id);
  if (m) return { dist: Math.max(m.radius * 9, 1.4), min: Math.max(m.radius * 2, 0.4) };
  return FOCUS_SPECIAL.overview;
}

/* ---------------------------------- shaders --------------------------------- */

const NOISE_GLSL = /* glsl */ `
float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<OCT;i++){ s+=a*noise(p); p=p*2.03+vec3(1.7); a*=.5;} return s; }
`;

const SUN_VERT = /* glsl */ `
varying vec3 vPos; varying vec3 vN;
void main(){ vPos=position; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
`;
const SUN_FRAG = /* glsl */ `
uniform float uTime; varying vec3 vPos; varying vec3 vN;
${NOISE_GLSL}
void main(){
  vec3 p = normalize(vPos);
  float n  = fbm(p*4.0 + vec3(0.0, uTime*0.035, 0.0));
  float n2 = fbm(p*11.0 - vec3(uTime*0.06) + n*2.0);
  float t = clamp(n*0.75 + n2*0.55, 0.0, 1.0);
  vec3 c1 = vec3(0.80,0.20,0.02), c2 = vec3(1.0,0.58,0.09), c3 = vec3(1.0,0.93,0.62);
  vec3 col = mix(c1,c2,smoothstep(0.25,0.6,t));
  col = mix(col,c3,smoothstep(0.55,0.98,t));
  float spot = smoothstep(0.64,0.72, fbm(p*3.2+vec3(7.0)+uTime*0.01));
  col *= 1.0 - 0.6*spot*(1.0-smoothstep(0.1,0.55,abs(p.y)));
  float mu = clamp(dot(vN, vec3(0.0,0.0,1.0)),0.0,1.0);
  col *= 0.5 + 0.85*pow(mu,0.55);
  gl_FragColor = vec4(col*1.15, 1.0);
}
`;

const EARTH_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vNW; varying vec3 vPW;
void main(){ vUv=uv; vNW=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.0); vPW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }
`;
const EARTH_FRAG = /* glsl */ `
uniform sampler2D dayMap, nightMap, specMap, cloudMap; uniform vec3 uSun; uniform float uCloudMix;
varying vec2 vUv; varying vec3 vNW; varying vec3 vPW;
void main(){
  vec3 N=normalize(vNW); vec3 L=normalize(uSun-vPW); vec3 V=normalize(cameraPosition-vPW);
  float ndl=dot(N,L);
  vec3 day=texture2D(dayMap,vUv).rgb; vec3 night=texture2D(nightMap,vUv).rgb;
  float ocean=texture2D(specMap,vUv).r; float cl=texture2D(cloudMap,vUv).r;
  float lit=smoothstep(-0.07,0.2,ndl);
  vec3 dayCol=day*(0.02+1.02*max(ndl,0.0));
  vec3 H=normalize(L+V);
  dayCol += vec3(1.0,0.95,0.85)*pow(max(dot(N,H),0.0),80.0)*ocean*0.9*step(0.0,ndl);
  vec3 nightCol = night*vec3(1.15,0.95,0.7) + day*0.004;
  vec3 col = mix(nightCol, dayCol, lit);
  if(uCloudMix>0.5){ col = mix(col, vec3(0.02+max(ndl,0.0)*1.0), clamp(cl*1.5,0.0,1.0)*0.85); }
  float fres = pow(1.0-max(dot(N,V),0.0),3.0);
  col += vec3(0.22,0.52,1.0)*fres*smoothstep(-0.35,0.35,ndl)*0.6;
  col += vec3(1.0,0.45,0.15)*exp(-pow(ndl/0.12,2.0))*fres*0.7;
  gl_FragColor=vec4(col,1.0);
}
`;
const CLOUD_FRAG = /* glsl */ `
uniform sampler2D cloudMap; uniform vec3 uSun; uniform float uOffset;
varying vec2 vUv; varying vec3 vNW; varying vec3 vPW;
void main(){
  vec3 N=normalize(vNW); vec3 L=normalize(uSun-vPW);
  float ndl=dot(N,L);
  float cl=texture2D(cloudMap,vUv+vec2(uOffset,0.0)).r;
  float light=0.02+1.05*smoothstep(-0.12,0.35,ndl);
  gl_FragColor=vec4(vec3(light), clamp(cl*1.6,0.0,1.0)*0.85*(0.12+0.88*smoothstep(-0.2,0.15,ndl)));
}
`;
const ATMO_VERT = /* glsl */ `
varying vec3 vNV; varying vec3 vNW; varying vec3 vPW;
void main(){ vNV=normalize(normalMatrix*normal); vNW=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.0); vPW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }
`;
const ATMO_FRAG = /* glsl */ `
uniform vec3 uSun; varying vec3 vNV; varying vec3 vNW; varying vec3 vPW;
void main(){
  float i=pow(max(0.64-dot(vNV,vec3(0.0,0.0,1.0)),0.0),3.2);
  float m=smoothstep(-0.45,0.5,dot(normalize(vNW),normalize(uSun-vPW)));
  gl_FragColor=vec4(vec3(0.28,0.58,1.0)*i*m*0.75, 1.0);
}
`;

/* --- Helios array --- */
const PANEL_VERT = /* glsl */ `
attribute vec3 aAxis; attribute vec4 aOrbit; attribute float aSeed; uniform float uDays;
varying vec2 vLocal; varying float vSeed; varying vec3 vW; varying vec3 vNr;
void main(){
  vec3 axis=normalize(aAxis);
  vec3 ref = abs(axis.y)<0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0);
  vec3 u=normalize(cross(axis,ref)); vec3 v=cross(axis,u);
  float ang=aOrbit.x+uDays*aOrbit.z;
  vec3 radial=u*cos(ang)+v*sin(ang);
  vec3 tang=cross(axis,radial);
  vec3 p=radial*aOrbit.y + (tang*position.x + axis*position.y + radial*position.z)*aOrbit.w;
  vLocal=position.xy*2.0; vSeed=aSeed; vW=p; vNr=radial;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
}
`;
const PANEL_FRAG = /* glsl */ `
uniform float uTime; varying vec2 vLocal; varying float vSeed; varying vec3 vW; varying vec3 vNr;
void main(){
  vec3 N=normalize(vNr)*(gl_FrontFacing?1.0:-1.0);
  vec3 L=normalize(-vW);
  vec3 V=normalize(cameraPosition-vW);
  float ndl=dot(N,L);
  float border=max(abs(vLocal.x),max(abs(vLocal.x*0.5+vLocal.y*0.866),abs(vLocal.x*0.5-vLocal.y*0.866)));
  float edge=smoothstep(0.80,0.97,border);
  float grid=step(0.10,abs(fract(vLocal.x*2.5)-0.5))+step(0.10,abs(fract(vLocal.y*2.5)-0.5));
  vec3 col;
  if(gl_FrontFacing){
    vec3 cell=vec3(0.015,0.045,0.10)*(0.65+0.35*vSeed);
    col=cell*(0.5+0.5*grid);
    col*=0.45+0.35*abs(ndl);
    float fres=pow(1.0-max(dot(N,V),0.0),3.0);
    col+=vec3(0.10,0.34,0.55)*fres*0.6;
  } else {
    float foil=0.5+0.5*sin(vLocal.x*6.0+vLocal.y*6.0+vSeed*9.0);
    col=vec3(0.62,0.44,0.14)*(0.7+0.3*foil);
    col*=0.55+0.75*max(ndl,0.0);
    vec3 R=reflect(-L,N);
    col+=vec3(1.0,0.85,0.55)*pow(max(dot(R,V),0.0),24.0)*0.8;
  }
  float blink=0.6+0.4*sin(uTime*2.2+vSeed*43.0);
  col+=vec3(0.16,0.72,1.0)*edge*(0.55+0.45*blink);
  float core=smoothstep(0.18,0.05,length(vLocal));
  col+=vec3(0.35,0.9,1.0)*core*blink*0.8;
  gl_FragColor=vec4(col,1.0);
}
`;

const HRING_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }
`;
const HRING_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uCyan; uniform vec3 uGold;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 base=vec3(0.055,0.075,0.13);
  float seg=fract(vUv.x*160.0);
  base*=0.8+0.45*step(0.42,seg);
  float f1=fract(vUv.x*22.0-uTime*0.5);
  float p1=smoothstep(0.0,0.10,f1)*smoothstep(0.28,0.10,f1);
  float f2=fract(vUv.x*15.0+uTime*0.32);
  float p2=smoothstep(0.0,0.08,f2)*smoothstep(0.22,0.08,f2);
  vec3 col=base+uCyan*p1*1.7+uGold*p2*1.0;
  float rim=pow(1.0-abs(vUv.y-0.5)*2.0,4.0);
  col+=uCyan*rim*0.3;
  vec3 V=normalize(cameraPosition-vW);
  float fres=pow(1.0-abs(dot(normalize(vN),V)),3.0);
  col+=uCyan*fres*0.35+uGold*fres*0.08;
  gl_FragColor=vec4(col,1.0);
}
`;

const SCAN_VERT = /* glsl */ `
varying vec2 vP;
void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
`;
const SCAN_FRAG = /* glsl */ `
uniform float uTime; varying vec2 vP;
void main(){
  float r=length(vP); float a=atan(vP.y,vP.x);
  float band=smoothstep(0.55,0.95,sin(a*9.0-uTime*0.7));
  float edge=smoothstep(50.5,51.4,r)*smoothstep(53.0,52.1,r);
  float alpha=band*edge*0.4;
  gl_FragColor=vec4(vec3(0.25,0.8,1.0)*alpha,alpha);
}
`;

/* --- planets --- */
const PLANET_VERT = /* glsl */ `
varying vec3 vP; varying vec3 vNW; varying vec3 vPW; varying vec2 vUv;
void main(){
  vP=normalize(position);
  vUv=uv;
  vNW=normalize(mat3(modelMatrix)*normal);
  vec4 wp=modelMatrix*vec4(position,1.0); vPW=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}
`;
const PLANET_FRAG = /* glsl */ `
uniform vec3 uSun; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
uniform float uSeed; uniform float uKind; uniform float uSpot; uniform float uCaps; uniform float uSwirl;
uniform vec3 uRim; uniform float uLimb; uniform float uGloss;
uniform sampler2D uMap; uniform float uUseMap; uniform float uFlux;
varying vec3 vP; varying vec3 vNW; varying vec3 vPW; varying vec2 vUv;
${NOISE_GLSL}
void main(){
  vec3 p = normalize(vP);
  float lat = asin(clamp(p.y,-1.0,1.0));
  float lon = atan(p.z, p.x);
  vec3 N = normalize(vNW);
  vec3 L = normalize(uSun - vPW);
  vec3 V = normalize(cameraPosition - vPW);
  float ndl = dot(N,L);
  float ndv = max(dot(N,V),0.0);
  vec3 col;
  if(uUseMap > 0.5){
    // real NASA texture map with a subtle saturation lift
    vec3 tc = texture2D(uMap, vUv).rgb;
    float g = dot(tc, vec3(0.299,0.587,0.114));
    col = mix(vec3(g), tc, 1.12);
  } else if(uKind < 0.5){ // rocky
    float m = fbm(p*5.0 + uSeed*7.0);
    col = mix(uA, uB, smoothstep(0.3, 0.72, m));
    col = mix(col, uC, smoothstep(0.62, 0.88, fbm(p*9.0 + uSeed*13.0))*0.65);
    float crat = smoothstep(0.68, 0.94, noise(p*14.0 + uSeed));
    col *= 1.0 - crat*0.4;
    float maria = smoothstep(0.55, 0.8, fbm(p*2.2 + uSeed*3.0));
    col = mix(col, uB*0.72, maria*0.5);
  } else if(uKind < 1.5){ // gas giant — zonal jets + turbulence (domain-warped)
    float q1 = fbm(p*3.0 + vec3(0.0, uTime*0.004, 0.0) + uSeed);
    float q2 = fbm(p*6.5 - q1*1.5 + uSeed*2.0);
    float streak = fbm(vec3(p.x*2.0, p.y*55.0, p.z*2.0) + q1*0.7);
    float band  = sin(lat*24.0 + q1*3.2 + q2*1.4);
    float band2 = sin(lat*46.0 - q2*1.8 + streak*0.8);
    col = mix(uA, uB, clamp(0.5+0.55*band, 0.0, 1.0));
    col = mix(col, uC, clamp(0.5+0.5*band2, 0.0, 1.0)*0.5);
    col = mix(col, uB*0.82, streak*0.28);
    float hood = smoothstep(0.7, 1.0, abs(p.y));
    col = mix(col, uB*0.88, hood*0.45);
  } else if(uKind < 2.5){ // ice giant
    float q = fbm(p*3.5 + uSeed + vec3(0.0, uTime*0.003, 0.0));
    float band = sin(lat*13.0 + q*2.2);
    col = mix(uA, uB, 0.5+0.42*band);
    col = mix(col, uC, smoothstep(0.55, 0.9, fbm(p*6.0 + uSeed*3.0))*0.35);
    col = mix(col, uC*1.05, smoothstep(0.8, 1.0, abs(p.y))*0.3);
  } else { // dwarf
    float m = fbm(p*4.0 + uSeed*5.0);
    col = mix(uA, uB, m);
    col = mix(col, uC, smoothstep(0.5, 0.78, fbm(p*7.0 - uSeed))*0.75);
  }
  if(uUseMap < 0.5 && uSwirl > 0.5){ // venus cloud deck
    float sw = fbm(p*3.0 + vec3(uTime*0.008, 0.0, 0.0) + fbm(p*4.0)*1.6);
    col = mix(uA*0.7, uC, 0.25+0.75*sw);
  }
  if(uUseMap < 0.5 && uSpot > 0.5){ // great red spot with turbulent swirl + halo ring
    vec2 sp = vec2(1.9, -0.38);
    vec2 d = vec2(atan(sin(lon-sp.x), cos(lon-sp.x))*cos(lat), lat-sp.y);
    float r = length(d*vec2(1.0, 2.3));
    float s = smoothstep(0.32, 0.15, r);
    float sw = fbm(vec3(d*9.0, uSeed*2.0));
    col = mix(col, vec3(0.80,0.25,0.11), s*(0.75+0.25*sw));
    float ring = smoothstep(0.32,0.26,r) - smoothstep(0.2,0.14,r);
    col += vec3(0.95,0.6,0.3)*ring*0.5;
  }
  if(uUseMap < 0.5 && uCaps > 0.5){ // polar ice caps
    float cap = smoothstep(0.72, 0.9, abs(p.y) + fbm(p*6.0)*0.08);
    col = mix(col, vec3(0.95,0.96,0.98), cap);
  }
  // Elite-style lighting: near-Lambert sun, near-zero ambient, disciplined rim
  float wrap = 0.08;
  float diff = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 lit = col * (0.012 + 1.15*diff*uFlux);
  // specular sheen (icy / thick-atmo worlds)
  vec3 R = reflect(-L, N);
  lit += vec3(1.0,0.96,0.9) * pow(max(dot(R,V),0.0), 42.0) * uGloss * diff * uFlux;
  // limb darkening (gas/ice spheres read round & deep)
  lit *= mix(1.0, 0.62 + 0.38*ndv, uLimb);
  // atmospheric rim glow — subtle, day-side dominant (research: rim 0.04-0.15 range)
  float fres = pow(1.0-ndv, 2.4);
  lit += uRim * fres * mix(0.05, 0.35, diff) * mix(0.45, 1.0, uFlux);
  gl_FragColor = vec4(lit, 1.0);
}
`;

const SATRING_VERT = /* glsl */ `
varying vec2 vP; varying vec3 vNW; varying vec3 vPW;
void main(){ vP=position.xy; vNW=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.0); vPW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }
`;
const SATRING_TEX_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vNW; varying vec3 vPW;
void main(){ vUv=uv; vNW=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.0); vPW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }
`;
const SATRING_TEX_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uSun; uniform float uAlpha;
varying vec2 vUv; varying vec3 vNW; varying vec3 vPW;
void main(){
  vec4 tc = texture2D(uMap, vUv);
  vec3 N = normalize(vNW);
  vec3 L = normalize(uSun - vPW);
  float bright = 0.3 + 0.95*abs(dot(N,L));
  vec3 col = tc.rgb * bright * 1.2;
  gl_FragColor = vec4(col, tc.a * uAlpha);
}
`;
const SATRING_FRAG = /* glsl */ `
uniform vec3 uSun; uniform float uInner; uniform float uOuter; uniform float uSeed; uniform float uAlpha; uniform vec3 uTint;
varying vec2 vP; varying vec3 vNW; varying vec3 vPW;
${NOISE_GLSL}
void main(){
  float r = length(vP);
  float f = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
  float n1 = noise(vec3(f*90.0, uSeed, 1.0));
  float n2 = noise(vec3(f*24.0, uSeed+3.0, 2.0));
  float n3 = noise(vec3(f*210.0, uSeed+7.0, 3.0));
  float bands = 0.3 + 0.5*n1 + 0.35*n2 + 0.2*n3;
  float gap = smoothstep(0.016, 0.0, abs(f - 0.66)) + 0.55*smoothstep(0.007, 0.0, abs(f - 0.4));
  float edge = smoothstep(0.0, 0.045, f) * smoothstep(1.0, 0.93, f);
  float alpha = clamp(bands * (1.0 - gap) * edge * uAlpha, 0.0, 1.0);
  vec3 N = normalize(vNW);
  vec3 L = normalize(uSun - vPW);
  float bright = 0.4 + 0.85*abs(dot(N, L));
  vec3 tint = mix(uTint*vec3(1.08,1.02,0.9), uTint*vec3(0.92,0.97,1.06), f);
  vec3 col = tint * (0.45 + 0.85*bands) * bright;
  gl_FragColor = vec4(col, alpha);
}
`;

/* --- stars --- */
const STAR_VERT = /* glsl */ `
attribute float aSize; attribute vec3 aCol;
uniform float uPx;
varying vec3 vCol;
void main(){
  vCol = aCol;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPx;
}
`;
const STAR_FRAG = /* glsl */ `
varying vec3 vCol;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.12, d);
  gl_FragColor = vec4(vCol, a);
}
`;
const BSTAR_VERT = /* glsl */ `
attribute float aSize; attribute vec3 aCol; attribute float aPhase;
uniform float uTime; uniform float uPx;
varying vec3 vCol; varying float vTw;
void main(){
  vCol = aCol;
  vTw = 0.72 + 0.28*sin(uTime*(1.1 + fract(aPhase*0.37)*1.9) + aPhase*7.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPx * (0.85 + 0.3*vTw);
}
`;
const BSTAR_FRAG = /* glsl */ `
varying vec3 vCol; varying float vTw;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float core = smoothstep(0.5, 0.02, d);
  float glow = smoothstep(0.5, 0.18, d)*0.55;
  gl_FragColor = vec4(vCol*(0.75+0.5*vTw), (core+glow)*vTw);
}
`;

/* --- belts --- */
const BELT_VERT = /* glsl */ `
attribute vec4 aOrbit; attribute float aSeed;
uniform float uDays; uniform float uPx;
varying float vSeed;
void main(){
  float ang = aOrbit.x + uDays*aOrbit.z;
  float y = aOrbit.w * sin(ang + aSeed*6.28318);
  vec3 p = vec3(cos(ang)*aOrbit.y, y, -sin(ang)*aOrbit.y);
  vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uPx;
}
`;
const BELT_FRAG = /* glsl */ `
uniform vec3 uTintA; uniform vec3 uTintB;
varying float vSeed;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.18, d);
  vec3 col = mix(uTintA, uTintB, vSeed);
  gl_FragColor = vec4(col*1.05, a);
}
`;

/* --------------------------------- helpers ---------------------------------- */

function radialTexture(stops: [number, string][]) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function latLon(lat: number, lon: number, r: number) {
  const phi = ((lon + 180) / 360) * TAU;
  const th = ((90 - lat) / 180) * Math.PI;
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th)).multiplyScalar(r);
}

function circlePts(r: number, n = 128) {
  const a: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    a.push(Math.cos(t) * r, 0, Math.sin(t) * r);
  }
  return a;
}

/* real NASA-derived equirectangular maps (Solar System Scope CC-BY set) */
const PLANET_TEX: Record<string, string> = {
  mercury: mercuryTex,
  venus: venusTex,
  mars: marsTex,
  jupiter: jupiterTex,
  saturn: saturnTex,
  uranus: uranusTex,
  neptune: neptuneTex,
  pluto: plutoTex,
};

/* -------------------------------- component --------------------------------- */

export default function SolarScene(props: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const mount = mountRef.current!;
    const labelHost = labelsRef.current!;
    const q = QUALITY[props.quality];
    let disposed = false;

    const renderer = new THREE.WebGLRenderer({ antialias: q.aa, powerPreference: "high-performance" });
    let pr = Math.min(window.devicePixelRatio || 1, q.pr);
    renderer.setPixelRatio(pr);
    renderer.setClearColor(0x000004);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    mount.insertBefore(renderer.domElement, mount.firstChild);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400000);

    /* ---- post-processing bloom (PC-style glow) ---- */
    let composer: EffectComposer | null = null;
    if (q.bloom) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), q.bloomStr, 0.4, 0.9));
      composer.addPass(new OutputPass());
    }
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.7;
    controls.zoomSpeed = 0.9;
    controls.maxDistance = 90000;

    let W = 1;
    let Hh = 1;
    const resize = () => {
      W = mount.clientWidth || 1;
      Hh = mount.clientHeight || 1;
      renderer.setSize(W, Hh);
      camera.aspect = W / Hh;
      camera.updateProjectionMatrix();
      composer?.setSize(W, Hh);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    /* ---- textures ---- */
    const manager = new THREE.LoadingManager(() => {
      if (!disposed) propsRef.current.onReady();
    });
    const loader = new THREE.TextureLoader(manager);
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), q.std ? 8 : 2);
    const tex = (url: string, srgb = false) => {
      const t = loader.load(url);
      t.anisotropy = maxAniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const dayMap = tex(dayUrl);
    const nightMap = tex(nightUrl);
    const specMap = tex(specUrl);
    const cloudMap = tex(cloudUrl);
    const moonMap = tex(moonUrl, true);

    /* ---- lights ---- */
    scene.add(new THREE.AmbientLight(0x8fa4d0, 0.04));
    const sunLight = new THREE.PointLight(0xfff1dc, 2.6, 0, 0);
    scene.add(sunLight);
    const uSun = { value: new THREE.Vector3(0, 0, 0) };

    /* ---- stars + nebula + milky way (follow camera so there is no parallax) ---- */
    const sky = new THREE.Group();
    scene.add(sky);
    const bstarU = { uTime: { value: 0 }, uPx: { value: pr } };
    {
      const tilt = new THREE.Euler(1.05, 0.4, 0);
      const v = new THREE.Vector3();
      // spectral palette: blue-white, white, yellow, orange, red
      const SPECTRA: [number, number, number][] = [
        [0.68, 0.78, 1.0],
        [0.92, 0.94, 1.0],
        [1.0, 0.97, 0.88],
        [1.0, 0.85, 0.62],
        [1.0, 0.68, 0.5],
      ];
      const pickSpectrum = () => {
        const r = Math.random();
        return SPECTRA[r < 0.18 ? 0 : r < 0.5 ? 1 : r < 0.75 ? 2 : r < 0.92 ? 3 : 4];
      };

      // ---- base layer: dense field incl. Milky Way band ----
      const n = q.stars;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const size = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        while (v.lengthSq() > 1 || v.lengthSq() < 0.01) v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        v.normalize();
        const inBand = i < n * 0.42;
        if (inBand) {
          // milky way band: squashed gaussian spread around a great circle
          v.y *= 0.06 + Math.random() * 0.1;
          v.normalize().applyEuler(tilt);
        }
        v.multiplyScalar(6000);
        pos.set([v.x, v.y, v.z], i * 3);
        const sp = pickSpectrum();
        const b = (inBand ? 0.24 : 0.34) + Math.pow(Math.random(), 2.6) * (inBand ? 0.6 : 0.85);
        col.set([b * sp[0], b * sp[1], b * sp[2]], i * 3);
        size[i] = (Math.random() < 0.08 ? 3.0 : Math.random() < 0.3 ? 2.2 : 1.5) * (pr > 1.2 ? 1.15 : 1.0);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      sg.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
      sg.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
      const starU = { uPx: { value: pr } };
      const stars = new THREE.Points(
        sg,
        new THREE.ShaderMaterial({ uniforms: starU, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false })
      );
      stars.frustumCulled = false;
      sky.add(stars);

      // ---- bright layer: big glowing twinkling stars ----
      const nb = q.bright;
      const bpos = new Float32Array(nb * 3);
      const bcol = new Float32Array(nb * 3);
      const bsize = new Float32Array(nb);
      const bphase = new Float32Array(nb);
      for (let i = 0; i < nb; i++) {
        v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        while (v.lengthSq() > 1 || v.lengthSq() < 0.01) v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        v.normalize().multiplyScalar(6000);
        bpos.set([v.x, v.y, v.z], i * 3);
        const sp = pickSpectrum();
        const b = 0.72 + Math.random() * 0.55;
        bcol.set([b * sp[0], b * sp[1], b * sp[2]], i * 3);
        bsize[i] = 5 + Math.random() * 9;
        bphase[i] = Math.random() * 100;
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute("position", new THREE.BufferAttribute(bpos, 3));
      bg.setAttribute("aCol", new THREE.BufferAttribute(bcol, 3));
      bg.setAttribute("aSize", new THREE.BufferAttribute(bsize, 1));
      bg.setAttribute("aPhase", new THREE.BufferAttribute(bphase, 1));
      const brightStars = new THREE.Points(
        bg,
        new THREE.ShaderMaterial({ uniforms: bstarU, vertexShader: BSTAR_VERT, fragmentShader: BSTAR_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      brightStars.frustumCulled = false;
      sky.add(brightStars);

      const neb = radialTexture([
        [0, "rgba(255,255,255,0.9)"],
        [0.4, "rgba(255,255,255,0.25)"],
        [1, "rgba(255,255,255,0)"],
      ]);
      // milky way glow sprites along the band
      const mwCols = [0x8a9cff, 0xc99a78, 0x6ab8ff, 0xa77ac9];
      mwCols.forEach((c, i) => {
        const m = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: neb, color: c, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
        );
        const a = (i / mwCols.length) * TAU + 0.7;
        const d = new THREE.Vector3(Math.cos(a), 0.02, Math.sin(a)).applyEuler(tilt).multiplyScalar(5400);
        m.position.copy(d);
        m.scale.setScalar(4200 + Math.random() * 1600);
        sky.add(m);
      });
      const nebCols = [0x2a3cff, 0x7a2cff, 0x1a8cff, 0xff4a7a, 0x2affd0];
      nebCols.forEach((c, i) => {
        const m = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: neb, color: c, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
        );
        const d = new THREE.Vector3(Math.cos(i * 1.7), (Math.random() - 0.5) * 0.35, Math.sin(i * 1.7)).normalize().applyEuler(tilt).multiplyScalar(5200);
        m.position.copy(d);
        m.scale.setScalar(3200 + Math.random() * 1800);
        sky.add(m);
      });
    }

    /* ---- Sun ---- */
    const sunMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: SUN_VERT,
      fragmentShader: `#define OCT ${q.oct}\n${SUN_FRAG}`,
    });
    const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, q.sunSeg, q.sunSeg), sunMat);
    scene.add(sun);
    const glowTex = radialTexture([
      [0, "rgba(255,230,160,1)"],
      [0.36, "rgba(255,170,70,0.95)"],
      [0.46, "rgba(255,120,30,0.45)"],
      [0.7, "rgba(255,90,10,0.1)"],
      [1, "rgba(255,60,0,0)"],
    ]);
    const glow1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.85 }));
    glow1.scale.setScalar(SUN_R * 5.2);
    const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.2, color: 0xffb060 }));
    glow2.scale.setScalar(SUN_R * 12);
    scene.add(glow1, glow2);

    /* ---- Helios Array (2057 Dyson swarm: collector rings + panels + relay stations) ---- */
    const swarmGroup = new THREE.Group();
    scene.add(swarmGroup);
    const swarmUniforms = { uDays: { value: 0 }, uTime: { value: 0 } };
    const ringUniforms = { uTime: { value: 0 }, uCyan: { value: new THREE.Color(0x53d6ff) }, uGold: { value: new THREE.Color(0xffcf6e) } };
    const stationGlows: THREE.SpriteMaterial[] = [];
    let stationGroup: THREE.Group;
    let txGroup: THREE.Group;
    let txTip: THREE.Mesh;
    let coreGlowTex: THREE.CanvasTexture | null = null;
    const RING_DEFS = [
      { t: 0.12, p: 0.0, r: 33.5 },
      { t: 0.42, p: 2.1, r: 39.5 },
      { t: 0.72, p: 4.2, r: 45.5 },
      { t: 1.02, p: 1.05, r: 51.5 },
    ];
    {
      const planes = q.planes;
      const per = Math.floor(q.swarm / planes);
      const count = per * planes;
      const base = new THREE.CircleGeometry(0.5, 6);
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.setAttribute("position", base.getAttribute("position"));
      g.instanceCount = count;
      const aAxis = new Float32Array(count * 3);
      const aOrbit = new Float32Array(count * 4);
      const aSeed = new Float32Array(count);
      const rails: number[] = [];
      let k = 0;
      for (let p = 0; p < planes; p++) {
        const th = (0.15 + (p / planes) * 1.25) * (p % 2 ? 1 : -1) * 0.75 + (p % 3) * 0.05;
        const ph = p * 2.399963;
        const axis = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)).normalize();
        const radius = 36 + (p % 3) * 6.0;
        const omega = Math.sqrt(GM_SUN / radius ** 3);
        const ref = Math.abs(axis.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        const u = new THREE.Vector3().crossVectors(axis, ref).normalize();
        const v = new THREE.Vector3().crossVectors(axis, u);
        const seg = 96;
        for (let s = 0; s < seg; s++) {
          const a0 = (s / seg) * TAU;
          const a1 = ((s + 1) / seg) * TAU;
          rails.push(
            (u.x * Math.cos(a0) + v.x * Math.sin(a0)) * radius, (u.y * Math.cos(a0) + v.y * Math.sin(a0)) * radius, (u.z * Math.cos(a0) + v.z * Math.sin(a0)) * radius,
            (u.x * Math.cos(a1) + v.x * Math.sin(a1)) * radius, (u.y * Math.cos(a1) + v.y * Math.sin(a1)) * radius, (u.z * Math.cos(a1) + v.z * Math.sin(a1)) * radius
          );
        }
        for (let i = 0; i < per; i++, k++) {
          aAxis.set([axis.x, axis.y, axis.z], k * 3);
          aOrbit.set([(i / per) * TAU + (Math.random() - 0.5) * 0.08, radius + (Math.random() - 0.5) * 0.8, omega, 1.5 + Math.random() * 1.3], k * 4);
          aSeed[k] = Math.random();
        }
      }
      g.setAttribute("aAxis", new THREE.InstancedBufferAttribute(aAxis, 3));
      g.setAttribute("aOrbit", new THREE.InstancedBufferAttribute(aOrbit, 4));
      g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(aSeed, 1));
      const mesh = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({ uniforms: swarmUniforms, vertexShader: PANEL_VERT, fragmentShader: PANEL_FRAG, side: THREE.DoubleSide })
      );
      mesh.frustumCulled = false;
      swarmGroup.add(mesh);
      const rg = new THREE.BufferGeometry();
      rg.setAttribute("position", new THREE.Float32BufferAttribute(rails, 3));
      const railLines = new THREE.LineSegments(
        rg,
        new THREE.LineBasicMaterial({ color: 0x3fa9ff, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      railLines.name = "rails";
      swarmGroup.add(railLines);

      const ringMat = new THREE.ShaderMaterial({ uniforms: ringUniforms, vertexShader: HRING_VERT, fragmentShader: HRING_FRAG });
      for (let i = 0; i < q.rings; i++) {
        const d = RING_DEFS[i];
        const axis = new THREE.Vector3(Math.sin(d.t) * Math.cos(d.p), Math.cos(d.t), Math.sin(d.t) * Math.sin(d.p)).normalize();
        const geo = new THREE.TorusGeometry(d.r, 0.34, 8, q.tube);
        const m = new THREE.Mesh(geo, ringMat);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
        swarmGroup.add(m);
      }

      const axis0 = new THREE.Vector3(Math.sin(RING_DEFS[0].t) * Math.cos(RING_DEFS[0].p), Math.cos(RING_DEFS[0].t), Math.sin(RING_DEFS[0].t) * Math.sin(RING_DEFS[0].p)).normalize();
      stationGroup = new THREE.Group();
      stationGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis0);
      swarmGroup.add(stationGroup);
      const stationR = RING_DEFS[0].r;
      const coreGeo = new THREE.OctahedronGeometry(1.05, 0);
      const haloGeo = new THREE.TorusGeometry(2.0, 0.12, 6, 40);
      const coreMat = q.std
        ? new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x2a6a8f, emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.3 })
        : new THREE.MeshBasicMaterial({ color: 0xbfe8ff });
      const haloMat = q.std
        ? new THREE.MeshStandardMaterial({ color: 0x223648, metalness: 0.8, roughness: 0.4 })
        : new THREE.MeshBasicMaterial({ color: 0x16283a });
      coreGlowTex = radialTexture([
        [0, "rgba(255,255,255,1)"],
        [0.3, "rgba(160,235,255,0.85)"],
        [0.65, "rgba(60,170,255,0.25)"],
        [1, "rgba(40,140,255,0)"],
      ]);
      for (let i = 0; i < q.stations; i++) {
        const a = (i / q.stations) * TAU + Math.PI / q.stations;
        const pos = new THREE.Vector3(Math.cos(a) * stationR, 0, Math.sin(a) * stationR);
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.copy(pos);
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.copy(pos);
        const spr = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: coreGlowTex, color: 0xaee6ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
        );
        spr.position.copy(pos);
        spr.scale.setScalar(4.4);
        stationGlows.push(spr.material);
        stationGroup.add(core, halo, spr);
      }

      txGroup = new THREE.Group();
      const txAngle = Math.PI / q.stations + 0.35;
      txGroup.position.set(Math.cos(txAngle) * (stationR + 3.2), 0, Math.sin(txAngle) * (stationR + 3.2));
      txGroup.lookAt(0, 0, 0);
      const bodyMat = q.std
        ? new THREE.MeshStandardMaterial({ color: 0x2a3a52, metalness: 0.85, roughness: 0.35 })
        : new THREE.MeshBasicMaterial({ color: 0x1a2a40 });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.6, 6), bodyMat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = -1.8;
      const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.1, 6, 32), bodyMat);
      baseRing.position.z = -0.4;
      txTip = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), new THREE.MeshBasicMaterial({ color: 0xdff6ff }));
      txTip.position.z = -3.6;
      const tipGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: coreGlowTex, color: 0x9fe8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
      );
      tipGlow.position.z = -3.6;
      tipGlow.scale.setScalar(6);
      txGroup.add(cone, baseRing, txTip, tipGlow);
      stationGroup.add(txGroup);

      if (q.scan) {
        const scanAxis = new THREE.Vector3(Math.sin(0.3) * Math.cos(1.3), Math.cos(0.3), Math.sin(0.3) * Math.sin(1.3)).normalize();
        const scan = new THREE.Mesh(
          new THREE.RingGeometry(50.5, 53.0, 160, 1),
          new THREE.ShaderMaterial({
            uniforms: { uTime: swarmUniforms.uTime },
            vertexShader: SCAN_VERT,
            fragmentShader: SCAN_FRAG,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        scan.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), scanAxis);
        swarmGroup.add(scan);
      }
    }

    /* ---- planets (Kepler orbits) ---- */
    const orbitGroup = new THREE.Group();
    scene.add(orbitGroup);
    interface MoonObj { def: (typeof MOONS)[number]; mesh: THREE.Mesh; phase: number }
    interface PlanetObj { def: PlanetDef; group: THREE.Group; mesh: THREE.Mesh; moons: MoonObj[] }
    const planetObjs: PlanetObj[] = [];
    const moonObjs: MoonObj[] = [];
    const planetById = new Map<string, PlanetObj>();
    const moonById = new Map<string, MoonObj>();
    for (const def of PLANETS) {
      // orbit guide line
      const pts = orbitPoints(def, q.orbitSeg);
      const og = new THREE.BufferGeometry();
      og.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const op = def.kind === "dwarf" ? 0.32 : def.kind === "earth-special" ? 0.75 : 0.45;
      orbitGroup.add(new THREE.LineLoop(og, new THREE.LineBasicMaterial({ color: new THREE.Color(def.color), transparent: true, opacity: op, depthWrite: false })));
      if (def.kind === "earth-special") continue; // Earth mesh handled by the N-body section

      const group = new THREE.Group();
      scene.add(group);
      const tiltG = new THREE.Group();
      tiltG.rotation.z = -(def.tilt * Math.PI) / 180;
      group.add(tiltG);
      const texDef = PLANET_TEX[def.id];
      const texMap = texDef ? tex(texDef, true) : null;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uSun,
          uTime: { value: 0 },
          uA: { value: new THREE.Color(def.colA) },
          uB: { value: new THREE.Color(def.colB) },
          uC: { value: new THREE.Color(def.colC) },
          uSeed: { value: (Math.abs(def.a * 137.5)) % 10 },
          uKind: { value: def.kind === "rock" ? 0 : def.kind === "gas" ? 1 : def.kind === "ice" ? 2 : 3 },
          uSpot: { value: texMap ? 0 : def.spot ? 1 : 0 },
          uCaps: { value: texMap ? 0 : def.caps ? 1 : 0 },
          uSwirl: { value: texMap ? 0 : def.swirl ? 1 : 0 },
          uRim: {
            value: new THREE.Color(def.colC).multiplyScalar(
              def.kind === "gas" ? 0.4 : def.kind === "ice" ? 0.65 : def.id === "venus" ? 0.9 : def.id === "mars" ? 0.5 : def.kind === "dwarf" ? 0.22 : 0.3
            ),
          },
          uLimb: { value: def.kind === "gas" ? 0.85 : def.kind === "ice" ? 0.5 : def.kind === "dwarf" ? 0.2 : 0.25 },
          uGloss: { value: def.kind === "gas" ? 0.12 : def.kind === "ice" ? 0.3 : def.id === "venus" ? 0.3 : def.kind === "dwarf" ? 0.15 : 0.05 },
          uMap: { value: texMap },
          uUseMap: { value: texMap ? 1 : 0 },
          uFlux: { value: 1 },
        },
        vertexShader: PLANET_VERT,
        fragmentShader: `#define OCT ${q.oct}\n${PLANET_FRAG}`,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, q.pseg, q.pseg), mat);
      tiltG.add(mesh);
      const po: PlanetObj = { def, group, mesh, moons: [] };
      planetObjs.push(po);
      planetById.set(def.id, po);

      if (def.ring) {
        const ringGeo = new THREE.RingGeometry(def.ring.inner * def.radius, def.ring.outer * def.radius, 128, 1);
        if (def.id === "saturn") {
          // real ring strip texture: u = radial position
          const pos = ringGeo.attributes.position;
          const uv = ringGeo.attributes.uv;
          const inner = def.ring.inner * def.radius;
          const span = (def.ring.outer - def.ring.inner) * def.radius;
          for (let i = 0; i < pos.count; i++) {
            const r = Math.hypot(pos.getX(i), pos.getY(i));
            uv.setXY(i, (r - inner) / span, 0.5);
          }
          const ringTex = tex(saturnRingTex, true);
          const ringMat = new THREE.ShaderMaterial({
            uniforms: { uSun, uMap: { value: ringTex }, uAlpha: { value: 1.0 } },
            vertexShader: SATRING_TEX_VERT,
            fragmentShader: SATRING_TEX_FRAG,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.rotation.x = -Math.PI / 2;
          tiltG.add(ring);
        } else {
          const ringMat = new THREE.ShaderMaterial({
            uniforms: {
              uSun,
              uInner: { value: def.ring.inner * def.radius },
              uOuter: { value: def.ring.outer * def.radius },
              uSeed: { value: 8.1 },
              uAlpha: { value: def.ring.alpha },
              uTint: { value: new THREE.Color(def.ring.tint) },
            },
            vertexShader: SATRING_VERT,
            fragmentShader: `#define OCT 4\n${SATRING_FRAG}`,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.rotation.x = -Math.PI / 2;
          tiltG.add(ring);
        }
      }
    }
    for (const mdef of MOONS) {
      const parent = planetById.get(mdef.parent);
      if (!parent) continue;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(mdef.radius, Math.max(16, q.pseg - 8), Math.max(12, q.pseg - 12)),
        q.std ? new THREE.MeshStandardMaterial({ color: mdef.color, roughness: 0.95, metalness: 0 }) : new THREE.MeshLambertMaterial({ color: mdef.color })
      );
      parent.group.add(mesh);
      const mo: MoonObj = { def: mdef, mesh, phase: (Math.abs(mdef.dist * 77.7) % TAU) };
      parent.moons.push(mo);
      moonObjs.push(mo);
      moonById.set(mdef.id, mo);
    }

    /* ---- Earth (N-body) ---- */
    const earthGroup = new THREE.Group();
    scene.add(earthGroup);
    const earthTilt = new THREE.Group();
    earthTilt.rotation.z = -EARTH_TILT;
    earthGroup.add(earthTilt);
    const earthMat = new THREE.ShaderMaterial({
      uniforms: { dayMap: { value: dayMap }, nightMap: { value: nightMap }, specMap: { value: specMap }, cloudMap: { value: cloudMap }, uSun, uCloudMix: { value: q.clouds ? 0 : 1 } },
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG,
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, q.seg, q.seg), earthMat);
    earthTilt.add(earth);
    let clouds: THREE.Mesh | null = null;
    const cloudMat = new THREE.ShaderMaterial({
      uniforms: { cloudMap: { value: cloudMap }, uSun, uOffset: { value: 0 } },
      vertexShader: EARTH_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
    });
    if (q.clouds) {
      clouds = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.012, q.seg, q.seg), cloudMat);
      earthTilt.add(clouds);
    }
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: { uSun },
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.085, 48, 48), atmoMat));

    /* ---- Moon (N-body) ---- */
    const moonGroup = new THREE.Group();
    scene.add(moonGroup);
    const moonMat = q.std
      ? new THREE.MeshStandardMaterial({ map: moonMap, bumpMap: moonMap, bumpScale: 1.2, roughness: 1, metalness: 0 })
      : new THREE.MeshLambertMaterial({ map: moonMap });
    const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_R, Math.max(32, q.seg - 16), Math.max(24, q.seg - 24)), moonMat);
    moonGroup.add(moon);

    /* ---- surface pins ---- */
    const pinMat = (c: number) => new THREE.MeshBasicMaterial({ color: c });
    const mkPin = (parent: THREE.Object3D, lat: number, lon: number, r: number, size: number, color: number) => {
      const o = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 12), pinMat(color));
      o.position.copy(latLon(lat, lon, r));
      parent.add(o);
      return o;
    };
    const hqPin = mkPin(earth, 28.5, -80.6, EARTH_R * 1.002, 0.028, 0x35e0ff);
    const crashPin = mkPin(moon, -86, 20, MOON_R * 1.002, 0.012, 0xff5a4a);
    const signalPin = mkPin(moon, 14, 158, MOON_R * 1.002, 0.012, 0xffc94a);

    /* ---- gravity zones (spheres of influence) ---- */
    const zones = new THREE.Group();
    scene.add(zones);
    const earthZone = new THREE.Group();
    const moonZone = new THREE.Group();
    {
      const rE = AU_UNITS * Math.pow(GM_EARTH / GM_SUN, 0.4);
      const rM = MOON_A * Math.pow(GM_MOON / GM_EARTH, 0.4);
      const mk = (r: number, c: number, host: THREE.Group) => {
        for (let i = 0; i < 3; i++) {
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(circlePts(r, 96), 3));
          const l = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
          if (i === 1) l.rotation.x = Math.PI / 2;
          if (i === 2) l.rotation.z = Math.PI / 2;
          host.add(l);
        }
      };
      mk(rE, 0x4ea8ff, earthZone);
      mk(rM, 0xd7dce6, moonZone);
      zones.add(earthZone, moonZone);
    }

    /* ---- asteroid + kuiper belts ---- */
    const beltGroup = new THREE.Group();
    scene.add(beltGroup);
    const beltUniformsList: { uDays: { value: number } }[] = [];
    const mkBelt = (count: number, rMin: number, rMax: number, inclAmp: number, tintA: number, tintB: number, px: number, opacityMul: number) => {
      const aOrbit = new Float32Array(count * 4);
      const aSeed = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        // slightly denser towards the middle of the belt
        const f = Math.random() * 0.5 + Math.random() * 0.5;
        const r = rMin + f * (rMax - rMin);
        const omega = Math.sqrt(GM_SUN / (r * r * r));
        aOrbit.set([Math.random() * TAU, r, omega, inclAmp * (Math.random() - 0.5) * 2], i * 4);
        aSeed[i] = Math.random();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      g.setAttribute("aOrbit", new THREE.BufferAttribute(aOrbit, 4));
      g.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 1));
      const uni = { uDays: { value: 0 }, uPx: { value: px * pr }, uTintA: { value: new THREE.Color(tintA) }, uTintB: { value: new THREE.Color(tintB) }, uFade: { value: opacityMul } };
      beltUniformsList.push(uni);
      const mat = new THREE.ShaderMaterial({
        uniforms: uni,
        vertexShader: BELT_VERT,
        fragmentShader: BELT_FRAG,
        transparent: true,
        depthWrite: false,
      });
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false;
      beltGroup.add(pts);
    };
    mkBelt(q.belt, 2.05 * AU_UNITS, 3.35 * AU_UNITS, 0.13, 0x85745e, 0xc4b298, 2.6, 1);
    mkBelt(q.kuiper, 30 * AU_UNITS, 48 * AU_UNITS, 0.28, 0x74889e, 0xb4c8dc, 2.4, 0.6);

    /* ---- moon trail ---- */
    const TR = 70;
    const trailGeo = new THREE.BufferGeometry();
    const trailPos = new Float32Array(TR * 3);
    const trailCol = new Float32Array(TR * 3);
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCol, 3));
    const trail = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    trail.frustumCulled = false;
    const trailGroup = new THREE.Group();
    trailGroup.add(trail);
    scene.add(trailGroup);

    /* ---- energy link particles relay -> Earth ---- */
    const EN = 70;
    const enGeo = new THREE.BufferGeometry();
    const enPos = new Float32Array(EN * 3);
    const enCol = new Float32Array(EN * 3);
    enGeo.setAttribute("position", new THREE.BufferAttribute(enPos, 3));
    enGeo.setAttribute("color", new THREE.BufferAttribute(enCol, 3));
    const dotTex = radialTexture([
      [0, "rgba(255,255,255,1)"],
      [0.4, "rgba(255,255,255,0.6)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    const energy = new THREE.Points(
      enGeo,
      new THREE.PointsMaterial({ size: 7, map: dotTex, sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    energy.frustumCulled = false;
    scene.add(energy);
    const enLineGeo = new THREE.BufferGeometry();
    const enLinePos = new Float32Array(6);
    enLineGeo.setAttribute("position", new THREE.BufferAttribute(enLinePos, 3));
    const enLine = new THREE.Line(enLineGeo, new THREE.LineBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
    enLine.frustumCulled = false;
    scene.add(enLine);

    /* ---- HTML labels ---- */
    interface Lbl {
      el: HTMLDivElement;
      obj: THREE.Object3D;
      kind: "body" | "pin";
      body?: THREE.Object3D;
      radius: number;
      maxDist: number;
      focus?: FocusId;
    }
    const labels: Lbl[] = [];
    const addLabel = (text: string, sub: string, color: string, o: Partial<Lbl> & { obj: THREE.Object3D; kind: Lbl["kind"] }) => {
      const el = document.createElement("div");
      el.className =
        "absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-black/60 px-2 py-[3px] text-[10px] font-semibold tracking-[0.18em] text-white backdrop-blur-sm will-change-transform";
      el.style.borderColor = color + "99";
      el.innerHTML = `<span style="background:${color};box-shadow:0 0 8px ${color}" class="inline-block h-1.5 w-1.5 rounded-full"></span><span>${text}</span>${
        sub ? `<span class="font-normal tracking-wider text-white/55">${sub}</span>` : ""
      }`;
      el.style.display = "none";
      if (o.focus) {
        el.style.pointerEvents = "auto";
        el.style.cursor = "pointer";
        el.addEventListener("click", () => propsRef.current.onFocus(o.focus!));
      }
      labelHost.appendChild(el);
      labels.push({ el, radius: 0, maxDist: Infinity, ...o });
    };
    const swarmAnchor = new THREE.Object3D();
    swarmAnchor.position.set(0, 58, 0);
    scene.add(swarmAnchor);
    const relayAnchor = new THREE.Object3D();
    relayAnchor.position.set(0, 0, -4.4);
    txGroup.add(relayAnchor);
    addLabel("SUN", "", "#ffb347", { obj: sun, kind: "body", radius: SUN_R, focus: "sun" });
    addLabel("HELIOS ARRAY", "", "#4fd1ff", { obj: swarmAnchor, kind: "body", radius: 0.01, focus: "swarm" });
    addLabel("ENERGY RELAY", "", "#9fe8ff", { obj: relayAnchor, kind: "pin", body: txTip, maxDist: 260 });
    addLabel("EARTH", "", "#4ea8ff", { obj: earthGroup, kind: "body", radius: EARTH_R, focus: "earth" });
    addLabel("MOON", "", "#d7dce6", { obj: moonGroup, kind: "body", radius: MOON_R, focus: "moon" });
    addLabel("ZETA HQ", "", "#35e0ff", { obj: hqPin, kind: "pin", body: earth, maxDist: 16 });
    addLabel("CRASH ZONE", "S.POLE", "#ff5a4a", { obj: crashPin, kind: "pin", body: moon, maxDist: 6 });
    addLabel("SIGNAL ORIGIN", "FAR SIDE", "#ffc94a", { obj: signalPin, kind: "pin", body: moon, maxDist: 6 });
    for (const po of planetObjs) {
      addLabel(po.def.name, po.def.kind === "dwarf" ? "DWARF" : "", po.def.color, { obj: po.group, kind: "body", radius: po.def.radius, focus: po.def.id });
      for (const mo of po.moons) {
        addLabel(mo.def.name, "", "#" + mo.def.color.toString(16).padStart(6, "0"), {
          obj: mo.mesh,
          kind: "body",
          radius: mo.def.radius,
          maxDist: mo.def.dist * 30,
          focus: mo.def.id,
        });
      }
    }

    /* ---- camera focus ---- */
    const pv = new THREE.Vector3();
    const nv = new THREE.Vector3();
    const wp = new THREE.Vector3();
    const wb = new THREE.Vector3();
    const tv = new THREE.Vector3();
    const sim = propsRef.current.sim;
    let curFocus: FocusId = propsRef.current.focus;
    let transition = 0;
    const focusPos = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const tmpV3: V3 = [0, 0, 0];
    const earthMoonMid = new THREE.Vector3();
    const getFocus = (f: FocusId, out: THREE.Vector3) => {
      const mo = moonById.get(f);
      if (mo) return mo.mesh.getWorldPosition(out);
      const po = planetById.get(f);
      if (po) return po.group.getWorldPosition(out);
      switch (f) {
        case "earth": return out.copy(earthGroup.position);
        case "moon": return out.copy(moonGroup.position);
        case "earthmoon": return earthMoonMid.copy(earthGroup.position).lerp(moonGroup.position, 0.5);
        default: return out.set(0, 0, 0);
      }
    };
    const updateBodies = () => {
      earthGroup.position.set(sim.ep[0], sim.ep[1], sim.ep[2]);
      moonGroup.position.set(sim.mp[0], sim.mp[1], sim.mp[2]);
      const days = sim.t;
      sun.rotation.y = (days * TAU) / 25.4;
      earth.rotation.y = days * TAU * (366.256 / 365.256);
      if (clouds) clouds.rotation.y = days * TAU * 1.0 + days * 0.04;
      cloudMat.uniforms.uOffset.value = 0;
      moon.rotation.y = Math.atan2(-(sim.ep[2] - sim.mp[2]), sim.ep[0] - sim.mp[0]);
      trailGroup.position.copy(earthGroup.position);
      earthZone.position.copy(earthGroup.position);
      moonZone.position.copy(moonGroup.position);
      for (const po of planetObjs) {
        keplerPos(po.def, days, tmpV3);
        po.group.position.set(tmpV3[0], tmpV3[1], tmpV3[2]);
        if (po.def.kind !== "earth-special") po.mesh.rotation.y = (days * TAU) / po.def.spin;
        // inverse-square-ish solar flux: outer planets genuinely dimmer
        const au = Math.hypot(tmpV3[0], tmpV3[1], tmpV3[2]) / AU_UNITS;
        (po.mesh.material as THREE.ShaderMaterial).uniforms.uFlux.value = Math.min(1.3, Math.max(0.32, Math.pow(1 / au, 0.42)));
        for (const mo of po.moons) {
          const a = mo.phase + (TAU * days) / mo.def.period;
          mo.mesh.position.set(Math.cos(a) * mo.def.dist, 0, -Math.sin(a) * mo.def.dist);
        }
      }
    };
    updateBodies();
    const UP = new THREE.Vector3(0, 1, 0);
    const getCamDir = (f: FocusId, out: THREE.Vector3) => {
      const special = f === "overview" || f === "sun" || f === "swarm" || f === "earthmoon" || f === "belt";
      if (special) return out.set(0.35, 0.28, 1).normalize();
      // approach bodies from their sunlit side so close-ups are lit like PC games
      getFocus(f, focusPos);
      out.copy(focusPos).negate().normalize(); // towards the sun
      tv.crossVectors(out, UP);
      if (tv.lengthSq() < 1e-6) tv.set(1, 0, 0);
      tv.normalize();
      return out.multiplyScalar(0.82).addScaledVector(tv, 0.5).addScaledVector(UP, 0.3).normalize();
    };
    {
      const cfg = cfgFor(curFocus);
      getFocus(curFocus, focusPos);
      controls.target.copy(focusPos);
      getCamDir(curFocus, nv);
      camera.position.copy(focusPos).addScaledVector(nv, cfg.dist);
      controls.minDistance = cfg.min;
      controls.update();
    }

    /* ---- loop ---- */
    let last = performance.now();
    let teleT = 0;
    let fpsAcc = 0;
    let fpsN = 0;
    let fps = 60;
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    const OMEGA0 = Math.sqrt(GM_SUN / RING_DEFS[0].r ** 3); // relay stations glide at the equatorial ring's rate

    renderer.setAnimationLoop((now) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const P = propsRef.current;
      const secs = now / 1000;

      const prevT = sim.t;
      if (!P.paused) stepSim(sim, P.speed * dt);
      stationGroup.rotateY(OMEGA0 * (sim.t - prevT));
      updateBodies();
      sunMat.uniforms.uTime.value = secs;
      swarmUniforms.uDays.value = sim.t;
      swarmUniforms.uTime.value = secs;
      ringUniforms.uTime.value = secs;
      for (let i = 0; i < stationGlows.length; i++) stationGlows[i].opacity = 0.6 + 0.3 * Math.sin(secs * 2.1 + i * 1.7);
      bstarU.uTime.value = secs;
      for (const u of beltUniformsList) u.uDays.value = sim.t;
      for (const po of planetObjs) {
        (po.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = secs;
      }

      // visibility toggles
      orbitGroup.visible = P.toggles.orbits;
      trailGroup.visible = P.toggles.orbits;
      swarmGroup.visible = P.toggles.swarm;
      beltGroup.visible = P.toggles.belt;
      const rails = swarmGroup.getObjectByName("rails");
      if (rails) rails.visible = P.toggles.orbits;
      zones.visible = P.toggles.zones;
      energy.visible = enLine.visible = P.toggles.energy;

      // moon trail
      {
        const n = sim.trail.length / 3;
        for (let i = 0; i < n; i++) {
          trailPos[i * 3] = sim.trail[i * 3];
          trailPos[i * 3 + 1] = sim.trail[i * 3 + 1];
          trailPos[i * 3 + 2] = sim.trail[i * 3 + 2];
          const f = Math.pow(i / Math.max(n - 1, 1), 1.6);
          trailCol[i * 3] = 0.45 * f;
          trailCol[i * 3 + 1] = 0.7 * f;
          trailCol[i * 3 + 2] = 1.0 * f;
        }
        trailPos.set([moonGroup.position.x - earthGroup.position.x, moonGroup.position.y - earthGroup.position.y, moonGroup.position.z - earthGroup.position.z], Math.min(n, TR - 1) * 3);
        trailCol.set([0.5, 0.75, 1], Math.min(n, TR - 1) * 3);
        trailGeo.setDrawRange(0, Math.min(n + 1, TR));
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.attributes.color.needsUpdate = true;
      }

      // energy beam — relayed from the transmitter spike on the array (falls back to the sun surface)
      if (P.toggles.energy) {
        let sx: number, sy: number, sz: number;
        if (P.toggles.swarm) {
          txTip.getWorldPosition(tv);
          sx = tv.x; sy = tv.y; sz = tv.z;
        } else {
          nv.copy(earthGroup.position).normalize();
          sx = nv.x * SUN_R * 1.05; sy = nv.y * SUN_R * 1.05; sz = nv.z * SUN_R * 1.05;
        }
        const ex = earthGroup.position.x - nv.x * EARTH_R * 1.25;
        const ey = earthGroup.position.y - nv.y * EARTH_R * 1.25;
        const ez = earthGroup.position.z - nv.z * EARTH_R * 1.25;
        nv.copy(earthGroup.position).normalize();
        for (let i = 0; i < EN; i++) {
          const f = (i / EN + secs * 0.1) % 1;
          enPos[i * 3] = sx + (ex - sx) * f;
          enPos[i * 3 + 1] = sy + (ey - sy) * f;
          enPos[i * 3 + 2] = sz + (ez - sz) * f;
          const fade = Math.sin(f * Math.PI);
          enCol[i * 3] = (1 - f * 0.6) * fade;
          enCol[i * 3 + 1] = (0.85 - f * 0.1) * fade;
          enCol[i * 3 + 2] = (0.3 + f * 0.7) * fade;
        }
        enGeo.attributes.position.needsUpdate = true;
        enGeo.attributes.color.needsUpdate = true;
        enLinePos.set([sx, sy, sz, ex, ey, ez]);
        enLineGeo.attributes.position.needsUpdate = true;
      }

      // camera focus handling
      if (P.focus !== curFocus) {
        curFocus = P.focus;
        transition = 1.6;
        controls.minDistance = cfgFor(curFocus).min;
      }
      getFocus(curFocus, focusPos);
      tmp.copy(focusPos).sub(controls.target);
      if (transition > 0) {
        transition -= dt;
        const k = 1 - Math.pow(0.002, dt);
        tmp.multiplyScalar(k);
        controls.target.add(tmp);
        camera.position.add(tmp);
        // glide the camera to the sunlit side at the framing distance
        const off = camera.position.clone().sub(controls.target);
        getCamDir(curFocus, nv).multiplyScalar(cfgFor(curFocus).dist);
        off.lerp(nv, Math.min(k * 0.6, 0.12));
        camera.position.copy(controls.target).add(off);
      } else {
        controls.target.add(tmp);
        camera.position.add(tmp);
      }
      controls.update();
      sky.position.copy(camera.position);

      // labels
      for (const l of labels) {
        let hidden = !P.toggles.labels;
        l.obj.getWorldPosition(wp);
        const dist = camera.position.distanceTo(wp);
        let px = 0;
        let py = 0;
        if (!hidden) {
          if (l.kind === "pin") {
            l.body!.getWorldPosition(wb);
            nv.copy(wp).sub(wb).normalize();
            pv.copy(camera.position).sub(wp).normalize();
            if (nv.dot(pv) < 0.1 || dist > l.maxDist) hidden = true;
          } else if (dist > l.maxDist) {
            hidden = true;
          }
          if (!hidden) {
            pv.copy(wp).project(camera);
            if (pv.z > 1 || Math.abs(pv.x) > 1.15 || Math.abs(pv.y) > 1.15) hidden = true;
            px = (pv.x * 0.5 + 0.5) * W;
            py = (-pv.y * 0.5 + 0.5) * Hh;
            if (l.kind === "body") {
              const rPx = (l.radius / (dist * tanHalf)) * Hh * 0.5;
              if (rPx > Hh * 0.42) hidden = true;
              py -= rPx + 8;
            }
          }
        }
        if (hidden) {
          if (l.el.style.display !== "none") l.el.style.display = "none";
        } else {
          l.el.style.display = "flex";
          l.el.style.transform =
            l.kind === "body"
              ? `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-100%)`
              : `translate(${(px + 8).toFixed(1)}px,${py.toFixed(1)}px) translate(0,-50%)`;
        }
      }

      if (composer) composer.render();
      else renderer.render(scene, camera);

      // fps + adaptive resolution + telemetry
      fpsAcc += dt;
      fpsN++;
      if (fpsAcc >= 1.5) {
        fps = fpsN / fpsAcc;
        fpsAcc = 0;
        fpsN = 0;
        if (fps < 28 && pr > 0.7) {
          pr = Math.max(0.7, pr - 0.2);
          renderer.setPixelRatio(pr);
          renderer.setSize(W, Hh);
          composer?.setPixelRatio(pr);
          composer?.setSize(W, Hh);
        }
      }
      teleT += dt;
      if (teleT > 0.25) {
        teleT = 0;
        P.onTelemetry(getTelemetry(sim, fps));
      }
    });

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
      [dayMap, nightMap, specMap, cloudMap, moonMap, dotTex, glowTex, coreGlowTex].forEach((t) => t?.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.forEach((l) => l.el.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.quality]);

  return (
    <div ref={mountRef} className="absolute inset-0 overflow-hidden">
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
