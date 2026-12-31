import * as THREE from 'three';
import { also } from './light.ts';
/** Light inside a stadium worked out from its shape: how much sky a place sees under the roof, and whether the sun or the lamps reach it. */
export interface Bowl { uBw: { value: THREE.Vector4 }; uRf: { value: THREE.Vector4 }; uRg: { value: THREE.Vector4 }; uSn: { value: THREE.Vector4 } }
/** hx, hz, r: inner edge of the stands. edge, h: how far out and how high the edge is that hides the sky (roof or top row); out: outer wall; near: another edge for the stand on the camera's side; flood: 1 = lamps instead of the sun */
export const bowl = (hx: number, hz: number, r: number, edge: number, h: number, out: number, sun: THREE.Vector3, flood: number, near?: [edge: number, h: number]): Bowl => ({ uBw: { value: new THREE.Vector4(hx, hz, r, 2 * Math.min(hx, hz)) }, uRf: { value: new THREE.Vector4(edge, h, flood, out) }, uRg: { value: new THREE.Vector4(near?.[0] ?? 0, near?.[1] ?? 0, near ? 1 : 0, 0) }, uSn: { value: new THREE.Vector4(sun.x, sun.y, sun.z, 0) } });
export const BOWL_GLSL = `uniform vec4 uBw,uRf,uRg,uSn;
float bwD(vec2 p){ vec2 q=abs(p)-uBw.xy+uBw.z; return length(max(q,0.))+min(max(q.x,q.y),0.)-uBw.z; }
vec2 bwE(vec2 p){ return uRg.z>.5&&p.y-uBw.y>abs(p.x)-uBw.x?uRg.xy:uRf.xy; }
float bwSky(vec3 p){ float d=bwD(p.xz); if(d>uRf.w) return .55; vec2 e=bwE(p.xz); float h=max(e.y-p.y,.3),a=uBw.w+d,b=d-e.x; return clamp((a/sqrt(a*a+h*h)-b/sqrt(b*b+h*h))*.5,0.,1.); }
float bwSun(vec3 p){ float d=bwD(p.xz); if(d>uRf.w) return uRf.z>.5?.05:1.; if(uRf.z>.5) return .10+.34*exp(-max(d,0.)*.055)*smoothstep(-.5,2.5,bwE(p.xz).y-p.y); vec2 e=bwE(p.xz),f=bwE(p.xz+uSn.xz*60.); float s=max(uSn.y,.04),t=max(e.y-p.y,0.)/s,q=max(f.y-p.y,0.)/s; return (1.-smoothstep(-.7,.7,bwD(p.xz+uSn.xz*t)-e.x))*(1.-smoothstep(-.7,.7,bwD(p.xz+uSn.xz*q)-f.x)); }`;
/** a material of the stands: sky and sun only as far as the roof lets them in */
export function inBowl(m: THREE.Material, b: Bowl) {
  also(m, 'bowl', (s) => { Object.assign(s.uniforms, b); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${BOWL_GLSL}`).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ float a=bwSun(vWp),k=.16+1.05*bwSky(vWp); reflectedLight.directDiffuse*=a; reflectedLight.directSpecular*=a; reflectedLight.indirectDiffuse*=k; reflectedLight.indirectSpecular*=k; }'); }); return m;
}
