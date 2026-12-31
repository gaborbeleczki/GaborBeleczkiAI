import * as THREE from 'three';
import { MAT_GLSL, MU, RAIN_GLSL } from '../render/mats.ts';
import type { Waves } from '../render/mirror.ts';
import { noiseTex } from '../render/noise.ts';
import { G, K } from './mesh.ts';

/** what the hour and the weather do to every surface of a place */
export const facU = { night: { value: 0 }, lit: { value: 0.45 }, wet: { value: 0 }, /** daylight that reaches into rooms */ day: { value: 0.1 }, /** share of walls that lost their plaster */ worn: { value: 0 }, t: { value: 0 }, /** level of the sea next to the streets */ sea: { value: -99 } };
const V_COMMON = `attribute float seed; varying float vK; varying vec3 vWp,vWn; varying vec2 vU; flat varying float vI;`;
const FRAME = `/* flat view of the surface in metres: q, its screen steps, its two directions in the world */
vec3 an=abs(vWn),dX=dFdx(vWp),dY=dFdy(vWp),T,B=vec3(0.,1.,0.); vec2 q,qx,qy;
if(an.y>.7){ q=vWp.xz; qx=dX.xz; qy=dY.xz; T=vec3(1.,0.,0.); B=vec3(0.,0.,1.); } else if(an.x>an.z){ q=vWp.zy; qx=dX.zy; qy=dY.zy; T=vec3(0.,0.,1.); } else { q=vWp.xy; qx=dX.xy; qy=dY.xy; T=vec3(1.,0.,0.); }`;
/** a room behind a pane: p metres inside an opening of size sz, id random, V the view into the wall (right, up, inwards) */
export const ROOM_GLSL = `vec3 room(vec2 p,vec2 sz,float id,vec3 V,float day,float lit,out float cv,out vec3 cc){
 float a=fract(id*13.713+.11),b=fract(id*27.17+.37),c=fract(id*41.39+.71),e=fract(id*7.931+.53); V.z=max(V.z,.06); V.x+=step(abs(V.x),1e-3)*1e-3; V.y+=step(abs(V.y),1e-3)*1e-3;
 vec2 u=(p+V.xy/V.z*.1)/sz; float ed=min(u.x,1.-u.x),fold=.5+.5*sin(u.x*sz.x*(26.+18.*e)+sin(u.x*sz.x*9.+id*40.)*1.7+sin(u.y*2.6+id*20.)*.9); cv=0.; cc=mix(vec3(.74,.70,.62),mix(vec3(.60,.30,.18),vec3(.42,.46,.44),step(.5,e)),step(.62,b));
 if(a<.46){ float w=.09+.2*b; cv=smoothstep(w+.02,w-.02,ed+.03*sin(u.y*2.4+id*30.)+.012*fold); } else if(a<.74){ cv=.66+.2*fold*fold; cc=vec3(.80,.78,.73); } else if(a<.88){ cv=step(1.-(.2+.6*b),u.y); fold=.55+.45*smoothstep(.1,.3,fract(u.y*sz.y*16.)); cc=vec3(.72,.70,.64); } cc*=.72+.28*fold;
 vec3 R=vec3(max(sz.x*.5+.6+b*1.4,1.5),sz.y+.4,3.+2.2*c); float fl=-.9,cx=p.x-sz.x*.5+(b-.5)*.9; float tx=((V.x>0.?R.x:-R.x)-cx)/V.x,ty=((V.y>0.?R.y:fl)-p.y)/V.y,tz=R.z/V.z,t=min(min(tx,ty),tz); vec3 h=vec3(cx,p.y,0.)+V*t,al=mix(vec3(.60,.53,.42),mix(vec3(.46,.52,.50),vec3(.66,.61,.56),b),step(.45,c)),wl=al;
 if(t==tz){ vec2 z=abs(h.xy-vec2((c-.5)*1.8,.75)); al=mix(al,vec3(.07,.05,.035),step(z.x,.40)*step(z.y,.30)); al=mix(al,vec3(.5*a+.1,.35*b+.1,.4*c+.08),step(z.x,.35)*step(z.y,.25)); al=mix(al,vec3(.20,.12,.065),step(abs(h.x-(b-.5)*2.8),.48)*step(h.y,fl+2.05)); }
 else if(t==ty) al=V.y>0.?vec3(.74):vec3(.22,.14,.08)*(.8+.4*step(.5,fract(h.x*4.))); else al=mix(al,vec3(.24,.15,.08),step(abs(h.z-1.7),.55)*step(h.y,fl+1.7+.5*e));
 vec3 lp=h-vec3(0.,R.y-.45,R.z*.42); float L2=dot(lp,lp); vec3 warm=mix(vec3(1.,.62,.30),vec3(1.,.80,.56),e); warm=mix(warm,vec3(.45,.62,1.)*.8,step(.955,fract(id*61.7)));
 vec3 o=al*(day*(.9/(1.+h.z*h.z*.45)+.06)+lit*warm*(1.05/(.45+L2*.42)+.10)); o+=lit*warm*2.2*smoothstep(.17,.13,length(lp)); return o; }
/* what goods are packed in: paper, card, glass and tin, now and then a strong colour */
vec3 ware(float r,float s){ float k=fract(r*57.31+s*3.7); vec3 c=k<.30?mix(vec3(.60,.55,.46),vec3(.76,.74,.70),fract(r*13.1)):k<.45?vec3(.36,.23,.13):k<.57?vec3(.085,.085,.095):k<.67?vec3(.40,.065,.045):k<.76?vec3(.06,.115,.25):k<.85?vec3(.085,.19,.10):k<.93?vec3(.58,.37,.07):vec3(.30,.43,.48); return c*(.7+.55*fract(r*29.7)); }
/* shop behind its window: goods in the display, shelves, a counter, strips of light under the ceiling */
vec3 shop(vec2 p,vec2 sz,float id,vec3 V,float day,float night,out vec3 cc){ cc=vec3(.02); V.z=max(V.z,.06); V.x+=step(abs(V.x),1e-3)*1e-3; V.y+=step(abs(V.y),1e-3)*1e-3; float a=fract(id*13.713+.11),b=fract(id*27.17+.37),e=fract(id*7.931+.53),on=max(night*step(.18,a),.16); vec3 L=mix(vec3(1.,.80,.56),vec3(.92,.97,1.),step(.6,b))*on;
 { vec3 h=vec3(p,0.)+V*(.32/V.z); float cw=.17+.16*b,c=floor(h.x/cw),f=fract(h.x/cw)-.5; float r1=fract(sin(c*12.99+id*78.2)*43758.5),r2=fract(r1*91.7),r3=fract(r1*47.3); float hg=(.14+.42*r1*r1)*step(.22,r2),y=h.y-.02,w=.26+.2*r3; if(r2>.72) w*=1.-smoothstep(hg*.55,hg*.75,y)*.65; if(h.x>.03&&h.x<sz.x-.03&&y>0.&&y<hg&&abs(f)<w){ vec3 g=ware(r1,e); g*=.7+.5*smoothstep(-w,w,f*.6-.05); if(r3>.5) g=mix(g,vec3(.8),step(abs(y-hg*.5),hg*.12)*.7); return g*(day*1.1+.05+L*1.5); } if(h.y<.02) return vec3(.42,.34,.25)*(day+.04+L); }
 vec3 R=vec3(sz.x*.5+.5+b,max(sz.y+.45,2.5),4.4); float fl=-.55,cx=p.x-sz.x*.5; float tx=((V.x>0.?R.x:-R.x)-cx)/V.x,ty=((V.y>0.?R.y:fl)-p.y)/V.y,tz=R.z/V.z,t=min(min(tx,ty),tz); vec3 h=vec3(cx,p.y,0.)+V*t,al=mix(vec3(.72,.68,.60),vec3(.45,.40,.34),step(.5,e)),em=vec3(0.);
 if(t==ty&&V.y>0.){ al=vec3(.75); em=L*5.*step(abs(abs(h.x)-R.x*.5),.07)*step(.15,fract(h.z*.7)); } else if(t==ty) al=mix(vec3(.30,.22,.15),vec3(.42,.40,.37),step(.5,b))*(.85+.3*step(.5,fract(h.x*1.6+.5*step(.5,fract(h.z*.8)))));
 else { vec2 s=t==tz?h.xy+9.:h.zy+9.; float sy=(h.y-fl-.25)/.42; if(sy>0.&&sy<4.6){ float ro=floor(sy),fy=fract(sy),cw=.12+.10*fract(sin(ro*7.1+id*9.)*51.),c=floor(s.x/cw); float r1=fract(sin(c*12.99+ro*37.7+id*78.2)*43758.5),r2=fract(r1*83.1); al=vec3(.16,.12,.09); if(fy>.08&&fy<.3+.6*r2&&abs(fract(s.x/cw)-.5)<.42){ al=ware(r1,e); float fx=abs(fract(s.x/cw)-.5); al*=(.72+.28*smoothstep(.42,.30,fx))*(1.-.45*smoothstep(.45,.95,fy)); if(r2>.55) al=mix(al,vec3(.66,.63,.56),step(abs(fy-.26),.07)*step(fx,.34)*.8); } else if(fy<.08) al=vec3(.42,.33,.24); } }
 return al*(day*(.8/(1.+h.z*h.z*.3)+.05)+L*(.42+.5/(1.+.35*pow(h.y-R.y+.2,2.))))+em; }`;

