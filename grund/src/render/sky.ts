import * as THREE from 'three'; import { FsPass, fsMat } from './engine.ts'; import { noiseTex } from './noise.ts';
export type Tod = 'day' | 'golden' | 'night' | 'dusk'; export type Weather = 'clear' | 'cloudy' | 'rain' | 'snow' | 'fog';
export interface LightSet { sun: THREE.Vector3; sunColor: THREE.Color; sunI: number; amb: number; exposure: number; fog: THREE.Color; fogD: number; crowd: THREE.Color; flood: number; bloom: number; warm: number }
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
export function lightSet(t: Tod, w: Weather, az = 0.9): LightSet {
  const el = t === 'day' ? 0.86 : t === 'golden' ? 0.36 : t === 'dusk' ? 0.12 : 0.95, sun = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)), wet = w !== 'clear'; const o: LightSet = t === 'day' ? { sun, sunColor: C(1, 0.955, 0.88), sunI: 4.6, amb: 1.25, exposure: 1.08, fog: C(0.62, 0.74, 0.88), fogD: 0.0011, crowd: C(0.95, 0.95, 0.98), flood: 0, bloom: 0.35, warm: 0.1 }
    : t === 'golden' ? { sun, sunColor: C(1, 0.72, 0.44), sunI: 5.4, amb: 1.35, exposure: 1.22, fog: C(0.86, 0.62, 0.44), fogD: 0.0016, crowd: C(0.85, 0.66, 0.52), flood: 0.2, bloom: 0.6, warm: 0.6 } : t === 'dusk' ? { sun, sunColor: C(1, 0.94, 0.86), sunI: 2.7, amb: 0.65, exposure: 1.12, fog: C(0.2, 0.2, 0.34), fogD: 0.0014, crowd: C(0.42, 0.42, 0.55), flood: 0.8, bloom: 0.8, warm: 0 }
    : { sun, sunColor: C(0.97, 0.985, 1), sunI: 3.3, amb: 0.62, exposure: 1.12, fog: C(0.02, 0.028, 0.05), fogD: 0.0012, crowd: C(0.42, 0.44, 0.5), flood: 1, bloom: 0.85, warm: -0.15 };
  if (wet && t !== 'night' && t !== 'dusk') { const k = w === 'cloudy' ? 0.34 : 0.14; o.sunI *= k; o.amb *= 1.12; o.sunColor.lerp(C(1, 1, 1), 0.7); o.fog.lerp(C(0.62, 0.66, 0.7), 0.8); o.crowd.multiplyScalar(0.82); o.warm = -0.1; o.exposure *= 1.12; } if (w === 'rain') o.fogD *= 3; if (w === 'fog') o.fogD *= 9; if (w === 'snow') { o.fogD *= 3.6; o.exposure *= 0.94; } return o;
}
const skyFs = `varying vec2 vUv; uniform sampler2D nz; uniform vec3 sun; uniform float tod,cloud,seed; const float PI=3.14159265;
float fbm(vec2 p){ return texture2D(nz,p).r*.55+texture2D(nz,p*2.7+.31).r*.3+texture2D(nz,p*7.1+.7).g*.15; }
void main(){ float ph=(vUv.x-.5)*2.*PI, th=(vUv.y-.5)*PI; vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph)); float h=max(d.y,0.), mu=max(dot(d,sun),0.); vec3 c;
 vec3 dz=vec3(.13,.33,.80),dh=vec3(.70,.88,1.10), gz=vec3(.13,.22,.46),gh=vec3(1.,.56,.27), nzc=vec3(.0035,.006,.017),nh=vec3(.022,.026,.05), uz=vec3(.03,.045,.13),uh=vec3(.52,.24,.2);
 vec3 z=tod<.5?dz:tod<1.5?gz:tod<2.5?uz:nzc, hz=tod<.5?dh:tod<1.5?gh:tod<2.5?uh:nh; float k=pow(1.-h,tod<.5?3.2:tod<1.5?3.8:4.6); c=mix(z,hz,k);
 if(tod<2.5&&tod>.5) c+=vec3(1.,.42,.16)*pow(mu,5.)*.55*pow(1.-h,2.); if(tod<1.5){ c+=vec3(1.,.9,.72)*(pow(mu,900.)*26.+pow(mu,60.)*.35+pow(mu,8.)*.1)*(1.-cloud*.9); }
 if(tod>2.5){ float s=texture2D(nz,vec2(ph,th)*3.1).a; c+=step(.993,s)*vec3(.55,.6,.75)*h*(1.-cloud)*texture2D(nz,vec2(ph,th)*1.3).a; vec3 mn=normalize(vec3(-.5,.5,-.6)); float m=dot(d,mn); c+=vec3(.9,.92,1.)*smoothstep(.99965,.9998,m)*1.4*(1.-cloud)+vec3(.12,.14,.2)*pow(max(m,0.),300.)*(1.-cloud); }
 if(d.y>.01){ vec2 q=d.xz/(d.y+.16)*.085+seed; float n=fbm(q+.03*fbm(q*3.)), cv=mix(.60,.18,cloud), a=smoothstep(cv,cv+.26,n)*smoothstep(.01,.14,d.y); float sh=fbm(q+sun.xz*.018); vec3 lit=tod<.5?vec3(1.05):tod<1.5?vec3(1.25,.78,.5):tod<2.5?vec3(.36,.24,.27):vec3(.035,.04,.055); vec3 dk=tod<.5?vec3(.52,.58,.68):tod<1.5?vec3(.4,.32,.38):tod<2.5?vec3(.09,.09,.15):vec3(.012,.015,.025); vec3 cc=mix(lit,dk,clamp((n-cv)*1.7+(sh-n)*1.8+cloud*.35,0.,1.)); if(tod<1.5) cc+=lit*pow(mu,6.)*.5*(1.-cloud); c=mix(c,cc,a*mix(.88,1.,cloud)); }
 if(d.y<0.){ vec3 g=hz*mix(.55,.22,min(1.,-d.y*3.)); c=mix(g,vec3(.09,.12,.06)*(tod<1.5?1.:.12),smoothstep(0.,-.15,d.y)); } gl_FragColor=vec4(c,1.); }`;
