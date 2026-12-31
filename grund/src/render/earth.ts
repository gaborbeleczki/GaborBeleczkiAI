import * as THREE from 'three';
import type { Engine } from './engine.ts';
import { fsMat } from './post.ts';
import { noiseTex } from './noise.ts';
import { asset } from '../core/asset.ts';

/** The earth from space: satellite picture, city lights, clouds that throw shadows, and air that really scatters the sunlight. */
const UV = `vec2 uvOf(vec3 d){ return vec2(atan(d.x,d.z)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5); }
float airm(float c){ return 1./(max(c,0.)+.15*pow(max(93.885-degrees(acos(clamp(c,-1.,1.))),1.2),-1.253)); }`;
const SURF_V = 'varying vec3 vP; varying vec2 vU; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vU=uv; gl_Position=projectionMatrix*viewMatrix*p; }';
const SURF_F = `varying vec3 vP; varying vec2 vU; uniform sampler2D tDay,tMap,nz; uniform vec3 uS; uniform float uT,uOn; ${UV}
vec2 nuv(vec3 d){ vec3 a=abs(d); return a.y>.72?d.xz:a.x>a.z?d.zy:d.xy; }
float puff(vec3 d,float lod){ vec2 u=uvOf(d); u.x+=uT*.00012; float c=textureLod(tMap,u,lod).b; vec2 q=nuv(d); float n=texture2D(nz,q*3.1+uT*.0004).r*.55+texture2D(nz,q*11.).g*.3+texture2D(nz,q*31.).g*.15; return smoothstep(.03,.92,c*(.55+n*.95)+(n-.5)*.16*smoothstep(.02,.2,c)); }
void main(){ vec3 N=normalize(vP),V=normalize(cameraPosition-vP); float nl=dot(N,uS),nv=max(dot(N,V),.02); vec2 dx=dFdx(vU)*vec2(4096.,2048.),dy=dFdy(vU)*vec2(4096.,2048.); float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))-.5);
 vec4 m=texture2D(tMap,vU); float land=smoothstep(.35,.65,m.g); vec2 h=vec2(1./2048.,1./1024.); float gx=texture2D(tMap,vU+vec2(h.x,0.)).a-texture2D(tMap,vU-vec2(h.x,0.)).a,gy=texture2D(tMap,vU+vec2(0.,h.y)).a-texture2D(tMap,vU-vec2(0.,h.y)).a;
 vec3 E=normalize(cross(vec3(0.,1.,0.),N)),U=cross(N,E); vec2 q=nuv(N); float n1=texture2D(nz,q*9.).g,n2=texture2D(nz,q*37.).g; vec3 Nb=normalize(N-(E*gx/max(.25,length(N.xz))+U*gy)*2.1*land+(E*(n1-.5)+U*(n2-.5))*.06*land);
 vec3 alb=texture2D(tDay,vU).rgb; alb=mix(vec3(dot(alb,vec3(.3,.59,.11))),alb,1.12)*(.86+.28*n1)*(.9+.2*n2); float ice=smoothstep(.45,.7,min(alb.r,alb.b)); vec3 sea=vec3(.0036,.0155,.038)*(.85+.3*n1); alb=mix(mix(sea,alb,ice),alb,land);
 float sh=puff(normalize(N+uS*.0075/max(nl,.2)),lod),c=puff(normalize(vP+V*(.0045/nv)),lod); vec3 T=exp(-vec3(.055,.125,.27)*airm(nl)); float dl=max(dot(Nb,uS),0.)*smoothstep(-.03,.09,nl); vec3 sun=vec3(3.3,3.2,3.05)*T;
 vec3 amb=vec3(.11,.17,.27)*smoothstep(-.14,.25,nl); vec3 o=alb*(sun*dl*(1.-.72*sh)+amb*(1.-.4*sh));
 // the sun on open water
 float w=(1.-land)*(1.-ice); if(w>.01&&nl>-.05){ vec3 Nw=normalize(N+E*(n1-.5)*.05+U*(n2-.5)*.05),H=normalize(V+uS); float nh=max(dot(Nw,H),0.),a2=.0225+.02*n1; a2*=a2*9.; float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)),F=.02+.98*pow(1.-max(dot(H,V),0.),5.); o+=w*sun*max(nl,0.)*min(D*F/(4.*max(nv,.1)*max(nl,.1)),6.)*(1.-.85*sh); }
 // lamps of the cities, a trace of moonlight
 float nt=smoothstep(.06,-.13,nl); o+=vec3(1.,.63,.29)*(m.r*m.r*2.2+m.r*.3)*nt*(1.-.75*c)*1.25; o+=(alb+.012)*vec3(.075,.105,.175)*nt;
 // clouds: lit from the side they turn to the sun, red where the light comes in flat
 float c2=puff(normalize(vP+V*(.0045/nv)+uS*.006-N*dot(uS,N)*.006),lod); float cl=smoothstep(-.09,.16,nl); vec3 Tc=exp(-vec3(.055,.125,.27)*airm(nl+.05)*1.05); vec3 cc=vec3(3.15,3.08,3.)*Tc*cl*(.3+.7*max(nl,0.))*(1.-.42*clamp((c2-c)*2.4+c2*.35,0.,1.))+vec3(.14,.19,.27)*cl+vec3(.017,.025,.042); o=mix(o,cc*.93,c*.94); gl_FragColor=vec4(o*uOn,1.); }`;