const SCENERY = `
${FRAME}
vec3 base=vColor.rgb,col=base; float k=floor(vK+.5),fk=vK-k; Mt m; float n1=texture2D(uN,q*.031).r,n2=texture2D(uN,q*.23+.3).g; float dist=length(vWp-cameraPosition),near=1.-smoothstep(20.,70.,dist); gR=.85; gM=0.; gB=vec3(0.); gE=vec3(0.); gCv=0.; gTh=0.;
/* rain runs down, soot and dust stay: slow stains, streaks, splashes near the ground */
float up=step(an.y,.7),stk=texture2D(uN,vec2(q.x*.41,q.y*.021)).g*.62+texture2D(uN,vec2(q.x*1.7,q.y*.05)+.4).r*.38,foot=up*smoothstep(1.3,0.,vWp.y+n2*.9-.35); float wash=mix(1.,(.75+.36*stk)*(.88+.24*n1),up);
if(k<.5){ m=mt(0,q,qx,qy); col=base*mix(vec3(1.),m.c,.75)*wash*mix(1.,.62,foot); gR=m.r; gB=T*m.n.x+B*m.n.y; }
else if(k<1.5){ m=mt(1,q,qx,qy); float br=smoothstep(.22,.42,m.h); m.c=min(m.c,vec3(m.c.r*1.05)); vec3 jt=vec3(.40,.365,.31)*(.75+.5*n2); col=mix(jt*mix(vec3(1.),m.c,.5),base*m.c,br)*wash*mix(1.,.6,foot); gR=mix(.95,m.r+.18,br); gB=T*m.n.x+B*m.n.y; }
else if(k<2.5){ col=base*(.93+.1*n1); gR=.36+.22*n2; }
else if(k<3.5&&fk>.1){ /* a single old window; the red of its colour says how brightly it is lit after dark */ col=vec3(.028,.034,.040); gR=.09; gM=0.; gE=vec3(1.,.70,.40)*base.r*uNight*.6; }
else if(k<3.5){ /* towers of glass: a room behind every pane of the grid */ vec2 w=q/vec2(1.9,3.4),c=floor(w),f=fract(w); float id=texture2D(uN,(c*vec2(1.,3.)+.5)/256.).a+c.x*.137; vec3 d=normalize(vWp-cameraPosition); float fw=1.-smoothstep(.25,.9,max(fwidth(w.x),fwidth(w.y))); float cv; vec3 cc,o=room(f*vec2(1.9,3.4)-vec2(0.,.1),vec2(1.9,3.2),fract(id),vec3(dot(d,T),d.y,abs(dot(d,vWn))),uDay,step(fract(id*3.3),uLit)*uNight,cv,cc); vec2 mu=min(f,1.-f)*vec2(1.9,3.4); float bar=1.-step(.045,mu.x)*step(.07,mu.y); gE=mix(vec3(.05,.045,.035)*uNight,o*(1.-cv*.9),fw)*(1.-bar*fw)*.8*up; col=mix(mix(base*.4,cc*.55,cv*fw),vec3(.07,.075,.08),bar*fw); gR=mix(.05,.45,bar*fw); gM=0.; }
else if(k<4.5){ gE=base*(.05+(fk>.12?1.5:6.)*uNight); col=base*mix(1.,.25,uNight); gR=.4; }
else if(k<5.5||k>15.5&&k<16.5){ /* roofs lie along their own slope */ int kr=k>6.?16:5; vec2 ux=dFdx(vU),uy=dFdy(vU); float dt=ux.x*uy.y-uy.x*ux.y,s=dt<0.?-1.:1.; T=normalize((dX*uy.y-dY*ux.y)*s+1e-6); B=normalize((dY*ux.x-dX*uy.x)*s+1e-6); m=mt(kr,vU,ux,uy); float gy=dot(base,vec3(.333)); vec3 tone=base/max(gy,.02); if(kr==5) m.c=mix(vec3(dot(m.c,vec3(.34,.33,.33))),m.c,smoothstep(.1,.5,tone.r-tone.g)); /* glazed green or grey tiles */ col=m.c*base*(.72+.5*n1)*mix(1.,.8,n2); gR=m.r; gB=T*m.n.x+B*m.n.y; }
else if(k<6.5){ float vg=step(.12,fk); vec2 o=vec2(floor(dot(vWp.xz,vec2(3.1,2.3)))*.0,0.); vec2 p=mix(q,q.yx,vg),px=mix(qx,qx.yx,vg),py=mix(qy,qy.yx,vg); m=mt(6,p+o,px,py); col=base*pow(m.c,vec3(1.35))*(.82+.36*n2); gR=m.r+.1; vec2 n=mix(m.n,m.n.yx,vg); gB=T*n.x+B*n.y; }
else if(k<7.5){ col=base*(.88+.16*n2); gR=.30+.22*n1; gM=.85; }
else if(k<8.5){ col=base*.3; gE=base*(1.2+3.2*uNight); gR=.4; }
else if(k<9.5){ float st=smoothstep(.46,.54,abs(fract(vU.x/.36)-.5)*2.); col=mix(vec3(.84,.81,.74),base,st)*(.86+.2*n2); gR=.92; gTh=1.; }
else if(k<10.5){ /* hills: nobody lights them at night */ m=mtR(uN,10,an.y>.7?q:q*vec2(1.,.9),qx,qy); float ny=normalize(vWn).y,g=texture2D(uN,vWp.xz*.0011).r,gn=smoothstep(.55,.85,ny+(m.h-.5)*.35+(n1-.5)*.3)*step(0.,base.g-base.r*.55); col=base*m.c; gR=mix(m.r,.95,gn);
 if(fk>.12){ /* granite domes: bare where they are steep, dark where water runs down, woods creep up the cracks */ float e1=texture2D(uN,vWp.xz*.0043+vWp.y*.0021).g,e2=texture2D(uN,vWp.xz*.021+vWp.y*.013).r; gn=smoothstep(.565,.60,ny+(e1-.5)*.34+(e2-.5)*.20); float az=atan(vU.y,vU.x)+(e2-.5)*.05,st=textureLod(uN,vec2(az*.95493,vWp.y*.0014),1.).g*.62+textureLod(uN,vec2(az*4.7746,vWp.y*.0042)+.3,1.).r*.38; /* uv = place seen from the middle of the hill */ vec3 gr=mix(vec3(.052,.054,.05),vec3(.27,.25,.215),smoothstep(.36,.60,st))*(.72+.56*e2)*m.c; col=gr; gR=mix(.9,.95,gn); } gB=(T*m.n.x+B*m.n.y)*(1.-gn);
 if(gn>.01){ /* woods seen from afar: every tree is a dome of its own */ vec2 Q=an.y>.62?vWp.xz:q*vec2(1.,.8)+31.; vec4 wa=texture2D(uN,Q*.062); vec2 P=Q/4.3+(wa.rg-.5)*2.1,c0=floor(P),off=vec2(0.); float best=0.,id=.5,cl2=texture2D(uN,Q*.21).g; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){ vec2 c=c0+vec2(i,j); vec3 h=fract(vec3(c.xyx)*vec3(.1031,.1030,.0973)); h+=dot(h,h.yxz+33.33); h=fract((h.xxy+h.yzz)*h.zyx); vec2 d=P-c-.2-.6*h.xy; float R=.5+.42*h.z,z=1.-dot(d,d)/(R*R); if(z>0.){ z=sqrt(z)*R+h.z*.35; if(z>best){ best=z; off=d/R; id=h.x*.6+h.y*.4; } } } float fz=1.-smoothstep(.35,1.3,fwidth(P.x)+fwidth(P.y)); vec3 leaf=mix(base*.8,base*(.36+.85*smoothstep(.0,.9,best)*(.55+.9*cl2)*mix(vec3(.66,.72,.6),vec3(1.4,1.28,1.05),id)),fz)*(.6+.8*g)*(.7+.6*wa.b); col=mix(col,leaf,gn); gB+=vec3(off.x+(cl2-.5)*1.6,0.,off.y+(wa.g-.5)*1.6)*.62*gn*fz; } col*=1.-.76*uNight*smoothstep(90.,200.,length(vWp.xz)); }
else if(k<11.5){ m=mtR(uN,11,q,qx,qy); col=base*mix(vec3(1.),m.c,.85)*wash*mix(1.,.58,foot); gR=min(1.,m.r+.05); gB=T*m.n.x+B*m.n.y; float w=texture2D(uN,q*.047+.13).r*.68+texture2D(uN,q*.31).g*.32+(m.h-.5)*.10+foot*.05,th=1.-uWorn*.42,ln=smoothstep(th,th+.012,w); if(uWorn>0.&&w>th-.05&&up>.5){ Mt b=mt(1,q,qx,qy); float br=smoothstep(.22,.42,b.h); b.c=min(b.c,vec3(b.c.r*1.05)); vec3 bc=mix(vec3(.36,.32,.26),vec3(.33,.135,.075)*b.c,br)*(.7+.5*n2); float rim=smoothstep(th-.022,th,w)*(1.-ln); col=mix(col*(1.+rim*.35),bc,ln); gB=mix(gB,T*b.n.x+B*b.n.y,ln)+vec3(0.,-1.,0.)*rim*.0; gR=mix(gR,.93,ln); } }
else if(k<12.5){ m=mtR(uN,12,q,qx,qy); col=base*(.25+.95*m.c.g)*(.55+.8*n2); gB=(T*m.n.x+B*m.n.y)*1.6; gR=.9; }
else if(k<13.5){ col=base; gR=.06; }
else if(k<14.5){ vec2 ux=dFdx(vU),uy=dFdy(vU); float dt=ux.x*uy.y-uy.x*ux.y,s=dt<0.?-1.:1.; T=normalize((dX*uy.y-dY*ux.y)*s+1e-6); B=normalize((dY*ux.x-dX*uy.x)*s+1e-6); m=mt(14,vU,ux,uy); col=base*m.c; gR=m.r; gB=T*m.n.x+B*m.n.y; }
else if(k<15.5){ /* window: colour carries its size and its number, uv the place in it in metres */ vec2 sz=base.rg*8.; float id=fract(vI+base.b*7.31); vec3 d=normalize(vWp-cameraPosition),N=normalize(vWn),Tw=normalize(cross(vec3(0.,1.,0.),N)); float cv=0.; vec3 cc,o=fk>.12?shop(vU,sz,id,vec3(dot(d,Tw),d.y,-dot(d,N)),uDay,uNight,cc):room(vU,sz,id,vec3(dot(d,Tw),d.y,-dot(d,N)),uDay,step(fract(id*5.77+.3),uLit)*uNight,cv,cc); float lt=step(fract(id*5.77+.3),uLit)*uNight*step(fk,.12); gE=(o*(1.-cv)+cc*cv*lt*vec3(1.,.66,.36)*.34)*.86; gCv=cv; col=cc*cv*.62+vec3(.012); gR=.045; vec2 wv=vec2(texture2D(uN,vWp.xy*vec2(.21,.17)+vWp.z*.19).r,texture2D(uN,vWp.zy*vec2(.19,.23)+vWp.x*.17+.4).r)-.5; gB=Tw*wv.x*.05+vec3(0.,1.,0.)*wv.y*.05; }
else if(k<17.5){ /* car paint */ col=base; gR=.13+.10*n2*step(vWp.y,.6); float g=max(base.r,max(base.g,base.b))-min(base.r,min(base.g,base.b)); gM=.35*step(g,.05)*step(.12,base.r); }
else if(k<18.5){ /* dressed stone; .25: deep joints of a rusticated ground floor */ float ru=step(.12,fk); vec2 bs=mix(vec2(.8,.425),vec2(1.067,.486),ru),u=q/bs; u.x+=.5*mod(floor(u.y),2.); vec2 id=floor(u),f=fract(u)*bs,e=min(f,bs-f); float jw=mix(.005,.015,ru),far=smoothstep(.02,.12,fwidth(q.x)+fwidth(q.y)),j=1.-smoothstep(jw*.6,jw*1.8,min(e.x,e.y)); float v=texture2D(uN,(id*vec2(7.,13.)+.5)/256.).a; m=mt(0,q+v*3.,qx,qy); col=base*mix(vec3(1.),m.c,.8)*(.86+.24*v)*wash*mix(1.,.6,foot)*(1.-j*mix(.30,.34,ru)*(1.-.5*far)); gR=m.r+.1; vec2 s=(1.-smoothstep(jw,jw*2.4,e))*sign(f-bs*.5)*mix(.4,.8,ru)*(1.-far); gB=T*(m.n.x+s.x)+B*(m.n.y+s.y); }
else if(k<19.5){ /* glazed tiles */ vec2 bs=vec2(.227,.106),u=q/bs,id=floor(u),f=fract(u)*bs,e=min(f,bs-f); float far=smoothstep(.015,.07,fwidth(q.x)+fwidth(q.y)),j=(1.-smoothstep(.002,.006,min(e.x,e.y)))*(1.-far); vec4 h=texture2D(uN,(id*vec2(5.,11.)+.5)/256.); col=base*mix(.84+.3*h.a,1.,far*.7)*wash*mix(1.,.7,foot); col=mix(col,vec3(.30,.29,.27)*(.6+.5*n2),j*.8); gR=mix(.24+.14*n2,.9,j); gB=(T*(h.r-.5)+B*(h.g-.5))*.10*(1.-far); }
else if(k<20.5){ /* corrugated sheet; .25: slats of a roller or a louvre */ float ho=step(.12,fk),x=mix(q.x/.076,q.y/.068,ho)*6.2832,far=smoothstep(1.2,3.6,fwidth(x)); float s=sin(x),c=cos(x); float rust=smoothstep(.60,.78,stk*.6+n1*.35+foot*.25)*(1.-ho); col=base*(.86+.2*n2)*mix(.80+.22*s,.86,far)*mix(1.,.8,foot); col=mix(col,vec3(.17,.065,.028)*(.7+.6*n2),rust*.75); gR=mix(.55+.2*n2,.95,rust); gB=(ho>.5?B:T)*-c*.75*(1.-far); }
else if(k<21.5){ /* cloth: weave close by, soft folds, and the sun shines through */ vec2 wq=q*58.; float fw=1.-smoothstep(.25,.9,max(fwidth(wq.x),fwidth(wq.y))); float we=sin(wq.x*3.1416)*sin(wq.y*3.1416); col=base*(.86+.22*n2)*(1.+.10*we*fw); gR=.93; gTh=1.; gB=(T*(texture2D(uN,q*.37).r-.5)+B*(texture2D(uN,q*.29+.5).r-.5))*.5; }
/* landmarks in floodlight: warm light from the ground, brightest on walls and under ledges */
if(fk<-.1&&uNight>.01){ float fl=clamp(.60-.75*normalize(vWn).y,0.,1.25)*(.50+.95*n1)*mix(.62,1.,an.x)*mix(1.,.55,smoothstep(20.,95.,vWp.y)); gE+=col*vec3(1.,.63,.29)*fl*uNight*1.15; }
/* rain: darker, smoother, water on flat tops */
if(uWet>.01&&k!=15.&&k!=4.){ float w=uWet*(an.y>.7?1.:.55+.45*stk),po=smoothstep(.3,.9,gR); col*=1.-.42*w*po; gR=mix(gR,min(gR,.32),w*.75); }
diffuseColor.rgb=col;`;

