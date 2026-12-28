import * as THREE from 'three';
import { noiseTex } from '../render/noise.ts';
import { facU } from './facade.ts';

/** surface kinds understood by the shared scenery material */
export const K = { stone: 0, brick: 1, paint: 2, glass: 3, lamp: 4, roof: 5, wood: 6, metal: 7, neon: 8, stripe: 9, rock: 10, plaster: 11, hedge: 12 } as const;
type V = [number, number, number];
const tc = new THREE.Color(); const cache = new Map<string, V>();
export const rgb = (c: string): V => { let v = cache.get(c); if (!v) { tc.set(c); v = [tc.r, tc.g, tc.b]; cache.set(c, v); } return v; };
/** grows one big vertex buffer; everything static in a district ends up in a handful of draw calls */
export class Geo {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; s: number[] = []; ix: number[] = []; m = new THREE.Matrix4(); private st: THREE.Matrix4[] = []; private a = new THREE.Vector3(); private nm = new THREE.Matrix3(); private flip = false;
  at(x: number, y: number, z: number, ry: number, f: () => void, s = 1, rx = 0, rz = 0) { this.st.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s))); this.nm.getNormalMatrix(this.m); f(); this.m = this.st.pop()!; this.nm.getNormalMatrix(this.m); }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, c: V, k: number) { const a = this.a; a.set(x, y, z).applyMatrix4(this.m); this.p.push(a.x, a.y, a.z); a.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.n.push(a.x, a.y, a.z); this.uv.push(u, w); this.c.push(c[0], c[1], c[2]); this.s.push(k); return this.p.length / 3 - 1; }
  /** corners counter-clockwise seen from the front */
  quad(a: V, b: V, c: V, d: V, col: V, k: number, uv?: [number, number, number, number]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)];
    const i = this.v(...a, nx, ny, nz, u0, v0, col, k); this.v(...b, nx, ny, nz, u1, v0, col, k); this.v(...c, nx, ny, nz, u1, v1, col, k); this.v(...d, nx, ny, nz, u0, v1, col, k); this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a: V, b: V, c: V, col: V, k: number) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const i = this.v(...a, nx, ny, nz, a[0] + a[2], a[1], col, k); this.v(...b, nx, ny, nz, b[0] + b[2], b[1], col, k); this.v(...c, nx, ny, nz, c[0] + c[2], c[1], col, k); this.ix.push(i, i + 1, i + 2); }
  /** x,z centre, y bottom */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: string | V, k = 0, o: { a?: number; top?: boolean; bottom?: boolean; taper?: number } = {}) {
    const c = typeof col === 'string' ? rgb(col) : col, X = w / 2, Z = d / 2, q = o.taper ?? 1, A = X * q, B = Z * q; const f = () => { this.quad([-X, 0, Z], [X, 0, Z], [A, h, B], [-A, h, B], c, k); this.quad([X, 0, -Z], [-X, 0, -Z], [-A, h, -B], [A, h, -B], c, k); this.quad([X, 0, Z], [X, 0, -Z], [A, h, -B], [A, h, B], c, k); this.quad([-X, 0, -Z], [-X, 0, Z], [-A, h, B], [-A, h, -B], c, k); if (o.top !== false) this.quad([-A, h, B], [A, h, B], [A, h, -B], [-A, h, -B], c, k); if (o.bottom) this.quad([-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z], c, k); }; this.at(x, y, z, o.a ?? 0, f);
  }
  /** surface of revolution; profile points [radius, height] from bottom to top */
  lathe(x: number, y: number, z: number, pr: [number, number][], seg: number, col: string | V, k = 0, o: { smooth?: boolean; ry?: number; sq?: number } = {}) {
    const c = typeof col === 'string' ? rgb(col) : col, sm = o.smooth !== false; this.at(x, y, z, o.ry ?? 0, () => { for (let i = 0; i < pr.length - 1; i++) { const [r0, y0] = pr[i], [r1, y1] = pr[i + 1], sl = Math.atan2(r0 - r1, y1 - y0), cy = Math.sin(sl), cr = Math.cos(sl); let len = 0; if (sm) { const b0 = this.p.length / 3; for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2, s = Math.sin(a), q = Math.cos(a); this.v(s * r0, y0, q * r0 * (o.sq ?? 1), s * cr, cy, q * cr, (j / seg) * 6.28 * Math.max(r0, r1), y0, c, k); this.v(s * r1, y1, q * r1 * (o.sq ?? 1), s * cr, cy, q * cr, (j / seg) * 6.28 * Math.max(r0, r1), y1, c, k); if (j < seg) { const e = b0 + j * 2; this.ix.push(e, e + 2, e + 3, e, e + 3, e + 1); } } } else for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2, b = ((j + 1) / seg) * Math.PI * 2; this.quad([Math.sin(a) * r0, y0, Math.cos(a) * r0], [Math.sin(b) * r0, y0, Math.cos(b) * r0], [Math.sin(b) * r1, y1, Math.cos(b) * r1], [Math.sin(a) * r1, y1, Math.cos(a) * r1], c, k); } void len; } });
  }
  cyl(x: number, y: number, z: number, r: number, h: number, col: string | V, k = 0, seg = 12, r2 = r, cap = true) { this.lathe(x, y, z, cap ? [[r, 0], [r2, h], [0.0001, h + 0.0001]] : [[r, 0], [r2, h]], seg, col, k); }
  /** round bar between two points */
  bar(a: V, b: V, r: number, col: string | V, k = 0, seg = 6) { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), l = D.length(); if (l < 1e-4) return; const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()); this.st.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1))); this.nm.getNormalMatrix(this.m); this.lathe(0, 0, 0, [[r, 0], [r, l]], seg, col, k); this.m = this.st.pop()!; this.nm.getNormalMatrix(this.m); }
  /** upright prism from a polygon given counter-clockwise from above in [x, z] */
  prism(pts: [number, number][], y: number, h: number, col: string | V, k = 0, top = true) { const c = typeof col === 'string' ? rgb(col) : col, n = pts.length; for (let i = 0; i < n; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % n]; this.quad([x0, y, z0], [x1, y, z1], [x1, y + h, z1], [x0, y + h, z0], c, k); } if (top) { const sh = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, -z)), []); for (const t of sh) { const P = t.map((i) => [pts[i][0], y + h, pts[i][1]] as V); const cr = (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]); if (cr > 0) this.tri(P[0], P[2], P[1], c, k); else this.tri(P[0], P[1], P[2], c, k); } } }
  /** flat outline in the x-y plane given thickness d around z */
  plate(pts: [number, number][], d: number, col: string | V, k = 0) { this.at(0, 0, 0, 0, () => this.prism(pts.map(([x, y]) => [x, -y] as [number, number]).slice(), -d / 2, d, col, k, true), 1, Math.PI / 2); }
  /** gabled roof over a w x d rectangle, ridge along x */
  gable(x: number, y: number, z: number, w: number, d: number, h: number, over: number, col: string | V, a = 0, wallCol?: string | V, k: number = K.roof) { const c = typeof col === 'string' ? rgb(col) : col, X = w / 2 + over * 0.4, Z = d / 2 + over, y0 = -over * (h / (d / 2)); this.at(x, y, z, a, () => { this.quad([-X, y0, Z], [X, y0, Z], [X, h, 0], [-X, h, 0], c, k); this.quad([X, y0, -Z], [-X, y0, -Z], [-X, h, 0], [X, h, 0], c, k); this.quad([-X, y0 - 0.12, Z], [X, y0 - 0.12, Z], [X, y0, Z], [-X, y0, Z], c, 0); this.quad([X, y0 - 0.12, -Z], [-X, y0 - 0.12, -Z], [-X, y0, -Z], [X, y0, -Z], c, 0); if (wallCol) { const wc = typeof wallCol === 'string' ? rgb(wallCol) : wallCol, G = w / 2; this.tri([G, 0, d / 2], [G, 0, -d / 2], [G, h, 0], wc, K.plaster); this.tri([-G, 0, -d / 2], [-G, 0, d / 2], [-G, h, 0], wc, K.plaster); } }); }
  hip(x: number, y: number, z: number, w: number, d: number, h: number, over: number, col: string | V, k: number = K.roof, ridge = Math.max(0, w - d) / 2) { const c = typeof col === 'string' ? rgb(col) : col, X = w / 2 + over, Z = d / 2 + over, R = ridge; this.at(x, y, z, 0, () => { this.quad([-X, 0, Z], [X, 0, Z], [R, h, 0], [-R, h, 0], c, k); this.quad([X, 0, -Z], [-X, 0, -Z], [-R, h, 0], [R, h, 0], c, k); this.tri([X, 0, Z], [X, 0, -Z], [R, h, 0], c, k); this.tri([-X, 0, -Z], [-X, 0, Z], [-R, h, 0], c, k); }); }
  get empty() { return this.ix.length === 0; }
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(), F = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.uv, 2)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('seed', F(this.s, 1)); g.setIndex(new THREE.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.ix) : new Uint16Array(this.ix), 1)); this.p = []; this.n = []; this.uv = []; this.c = []; this.s = []; this.ix = []; void this.flip; return g; }
}
let plain: THREE.MeshStandardMaterial | null = null;
/** one material for all untextured scenery: the vertex decides whether it is stone, brick, glass, tiles... */
export function sceneryMaterial() {
  if (plain) return plain; const m = (plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })); m.userData.shared = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uN: { value: noiseTex() }, uNight: facU.night }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed; varying float vK; varying vec3 vWp,vWn; varying vec2 vU;').replace('#include <fog_vertex>', `#include <fog_vertex>\nvK=seed; vU=uv;
      #ifdef USE_INSTANCING
      vWp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; vWn=mat3(instanceMatrix)*normal;
      #else
      vWp=(modelMatrix*vec4(position,1.)).xyz; vWn=normal;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK; varying vec3 vWp,vWn; varying vec2 vU; uniform sampler2D uN; uniform float uNight; float gR,gM; vec3 gB,gE;
      vec2 facing(){ vec3 n=abs(vWn); return n.y>.7?vWp.xz:n.x>n.z?vWp.zy:vWp.xy; }`)
      .replace('#include <color_fragment>', `vec3 base=vColor; float k=floor(vK+.5); vec2 q=facing(); float n1=texture2D(uN,q*.031).r,n2=texture2D(uN,q*.23+.3).g,n3=texture2D(uN,q*1.7).g; float near=1.-smoothstep(20.,70.,length(vWp-cameraPosition)); gR=.9; gM=0.; gB=vec3(0.); gE=vec3(0.); vec3 col=base*(.74+.36*n1+.24*n2);
      if(k<.5){ gB=vec3(n2-.5,0.,n3-.5)*.18*near; }
      else if(k<1.5){ vec2 b=q/vec2(.24,.078); float row=floor(b.y); b.x+=mod(row,2.)*.5; vec2 f=fract(b); float mo=max(step(f.x,.05),step(f.y,.13)); float id=texture2D(uN,(floor(b)+.5)/256.).a; vec3 br=base*(.62+.7*id); col=mix(br,vec3(.42,.38,.33),mo*mix(.35,1.,near))*(.7+.5*n1); gB=vec3(0.,mo*.25*near,0.); }
      else if(k<2.5){ col=base*(.9+.14*n1); gR=.38+.2*n2; }
      else if(k<3.5){ col=base; gR=.06; gM=0.; float on=step(fract(floor(vWp.y/3.2)*.371+floor((vWp.x+vWp.z)/3.)*.217),.5); gE=vec3(1.,.72,.4)*.35*uNight*on; }
      else if(k<4.5){ col=base; gE=base*(.05+6.*uNight); gR=.4; }
      else if(k<5.5){ vec2 t=vU/vec2(.22,.30); float row=floor(t.y); float id=texture2D(uN,(floor(t)+.5)/256.).a; vec2 f=fract(t); float cv=abs(f.x-.5)*2.; col=base*(.62+.62*id)*(.72+.45*n1)*mix(1.,.55,smoothstep(.7,1.,f.y)*near)*mix(1.,.62,smoothstep(.6,1.,cv)*near); gB=vec3((f.x-.5)*.7,0.,0.)*near; gR=.85; }
      else if(k<6.5){ float pl=vU.x/.14; float id=texture2D(uN,vec2(floor(pl)+.5,3.)/256.).a; float gr=texture2D(uN,vec2(vU.x*3.1,vU.y*.21)+id).g; col=base*(.6+.5*id*.6+.5*gr); col*=mix(1.,.45,step(.94,fract(pl))*near); gR=.72; }
      else if(k<7.5){ col=base*(.85+.2*n2); gR=.34+.25*n1; gM=.85; }
      else if(k<8.5){ col=base*.3; gE=base*(1.2+3.2*uNight); gR=.4; }
      else if(k<9.5){ float st=step(.5,fract(vU.x/.36)); col=mix(vec3(.86,.84,.78),base,st)*(.85+.2*n2); gR=.95; }
      else if(k<10.5){ float r=texture2D(uN,vWp.xz*.004+vWp.y*.003).b,g=texture2D(uN,vWp.xz*.0011).r; float gn=smoothstep(.55,.85,normalize(vWn).y+(n1-.5)*.4); col=mix(base*(.55+.7*r),vec3(.045,.085,.028)*(.6+.9*g),gn*step(.0,base.g-.0)); gB=vec3(r-.5,0.,g-.5)*.8; gR=.97; }
      else if(k<11.5){ float cr=smoothstep(.62,.7,n1*.6+n2*.45); col=mix(base*(.8+.3*n1+.1*n2),base*vec3(.62,.55,.48),cr*.35); gB=vec3(n2-.5,0.,n3-.5)*.12*near; }
      else { col=base*(.35+.9*n3*.6+.5*n2); gB=vec3(n3-.5,n2-.5,texture2D(uN,q*1.3+.4).g-.5)*2.2; gR=.95; }
      diffuseColor.rgb=col;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(gB,0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;');
  }; m.customProgramCacheKey = () => 'scenery1'; return m;
}
// ---------------------------------------------------------------- ground
export const G = { asphalt: 0, slabs: 1, cobble: 2, sand: 3, grass: 4, dirt: 5, wave: 6, court: 7, hex: 8, water: 9, brick: 10 } as const;
export function groundMaterial(o: { wet?: number; snow?: number } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uN: { value: noiseTex() }, uWet: { value: o.wet ?? 0 }, uSnow: { value: o.snow ?? 0 } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed; varying float vK; varying vec3 vWp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvK=seed; vWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK; varying vec3 vWp; uniform sampler2D uN; uniform float uWet,uSnow; float gR; vec2 gB;').replace('#include <color_fragment>', `vec2 p=vWp.xz; float k=floor(vK+.5); float near=1.-smoothstep(8.,45.,length(vWp-cameraPosition)); vec4 n1=texture2D(uN,p*.013),n2=texture2D(uN,p*.11+.3),n3=texture2D(uN,p*.9),n4=texture2D(uN,p*4.3+.17); vec3 col=vColor; gR=.9; gB=vec2(0.);
      if(k<.5){ float cr=smoothstep(.945,.99,texture2D(uN,p*.045+.03*n2.rg).b); float patchy=step(.66,texture2D(uN,floor(p/3.7)/256.*7.).a)*.12; col*=(.7+.5*n2.r+.35*(n4.a-.5)*near-patchy); col=mix(col,vec3(.02),cr*.75); gR=.88-.22*n1.r; gB=(vec2(n4.g,n4.r)-.5)*.32*near; }
      else if(k<1.5){ vec2 c=p/vec2(.6,.6); c.x+=mod(floor(c.y),2.)*.5; vec2 f=abs(fract(c)-.5); float g=smoothstep(.465,.49,max(f.x,f.y)); float id=texture2D(uN,(floor(c)+.5)/256.).a; col*=(.72+.34*id)*(.78+.4*n2.r); col=mix(col,col*.35,g*near); gR=.82; gB=(vec2(n4.g,n4.r)-.5)*.14*near+vec2(id-.5,fract(id*7.)-.5)*.03*near; }
      else if(k<2.5||k>9.5&&k<10.5){ vec2 c=k<2.5?p/.13:p/vec2(.22,.11); c.x+=mod(floor(c.y),2.)*.5+ (k<2.5?.25*sin(floor(c.y)*1.7):0.); vec2 f=fract(c)-.5; float d=length(max(abs(f)-.26,0.))*3.2; float id=texture2D(uN,(floor(c)+.5)/256.).a; col*=(.55+.7*id)*(.75+.45*n2.r); col=mix(col,vec3(.05,.045,.04),smoothstep(.45,.85,d)*mix(.45,.9,near)); gB=f*smoothstep(.1,.6,length(f))*(k<2.5?1.1:.5)*near; gR=.68+.2*id; }
      else if(k<3.5){ col*=.82+.3*n2.r+.16*(n4.a-.5)*near; gB=(vec2(texture2D(uN,p*.7).g,texture2D(uN,p*.7+.2).g)-.5)*.95; gR=.97; }
      else if(k<4.5){ float t=.45+(n1.r-.5)*.5+(n2.g-.5)*.4+(n4.g-.5)*.5*near; col*=mix(.62,1.4,t); float w=smoothstep(.62,.8,n2.r*.6+n3.g*.45); col=mix(col,vec3(.12,.1,.05),w*.5); gB=(vec2(n4.g,texture2D(uN,p*4.3+vec2(.17,.21)).g)-.5)*.9*near; gR=.96; }
      else if(k<5.5){ col*=.78+.4*n2.r+.2*(n4.a-.5)*near; float gr=smoothstep(.64,.74,n1.r*.6+n2.g*.5); col=mix(col,vec3(.07,.12,.03),gr*.55); gB=(vec2(n3.g,texture2D(uN,p*.9+.2).g)-.5)*.6*near; gR=.96; }
      else if(k<6.5){ float w=sin(p.y*1.15+1.25*sin(p.x*.92)); float a=smoothstep(-.06,.06,w); vec2 c=p/.055; float id=texture2D(uN,(floor(c)+.5)/256.).a; col=mix(vec3(.045),vec3(.72,.70,.66),a)*(.75+.4*mix(.5,id,near))*(.85+.25*n2.r); gR=.55; }
      else if(k<7.5){ col*=.84+.26*n2.g+.12*(n4.a-.5)*near; gR=.66+.2*n2.r; gB=(vec2(n4.g,n4.r)-.5)*.1*near; }
      else if(k<8.5){ vec2 r=vec2(1.,1.732),h=r*.5,u=p/.34; vec2 a=mod(u,r)-h,b=mod(u-h,r)-h; vec2 g=dot(a,a)<dot(b,b)?a:b; vec2 id=u-g; vec2 ag=abs(g); float d=max(dot(ag,normalize(r)),ag.x); float v=texture2D(uN,(floor(id*3.)+.5)/256.).a; col*=(.78+.25*v)*(.8+.35*n2.r); col=mix(col,col*.45,smoothstep(.455,.485,d)*near); gR=.75; gB=-g*.12*near*step(.3,length(g)); }
      gR=mix(gR,.12+.25*n2.r,uWet*smoothstep(.25,.6,n1.r+n2.r*.5)); col*=mix(1.,.62,uWet); if(uSnow>.01){ float sn=smoothstep(.2,.55,n2.r*.5+n1.r*.35+uSnow*.35)*(k<.5?.55:.95); col=mix(col,vec3(.78,.83,.9),sn); gR=mix(gR,.85,sn); } diffuseColor.rgb=col;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gB.x*(1.-uWet*.7),1.,gB.y*(1.-uWet*.7),0.)).xyz);');
  }; m.customProgramCacheKey = () => 'ground2'; return m;
}
export const waterU = { t: { value: 0 } };
export function waterMaterial(col = '#1c3a40', wave = 1) {
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.09, metalness: 0.0 }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uN: { value: noiseTex() }, uT: waterU.t }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform sampler2D uN; uniform float uT;').replace('#include <normal_fragment_maps>', `vec2 p=vWp.xz; float d=length(vWp-cameraPosition); vec2 a=(texture2D(uN,p*.017+uT*vec2(.004,.002)).rg+texture2D(uN,p*.041-uT*vec2(.006,-.004)).gr-1.); vec2 b=(texture2D(uN,p*.19+uT*vec2(.02,.013)).rg+texture2D(uN,p*.27-uT*vec2(.017,.024)).gr-1.); vec2 g=a*.35+b*.22*(1.-smoothstep(30.,160.,d)); normal=normalize((viewMatrix*vec4(g.x*${wave.toFixed(2)},1.,g.y*${wave.toFixed(2)},0.)).xyz);`).replace('#include <opaque_fragment>', `float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),4.); outgoingLight+=vec3(.02,.045,.045)*(1.-fr);\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'water' + wave; return m;
}