export class Sky {
  rt = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); private pm: THREE.PMREMGenerator; env: THREE.WebGLRenderTarget | null = null; private fs = new FsPass(); private mat = fsMat(skyFs, { nz: { value: noiseTex() }, sun: { value: new THREE.Vector3() }, tod: { value: 0 }, cloud: { value: 0 }, seed: { value: 0 } });
  private r: THREE.WebGLRenderer;
  constructor(r: THREE.WebGLRenderer) { this.r = r; this.pm = new THREE.PMREMGenerator(r); this.rt.texture.mapping = THREE.EquirectangularReflectionMapping; this.rt.texture.userData.shared = true; }
  apply(scene: THREE.Scene, t: Tod, w: Weather, L: LightSet, seed = 0) {
    const u = this.mat.uniforms; u.sun.value.copy(L.sun); u.tod.value = { day: 0, golden: 1, dusk: 2, night: 3 }[t]; u.cloud.value = w === 'clear' ? 0.12 : w === 'cloudy' ? 0.75 : 1; u.seed.value = seed; if (t === 'dusk') u.sun.value.set(0.7, 0.05, 0.7).normalize(); const prev = this.r.getRenderTarget(); this.fs.draw(this.r, this.mat, this.rt); this.r.setRenderTarget(prev);
    this.env?.dispose(); this.env = this.pm.fromEquirectangular(this.rt.texture); scene.background = this.rt.texture; scene.environment = this.env.texture; scene.environmentIntensity = L.amb * (t === 'night' ? 9 : t === 'dusk' ? 2.2 : 1); scene.fog = new THREE.FogExp2(L.fog.getHex(), L.fogD); (scene.fog as THREE.FogExp2).color.copy(L.fog);
  }
}