/** cloth swings in the wind; how far is in the fraction of its kind */
const CLOTH = `#include <begin_vertex>
if(seed>20.9&&seed<21.5){
#ifdef USE_INSTANCING
 vec3 wo=(instanceMatrix*vec4(position,1.)).xyz;
#else
 vec3 wo=position;
#endif
 float g=(.35+.65*(.5+.5*sin(uT*.55+wo.x*.06+wo.z*.045)))*(seed-21.)*2.5; transformed+=objectNormal*sign(objectNormal.x+objectNormal.z*.37+1e-4)*g*(.075*sin(uT*1.7+wo.x*1.1+wo.z*1.3)+.03*sin(uT*4.1+wo.x*3.7+wo.z*2.9+wo.y*2.)+.05); }`;
/** sunlight that comes through cloth from behind, unless something else keeps the sun away */
const THRU = `#include <lights_fragment_end>
#ifdef SUNX
if(gTh>0.){ vec3 sL=directionalLights[0].direction; float bk=max(0.,-dot(normal,sL)); if(bk>0.){ vec3 sw=transformNormalByInverseViewMatrix(sL,viewMatrix); reflectedLight.directDiffuse+=diffuseColor.rgb*mix(vec3(1.),diffuseColor.rgb/max(.05,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))),.5)*directionalLights[0].color*bk*.42*RECIPROCAL_PI*glWide(vWp+sw*1.3,vec3(0.),0.); } }
#endif`;
let plain: THREE.MeshStandardMaterial | null = null;
/** what a kind of surface does to its vertex colour on average, and how strongly it glows (negative: glow per unit of colour) */
export const kindAvg = (k: number): [number, number, number, number] => { const n = facU.night.value; return k === K.lamp ? [1, 1, 1, -(0.05 + 6 * n)] : k === K.neon ? [0.3, 0.3, 0.3, -(1.2 + 3.2 * n)] : k === K.brick ? [0.9, 0.9, 0.9, 0] : k === K.stripe || k === K.cloth ? [0.9, 0.9, 0.9, 0] : k === K.stone || k === K.plaster ? [0.86, 0.86, 0.86, 0] : k === K.room ? [0, 0, 0, 0] : [0.92, 0.92, 0.92, 0]; };
/** one material for all scenery: the vertex decides whether it is stone, brick, glass, tiles... */
export function sceneryMaterial() {
  if (plain) return plain; const m = (plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })); m.userData.shared = true; m.userData.avg = kindAvg;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, MU, { uN: { value: noiseTex() }, uNight: facU.night, uLit: facU.lit, uDay: facU.day, uWorn: facU.worn, uWet: facU.wet, uSeaY: facU.sea, uT: facU.t });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;\n' + V_COMMON).replace('#include <begin_vertex>', CLOTH).replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb=color.r>1.5?(color.rgb-2.)*instanceColor.rgb:min(color.r,min(color.g,color.b))>.985?instanceColor.rgb:color.rgb;\n#endif').replace('#include <fog_vertex>', `#include <fog_vertex>\nvK=seed; vU=uv;
      #ifdef USE_INSTANCING
      vWp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; vWn=mat3(modelMatrix)*mat3(instanceMatrix)*normal; vI=fract(dot(instanceMatrix[3].xyz,vec3(.1173,.3719,.2331)));
      #else
      vWp=(modelMatrix*vec4(position,1.)).xyz; vWn=mat3(modelMatrix)*normal; vI=0.;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK; varying vec3 vWp,vWn; varying vec2 vU; flat varying float vI; uniform sampler2D uN; uniform float uNight,uLit,uDay,uWorn,uWet,uSeaY; float gR,gM,gCv,gTh; vec3 gB,gE;\n${MAT_GLSL}\n${ROOM_GLSL}`)
      .replace('#include <color_fragment>', SCENERY + '\n{ float al=smoothstep(uSeaY+1.1,uSeaY+.2,vWp.y+(texture2D(uN,vWp.xz*.21+vWp.y*.1).g-.5)*.7)*step(vWp.y,-.03); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.022,.028,.015),al*.85); gR=mix(gR,.35,al); }').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(gB,0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;').replace('#include <lights_fragment_end>', THRU);
  }; m.customProgramCacheKey = () => 'scenery8'; return m;
}

// ---------------------------------------------------------------- ground
const GROUND = `
vec2 p=vWp.xz,qx=dFdx(p),qy=dFdy(p); vec3 base=vColor.rgb,col=base; float k=floor(vK+.5),dist=length(vWp-cameraPosition),near=1.-smoothstep(8.,45.,dist); vec4 n1=texture2D(uN,p*.013),n2=texture2D(uN,p*.11+.3),n3=texture2D(uN,p*.62); Mt m; gR=.9; gB=vec2(0.); float hp=.5,pud=0.; int ik=int(k+.5);
float big=texture2D(uN,p*.0023+.17).r; float macro=(.80+.42*mix(n1.r,n2.r,.45))*(.84+.32*big);
if(k<.5){ m=mtR(uN,18,p,qx,qy); col=base*m.c*macro; vec2 pc=floor(p/vec2(5.3,3.1)),pf=fract(p/vec2(5.3,3.1))*vec2(5.3,3.1); vec4 pr=texture2D(uN,(pc*3.+.5)/256.); vec2 a=.25+pr.rg*1.2,b=a+vec2(.6+2.2*pr.b,.5+1.2*pr.a); float on=step(.80,pr.a),ins=on*step(a.x,pf.x)*step(pf.x,b.x)*step(a.y,pf.y)*step(pf.y,b.y),e=min(min(abs(pf.x-a.x),abs(pf.x-b.x)),min(abs(pf.y-a.y),abs(pf.y-b.y))); col*=1.-.24*ins; float seam=on*smoothstep(.035,.012,e)*step(a.x-.03,pf.x)*step(pf.x,b.x+.03)*step(a.y-.03,pf.y)*step(pf.y,b.y+.03); float cr=texture2D(uN,p*.052+.035*n2.rg).b,ck=smoothstep(.955,.985,cr)*smoothstep(.45,.6,n1.g+n1.r*.3); col=mix(col,vec3(.013),max(ck*.85,seam*.8)*mix(.5,1.,near)); col*=1.-.35*smoothstep(.68,.78,texture2D(uN,p*.071+.5).r); gR=clamp(m.r+.14-seam*.35,.2,1.); gB=m.n*(1.-ins*.4); hp=m.h; pud=.55; }
else if(k<1.5){ m=mt(19,p,qx,qy); col=base*m.c*macro*(.9+.2*n3.g); gR=m.r; gB=m.n; hp=m.h; pud=.5; }
else if(k<2.5){ m=mt(20,p,qx,qy); col=base*m.c*macro; gR=m.r; gB=m.n; hp=m.h; pud=.4; }
else if(k<3.5){ m=mtR(uN,21,p,qx,qy); vec2 wn=vec2(texture2D(uN,p*.23).g-texture2D(uN,p*.23+vec2(.01,0.)).g,texture2D(uN,p*.23).g-texture2D(uN,p*.23+vec2(0.,.01)).g); col=base*mix(vec3(1.),m.c,.7)*(.84+.3*n2.r); gR=.97; gB=m.n*.8+wn*1.4; pud=.2; float ws=smoothstep(uSeaY+.30,uSeaY+.10,vWp.y+(n2.g-.5)*.12); col*=1.-.52*ws; gR=mix(gR,.32,ws); gB*=1.-.75*ws; }
else if(k<4.5){ m=mtR(uN,22,p,qx,qy); float t=n1.r*.55+n2.g*.45; col=base*pow(m.c,vec3(1.15))*mix(.7,1.4,t); col=mix(col,col*vec3(1.45,1.2,.75),smoothstep(.52,.75,n1.r)*.55); float w=smoothstep(.66,.80,n2.r*.6+n3.g*.4+(.5-m.h)*.15); if(w>0.){ Mt d=mtR(uN,23,p,qx,qy); col=mix(col,vec3(.135,.105,.066)*d.c,w*.8); m.n=mix(m.n,d.n,w*.8); } gR=.95; gB=m.n; pud=.25; }
else if(k<5.5){ m=mtR(uN,23,p,qx,qy); Mt g=mtR(uN,24,p+3.7,qx,qy); float w=smoothstep(-.09,.09,(n1.g*.45+n2.g*.55-.53)*1.1+(g.h-m.h)*.32); vec3 a=base*m.c,b=base*mix(vec3(1.),vec3(1.04,1.,.94),.6)*g.c*.98; col=mix(a,b,w)*macro; gB=mix(m.n,g.n,w); gR=mix(m.r,g.r+.12,w); hp=mix(m.h,g.h,w); float gr=smoothstep(.60,.70,n1.r*.55+n2.g*.4+n3.g*.12+(big-.5)*.5*smoothstep(60.,160.,dist)); if(gr>0.){ Mt s=mtR(uN,22,p,qx,qy); float gg=gr*smoothstep(.25,.6,s.h+gr*.5); col=mix(col,vec3(.085,.105,.036)*s.c*1.15,gg); gB=mix(gB,s.n,gg); gR=mix(gR,.93,gg); } pud=.8; }
else if(k<6.5){ m=mt(26,p,qx,qy); float w=sin(p.y*1.15+1.25*sin(p.x*.92)),a=smoothstep(-.07,.07,w+(m.c.g-1.)*.05); col=mix(vec3(.050,.050,.052),vec3(.62,.60,.55),a)*mix(vec3(1.),m.c,.8)*macro; gR=m.r-.1; gB=m.n; hp=m.h; pud=.4; }
else if(k<7.5){ m=mtR(uN,18,p*1.4,qx*1.4,qy*1.4); float wo=smoothstep(.42,.62,n3.g*.45+m.h*.35+n2.r*.25); col=base*mix(vec3(1.),m.c,.6)*(.86+.22*n2.g)*mix(.62,1.,wo); gR=.62; gB=m.n*.7; hp=m.h; pud=.5; }
else if(k<8.5){ m=mtR(uN,0,p,qx,qy); vec2 r=vec2(1.,1.732),h=r*.5,u=p/.21; vec2 a=mod(u,r)-h,b=mod(u-h,r)-h,g=dot(a,a)<dot(b,b)?a:b,id=u-g,ag=abs(g); float d=max(dot(ag,normalize(r)),ag.x),v=texture2D(uN,(floor(id*3.)+.5)/256.).a,j=smoothstep(.45,.488,d); col=base*mix(vec3(1.),m.c,.8)*(.80+.38*v)*macro; col=mix(col,base*.46,j*mix(.35,1.,near)); gR=mix(m.r+.12,.95,j); gB=m.n+normalize(g+1e-5)*smoothstep(.40,.47,d)*.35*(1.-smoothstep(.006,.03,length(qx)+length(qy)))+(vec2(v,fract(v*7.3))-.5)*.05; hp=1.-j; pud=.45; }
else if(k<9.5){ gR=.1; }
else { m=mt(25,p.yx,qx.yx,qy.yx); float br=smoothstep(.22,.42,m.h); m.c=min(m.c,vec3(m.c.r*1.05)); /* colours are relative to red bricks: grey joints would come out blue */ col=mix(vec3(.16,.14,.11),base*m.c,br)*macro; gR=mix(.95,m.r+.2,br); gB=m.n.yx; hp=m.h; pud=.45; }
/* rain: soaked, darker, and standing water where the ground lies low */
${RAIN_GLSL}
if(uSnow>.01){ float sn=smoothstep(.2,.55,n2.r*.5+n1.r*.35+uSnow*.35)*(k<.5?.55:.95); col=mix(col,vec3(.78,.83,.9),sn); gR=mix(gR,.85,sn); gB*=1.-.7*sn; }
diffuseColor.rgb=col;`;
const groundAvg = (k: number): [number, number, number, number] => (k === G.wave ? [0.4, 0.4, 0.4, 0] : [0.92, 0.92, 0.92, 0]);
export function groundMaterial(o: { wet?: number; snow?: number; mirror?: boolean } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); m.userData.avg = groundAvg; m.defines = { ...m.defines, GLGROUND: '', ...(o.mirror ? { GLMIRROR: '' } : {}) }; m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, MU, { uN: { value: noiseTex() }, uWet: { value: o.wet ?? 0 }, uSnow: { value: o.snow ?? 0 }, uT: facU.t, uSeaY: facU.sea }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed; varying float vK; varying vec3 vWp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvK=seed; vWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK; varying vec3 vWp; uniform sampler2D uN; uniform float uWet,uSnow,uT,uSeaY; float gR,gWl=0.; vec2 gB;\n${MAT_GLSL}`).replace('#include <color_fragment>', GROUND).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gB.x,1.,gB.y,0.)).xyz);');
  }; m.customProgramCacheKey = () => 'ground6' + (o.mirror ? 'm' : ''); return m;
}
export const waterU = { t: facU.t };
/** sea or river: colour of the depths; a shore is a line x*nx + z*nz = at where the sand starts to fall */
export interface Sea { col: string; y: number; amp: number; dull?: number; shore?: { nx: number; nz: number; at: number; slope: number; sand: string } | null }
/** height of the sea bed in front of a beach, the same in the shader and for the mesh of the sand */
export const seaBed = (s: number, along: number, slope: number) => -Math.max(s, 0) * slope * (1 + 0.32 * Math.sin(along * 0.061 + 1) + 0.18 * Math.sin(along * 0.153 + 2.3));
export function waterMaterial(o: Sea, waves: Waves, mirror = false) {
  const m = new THREE.MeshStandardMaterial({ color: o.col, roughness: 0.09, metalness: 0 }), S = o.shore; m.userData.water = true; m.defines = { ...m.defines, ...(mirror ? { GLMIRROR: '' } : {}), ...(S ? { SHORE: '' } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uN: { value: noiseTex() }, uT: waterU.t, uWav: { value: waves.rt.texture }, uSea: { value: new THREE.Vector4(waves.size, o.amp, o.y, o.dull ?? 0) }, uShore: { value: new THREE.Vector4(S?.nx ?? 0, S?.nz ?? 0, S?.at ?? 0, S?.slope ?? 0) }, uSand: { value: new THREE.Color(S?.sand ?? '#c9a878') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform sampler2D uN,uWav; uniform float uT; uniform vec4 uSea,uShore; uniform vec3 uSand; float wR=.05,wF=0.; vec2 wS=vec2(0.);')
      .replace('#include <color_fragment>', `{ vec2 p=vWp.xz; float d=length(vWp-cameraPosition),dep=30.,out_=1e3,calm=1.; vec4 lo=texture2D(uN,p*.004+uT*.0011);
#ifdef SHORE
 float al=dot(p,vec2(-uShore.y,uShore.x)); out_=dot(p,uShore.xy)-uShore.z; float bed=-max(out_,0.)*uShore.w*(1.+.32*sin(al*.061+1.)+.18*sin(al*.153+2.3)),ph=al*.05+lo.g*5.; float lev=uSea.z+.055*sin(uT*.62+ph)+.03*sin(uT*1.07-ph*1.7)+.02*(texture2D(uN,p*.05).g-.5); dep=lev-bed; if(out_<0.||dep<0.) discard; calm=smoothstep(0.,1.1,dep);
#endif
 vec4 a=texture2D(uWav,p/uSea.x),b=texture2D(uWav,vec2(p.y,-p.x)/(uSea.x*.283)+.37); float gust=.55+.9*lo.r; wS=(a.xy*calm+b.xy*.5)*uSea.y*gust; float va=(max(0.,a.z-dot(a.xy,a.xy))+.25*max(0.,b.z-dot(b.xy,b.xy)))*uSea.y*uSea.y*gust*gust; wR=pow(.0009+va*1.1,.25);
 vec3 deep=diffuseColor.rgb,c=deep*(.8+.5*lo.r);
#ifdef SHORE
 vec3 bedc=uSand*.62*(.8+.4*texture2D(uN,p*.3+wS*.4).g); c=mix(c,bedc*exp(-dep*vec3(1.9,.55,.42))+c*(1.-exp(-dep*.55)),1.); c+=vec3(.0,.075,.07)*(1.-exp(-dep*.9))*exp(-dep*.42);
 float br=smoothstep(26.,7.,out_)*smoothstep(1.5,4.,out_),fz=out_*.62+uT*1.05+lo.g*7.+.6*sin(al*.07),cr=pow(max(0.,sin(fz)),7.),run=smoothstep(.35,.62,texture2D(uN,vec2(al*.013+uT*.004,floor(fz/6.2832)*.37)).r); float l1=texture2D(uN,p*.19+vec2(uT*.02,0.)).b,l2=texture2D(uN,p*.47-uT*.013).b,lace=smoothstep(.42,.9,l1*.6+l2*.5); wS+=uShore.xy*cos(fz)*.16*br*run; wF=br*run*(cr*(.35+.9*lace)+smoothstep(-.2,1.,sin(fz-1.1))*.35*lace); float ed=smoothstep(.10,.0,dep)*(.45+.6*lace)+smoothstep(.34,.05,dep)*lace*.55; wF=clamp(max(wF,ed),0.,1.)*smoothstep(0.,.012,dep);
#endif
 diffuseColor.rgb=mix(c,vec3(.82,.86,.86),wF); wR=mix(wR,.85,wF); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(wR,.05,1.);').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(-wS.x,1.,-wS.y,0.)).xyz);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=(1.-.45*uSea.w)*(1.-wF);\n/* light that enters murky water comes out metres away: shadows on it are faint */\nreflectedLight.directDiffuse*=mix(' + (S ? '.8' : '.32') + ',1.,wF); reflectedLight.indirectDiffuse*=mix(' + (S ? '1.1' : '1.5') + ',1.,wF);');
  }; m.customProgramCacheKey = () => 'water6' + (S ? 's' : '') + (mirror ? 'm' : ''); return m;
}