const AIR_V = 'varying vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }';
const AIR_F = `varying vec3 vP; uniform vec3 uS; uniform float uOn; const float Ra=1.03,H=.0053; const vec3 bR=vec3(9.6,21.5,50.),bM=vec3(9.);
float chap(float X,float c){ float k=sqrt(1.57079633*X); if(c>=0.) return k/((k-1.)*c+1.); float x0=sqrt(max(1.-c*c,0.))*X; return 2.*sqrt(1.57079633*x0)*exp(min(X-x0,40.))-k/((k-1.)*-c+1.); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ vec3 C=cameraPosition,D=normalize(vP-C); float b=dot(C,D),c=dot(C,C),s=b*b-c+Ra*Ra; if(s<0.) discard; s=sqrt(s); float t0=max(-b-s,0.),t1=-b+s,g=b*b-c+1.; if(g>0.&&b<0.) t1=min(t1,-b-sqrt(g)); const int N=14; float dt=(t1-t0)/float(N),od=0.,j=ign(gl_FragCoord.xy); vec3 sR=vec3(0.),sM=vec3(0.);
 for(int i=0;i<N;i++){ vec3 p=C+D*(t0+(float(i)+j)*dt); float r=length(p),e=exp(-max(r-1.,0.)/H),d=e*dt; float sd=min(H*e*chap(r/H,dot(p,uS)/r),9.); vec3 T=exp(-(bR+bM*1.1)*(od+d*.5+sd)); sR+=d*T; sM+=d*T; od+=d; }
 float mu=dot(D,uS),pR=.0597*(1.+mu*mu),G=.78,pM=.1194*((1.-G*G)*(1.+mu*mu))/((2.+G*G)*pow(max(1.+G*G-2.*G*mu,1e-3),1.5)); vec3 o=(sR*bR*pR+sM*bM*pM)*9.2; vec3 T=exp(-(bR+bM*1.1)*od); /* airglow: a thin green shell that shines by itself, seen edge on */ { float tc=-b,m=sqrt(max(c-b*b,0.)); if(g<=0.||b>0.){ float x=(m-1.0165)/.0028; o+=vec3(.012,.03,.016)*exp(-x*x)+vec3(.006,.0075,.012)*smoothstep(1.03,1.004,m); } } gl_FragColor=vec4(o*uOn,(1.-dot(T,vec3(.3,.5,.2)))*uOn); }`;
