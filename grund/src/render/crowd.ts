import * as THREE from 'three';
import { Rng } from '../core/math.ts';
import { Human, HumanLib, type Look, type Outfit } from './human.ts';
import { kitTexture, type KitSpec } from './kit.ts';
import { hazed, neutral } from './light.ts';
import { type Bowl, BOWL_GLSL } from './bowl.ts';

/** Spectators are photographed once from the real character models into an atlas, then drawn as rows of cut-outs. */
export const COLS = 16, ROWS = 6, CW = 96, CH = 192;
export interface CrowdAtlas { tex: THREE.Texture; dispose(): void }
export async function crowdAtlas(r: THREE.WebGLRenderer, lib: HumanLib, home: KitSpec, away: KitSpec, cold = false): Promise<CrowdAtlas> {
  const rt = new THREE.WebGLRenderTarget(COLS * CW, ROWS * CH, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4, colorSpace: THREE.SRGBColorSpace });
  const clothes: Outfit[] = ['c_tee', 'c_white', 'c_shirt', 'c_jacket', 'c_fem1', 'c_fem2']; for (const c of [...clothes, 'c_shoes']) await lib.texture(c + '.jpg');
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.52, 0.52, 2.1, 0.02, 0.1, 10); cam.position.set(0, 0, 5); scene.add(new THREE.HemisphereLight(0xffffff, 0x8f949c, 2.4)); const d = new THREE.DirectionalLight(0xffffff, 2.5); d.position.set(1.5, 4, 3); scene.add(d);
  const rng = new Rng(91), hk = kitTexture(home, {}, 256), ak = kitTexture(away, {}, 256); const back = neutral(), prev = r.getRenderTarget(), pc = r.getClearColor(new THREE.Color()), pa = r.getClearAlpha(), ac = r.autoClear; r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.autoClear = false; const hairs = ['short', 'side', 'curly', 'buzz', 'short', 'bald', 'afro'], hc = ['black', 'darkbrown', 'brown', 'blond', 'grey', 'ginger'];
  const poses = ['idle2', 'folded', 'clap', 'clap', 'armsup', 'armsup'], tm = [0.3, 2.1, 0.02, 0.17, 0.12, 0.42];
  for (let c = 0; c < COLS; c++) { // 0-7 home shirts, 8-9 away shirts, 10-15 civilians
    const fem = rng.chance(0.34), kit = c < 8 || c === 8 || c === 9, sk = rng.next(); const look: Look = { seed: c * 131 + 7, height: fem ? 1.68 : 1.8, skin: sk < 0.62 ? sk * 0.4 : sk < 0.86 ? 0.4 + (sk - 0.62) * 2 : -0.3, hair: kit && !fem ? rng.pick(hairs) : fem ? rng.pick(['long', 'bun', 'long']) : rng.pick(hairs), hairColor: rng.pick(hc), beard: fem ? 0 : rng.int(3), heavy: rng.next() * 0.9, female: kit ? 0 : fem ? 1 : 0 };
    const h = new Human(lib, { look, outfit: kit ? 'kit' : cold ? rng.pick(['c_jacket', 'c_jacket', 'c_shirt'] as Outfit[]) : look.female ? rng.pick(['c_fem1', 'c_fem2'] as Outfit[]) : rng.pick(clothes.slice(0, 4)), kitTex: c < 8 ? hk : ak, lods: false }); scene.add(h.group); h.group.rotation.y = (rng.next() - 0.5) * 0.7;
    for (let k = 0; k < ROWS; k++) { h.anim.idleT = tm[k] + c * 0.31; for (let i = 0; i < 4; i++) h.anim.update(i ? 1e-4 : 0.4, { speed: 0, dir: 0, turn: 0, accF: 0, accS: 0, idle: poses[k] }, null); rt.viewport.set(c * CW, k * CH, CW, CH); rt.scissorTest = false; r.setRenderTarget(rt); r.render(scene, cam); }
    scene.remove(h.group); h.dispose();
  }
  rt.viewport.set(0, 0, COLS * CW, ROWS * CH); r.setRenderTarget(prev); r.setClearColor(pc, pa); r.autoClear = ac; back(); hk.dispose(); ak.dispose(); rt.texture.userData.shared = true; return { tex: rt.texture, dispose: () => rt.dispose() };
}
export interface CrowdU { uT: THREE.IUniform; uEx: THREE.IUniform; uEx2: THREE.IUniform; uFill: THREE.IUniform; uFlash: THREE.IUniform }
/** material for the rows: attributes give metres along the row, row number and which end of the ground it is */
export function crowdMaterial(atlas: CrowdAtlas, o: { amb: THREE.Color; sun: THREE.Color; shape: Bowl; fill: number; seed: number; flash: number; /** multisampled picture: soft outlines */ smooth?: boolean }) {
  const u = { uA: { value: atlas.tex }, uT: { value: 0 }, uEx: { value: 0.2 }, uEx2: { value: 0.1 }, uAmb: { value: o.amb }, uSunC: { value: o.sun }, ...o.shape, uFill: { value: o.fill }, uSeed: { value: o.seed }, uFlash: { value: o.flash }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }; const m = new THREE.ShaderMaterial({ uniforms: u, fog: true, side: THREE.DoubleSide, toneMapped: false, alphaToCoverage: !!o.smooth, defines: o.smooth ? { A2C: '' } : {},
    vertexShader: `attribute vec4 cr; varying vec4 vC; varying vec2 vU; varying vec3 vLit; uniform vec3 uAmb,uSunC; \n${BOWL_GLSL}\n${THREE.ShaderChunk.fog_pars_vertex}\nvoid main(){ vC=cr; vU=uv; vec3 w=(modelMatrix*vec4(position,1.)).xyz; vec2 g=vec2(bwD(w.xz+vec2(.5,0.))-bwD(w.xz-vec2(.5,0.)),bwD(w.xz+vec2(0.,.5))-bwD(w.xz-vec2(0.,.5))); vec3 n=normalize(vec3(-g.x,.8,-g.y)); vLit=uAmb*(.2+1.15*bwSky(w))+uSunC*bwSun(w)*(uRf.z>.5?1.:max(dot(n,uSn.xyz),.1)*.95); vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition; \n${THREE.ShaderChunk.fog_vertex}\n }`,
    fragmentShader: `precision highp float; uniform sampler2D uA; uniform float uT,uEx,uEx2,uFill,uSeed,uFlash; varying vec3 vLit; varying vec4 vC; varying vec2 vU; \n${THREE.ShaderChunk.fog_pars_fragment}
    float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){ float seat=.56, x=vU.x/seat, id=floor(x), row=floor(vC.x+.5); vec2 k=vec2(id+uSeed,row*7.+floor(vC.y+.5)*113.); float a=h1(k),b=h1(k+17.3),c=h1(k+5.1); 
      float aisle=mod(vU.x,15.4); if(aisle<1.15||a>uFill) discard;
      float away=vC.y>2.5?1.:0.; float ex=mix(uEx,uEx2,away); float want=ex*1.25-c*.55; float ph=b*6.28; float who=away>.5?(b<.75?8.+floor(c*2.):10.+floor(c*6.)):vC.y>1.5?(b<.92?floor(c*8.):10.+floor(c*6.)):(b<.36?floor(c*8.):10.+floor(c*6.));
      float f=fract(uT*mix(1.6,2.7,ex)+ph); float r=want>.52?4.+step(.5,f):want>.18?2.+step(.5,fract(uT*(2.4+c)+ph)):step(.5,fract(uT*.09+b*3.));
      float jump=want>.5?abs(sin(uT*(6.5+c*2.)+ph))*.2*clamp(want*1.4-.4,0.,1.):0.; float sway=sin(uT*.8+ph)*.03; vec2 q=vec2(fract(x)+(b-.5)*.22+sway,vU.y*1.03-jump); if(q.x<.02||q.x>.98||q.y<.0||q.y>.995) discard; if(a*7.<3.5) q.x=1.-q.x; q.x=.5+(q.x-.5)*.62;
      vec2 cell=vec2((who+q.x)/${COLS}.,(r+q.y)/${ROWS}.); vec4 t=texture2D(uA,cell,-.6); float cov=1.;
#ifdef A2C
 cov=clamp((t.a-.42)/max(fwidth(t.a),.001)+.5,0.,1.); if(cov<=.03) discard;
#else
 if(t.a<.42) discard;
#endif
 vec3 col=t.rgb/max(t.a,.5); float farK=smoothstep(.12,.7,fwidth(vU.x)/seat); col*=mix(.72+.5*b,.95,farK*.7); if(who>9.5){ /* clothes carry an alpha of .8 */ vec3 tint=mix(vec3(1.),vec3(h1(k+3.),h1(k+4.),h1(k+6.))*1.4,.45*(1.-.5*farK)*smoothstep(.97,.87,t.a)*mix(.3,1.,smoothstep(.42,.47,q.y))); col*=tint; }
      float sh=smoothstep(-.1,.75,q.y); col*=mix(.32,1.,sh); float fl=step(.99965,h1(k+floor(uT*9.+a*9.)))*uFlash*smoothstep(.5,.7,q.y)*step(length(q-vec2(.5,.72)),.12); gl_FragColor=vec4(col*vLit+vec3(6.,6.4,7.)*fl,cov); \n${THREE.ShaderChunk.fog_fragment}\n }` }); hazed(m); m.userData.u = u; return m;
}