const SKY_V = 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+position*20.,1.); gl_Position=vec4(p.xy,p.w*.999999,p.w); }';
const SKY_F = `varying vec3 vD; uniform vec3 uS; uniform sampler2D nz; uniform float uOn; vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
void main(){ vec3 d=normalize(vD),a=abs(d),o=vec3(0.); vec3 q=a.x>a.y&&a.x>a.z?vec3(d.yz/a.x,sign(d.x)):a.y>a.z?vec3(d.xz/a.y,2.*sign(d.y)):vec3(d.xy/a.z,3.*sign(d.z));
 for(int k=0;k<3;k++){ float n=k==0?26.:k==1?64.:150.; vec2 g=(q.xy*.5+.5)*n,id=floor(g),f=g-id-.5; vec3 h=h3(vec3(id,q.z*7.+float(k)*31.)); vec2 px=vec2(max(length(fwidth(d))*n*.62,1e-5)); vec2 e=(f-(h.xy-.5)*.7)/px; float mag=pow(h.z,k==0?14.:7.)*(k==0?1.1:k==1?.3:.09); float w=fract(h.x*91.7+h.y*13.3); vec3 c=mix(vec3(1.,.78,.58),vec3(.7,.82,1.),smoothstep(.1,.9,w)); o+=c*mag*exp(-dot(e,e)*1.05)*step(.45,h.z); }
 vec3 M=normalize(vec3(.42,.62,-.66)); float b=dot(d,M),bd=exp(-b*b*16.); vec2 u=vec2(atan(dot(d,normalize(cross(M,vec3(0.,1.,0.)))),dot(d,cross(M,normalize(cross(M,vec3(0.,1.,0.))))))*.16,b*.5); float f=texture2D(nz,u*2.).r*.6+texture2D(nz,u*7.).g*.4,du=texture2D(nz,u*3.3+.4).b; o+=vec3(.55,.6,.78)*bd*.018*smoothstep(.25,.8,f)*(1.-.75*smoothstep(.35,.75,du)*exp(-b*b*70.));
 float r=degrees(acos(clamp(dot(d,uS),-1.,1.))); o+=vec3(1.,.97,.92)*(smoothstep(.62,.5,r)*140.+exp(-r*1.7)*5.+exp(-r*.42)*.22); gl_FragColor=vec4(o*uOn,1.); }`;

export class Earth {
  root = new THREE.Group(); sun = new THREE.Vector3(0, 0, 1); private u = { uS: { value: this.sun }, uT: { value: 0 }, uOn: { value: 0 }, tDay: { value: null as THREE.Texture | null }, tMap: { value: null as THREE.Texture | null }, nz: { value: noiseTex() } }; private want = 0; private map: THREE.WebGLRenderTarget | null = null; private gone = false;
  constructor() {
    const mk = (geo: THREE.BufferGeometry, v: string, f: string, o: THREE.ShaderMaterialParameters, order: number) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: this.u as any, toneMapped: false, ...o })); m.renderOrder = order; m.frustumCulled = false; this.root.add(m); return m; };
    mk(new THREE.SphereGeometry(1, 192, 128).rotateY(-Math.PI / 2), SURF_V, SURF_F, {}, 0); mk(new THREE.BoxGeometry(2, 2, 2), SKY_V, SKY_F, { side: THREE.BackSide, depthWrite: false }, 1);
    mk(new THREE.SphereGeometry(1.034, 128, 96), AIR_V, AIR_F, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }, 2);
  }
  /** four grey pictures become one on the graphics card, so that nothing bleeds from one into the other */
  async load(e: Engine) {
    const small = e.q === 'low', L = new THREE.TextureLoader(), one = async (n: string, c: THREE.ColorSpace) => { const t = await L.loadAsync(asset(`earth/${n}.webp`)); t.colorSpace = c; t.wrapS = THREE.RepeatWrapping; t.anisotropy = e.set.aniso; return t; }; const [day, night, land, clouds, height] = await Promise.all([one('day', THREE.SRGBColorSpace), ...['night', 'land', 'clouds', 'height'].map((n) => one(n, THREE.NoColorSpace))]); const src = [night, land, clouds, height]; if (this.gone) { for (const t of [day, ...src]) t.dispose(); return; }
    const W = small ? 2048 : 4096, rt = (this.map = new THREE.WebGLRenderTarget(W, W / 2, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: e.set.aniso })); for (const t of src) { t.generateMipmaps = small; t.minFilter = small ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; } const m = fsMat('varying vec2 vUv; uniform sampler2D a,b,c,d; void main(){ gl_FragColor=vec4(texture2D(a,vUv).r,texture2D(b,vUv).r,texture2D(c,vUv).r,texture2D(d,vUv).r); }', { a: { value: night }, b: { value: land }, c: { value: clouds }, d: { value: height } }); m.blending = THREE.NoBlending; const old = e.r.getRenderTarget(); e.fs.draw(e.r, m, rt); e.r.setRenderTarget(old); m.dispose(); for (const t of src) t.dispose(); this.u.tDay.value = day; this.u.tMap.value = rt.texture; this.want = 1;
  }
  update(dt: number) { this.u.uT.value += dt; const o = this.u.uOn; o.value += (this.want - o.value) * (1 - Math.exp(-dt * 3.2)); }
  dispose() { this.gone = true; this.map?.dispose(); this.u.tDay.value?.dispose(); this.root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose(); }); }
}
