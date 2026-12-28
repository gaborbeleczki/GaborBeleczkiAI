const GLSL = {};
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
uniform mat4 uVP; uniform vec3 uCam, uCtr; uniform mat3 uRot; uniform float uIor, uTime, uNight;
uniform vec3 uKeyDir, uKey, uSky, uGnd, uWallA, uWallB, uTable, uDisc, uDiscDir;
uniform vec3 uFwPos[3], uFwCol[3]; uniform float uHop;
#define PI 3.14159265
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
`;
// The lens. For a point P inside the liquid, find where on the glass the light leaves to reach the camera
// (Snell's law, solved in the plane through camera, centre and P) and place the vertex on that line of sight.
const LENS = `
float gEdge=0.;                                // 1 where a point hides in the ball's blind rim
vec4 lens(vec3 P){
  vec3 co=uCam-uCtr; float D=length(co); vec3 a=co/D, p=P-uCtr; float z=dot(p,a); vec3 q=p-z*a; float x=length(q);
  if(x<1e-5) return uVP*vec4(P,1.);
  vec3 e=q/x; vec2 C=vec2(0.,D), S, T; float lo=0., hi=min(acos(1./D)*.985, 1.19), t=0., fl=1., fh=-1.;
  for(int i=0;i<13;i++){
    t = i<7 ? .5*(lo+hi) : clamp(mix(lo,hi,fl/(fl-fh)), lo, hi);
    S=vec2(sin(t),cos(t)); T=refract(normalize(S-C),S,1./uIor);
    vec2 r=vec2(x,z)-S; float f=T.y*r.x-T.x*r.y;      // which side of the refracted ray is P on?
    if(f<0.){ lo=t; fl=-f; } else { hi=t; fh=-f; }
  }
  gEdge=smoothstep(.94,.995,t/min(acos(1./D)*.985,1.19)); vec2 d=S-C; float l=length(d); d/=l; l+=length(vec2(x,z)-S);
  return uVP*vec4(uCam+(e*d.x+a*d.y)*l,1.);
}`;
// The room around the globe, as one function of a ray: used directly, through the ball, and in reflections.
const ROOM = `
uniform sampler2D uCaus;
const float TY=-1.1;
vec3 wall(vec3 rd){
  vec3 c=mix(uWallB,uWallA,smoothstep(-.25,.55,rd.y));
  float d=acos(clamp(dot(normalize(rd),uDiscDir),-1.,1.));
  c+=uDisc*.10*exp(-d*2.6);
  return mix(c,uDisc,smoothstep(.1220,.1200,d));
}
vec3 room(vec3 ro, vec3 rd){
  vec3 c=wall(rd);
  if(rd.y<-.001){
    float t=(TY-ro.y)/rd.y; vec3 p=ro+rd*t; float r=length(p.xz);
    vec3 L=uKeyDir; vec3 o=vec3(uCtr.x,0.,uCtr.z);
    vec3 q=p-vec3(o.x,uCtr.y,o.z); float k=max(-dot(q,L),0.), d=length(q+L*k);
    float glass=smoothstep(1.02,.93,d);
    q=p-vec3(o.x,uCtr.y-.72,o.z); k=max(-dot(q,L),0.); vec3 m=q+L*k; m.y*=1.25; float wood=smoothstep(1.2,.92,length(m));
    float contact=exp(-max(length(p.xz-o.xz)-1.12,0.)*(4.5-2.*uHop))*(1.-.6*uHop);
    float caus=texture(uCaus,p.xz/8.+.5).r*(1.-wood);
    float lit=(1.-wood*.85)*(1.-glass*.62)+caus*1.0;
    vec3 tcol=uTable*(uKey*(.30*lit)+uSky*.62*(1.-.72*contact)+uGnd*.18);
    tcol+=uTable*vec3(1.,.55,.22)*uNight*.10*exp(-max(r-1.1,0.)*1.6);
    for(int i=0;i<3;i++){ vec3 f=uFwPos[i]-p; tcol+=uTable*uFwCol[i]*.05/(1.+dot(f,f)); }
    c=mix(tcol,c,smoothstep(2.6,8.5,r));
  }
  return c;
}
vec3 studio(vec3 rd, float s){                        // what polished things see: the room plus its window
  vec3 c = rd.y<-.02 ? mix(uTable*(uSky*.6+uKey*.25),wall(rd),smoothstep(-.5,-.02,rd.y)) : wall(rd);
  vec3 W=normalize(vec3(uKeyDir.x,uKeyDir.y*.9,uKeyDir.z+.35)), U=normalize(cross(vec3(0,1,0),W)), V=cross(W,U);
  float f=dot(rd,W); vec2 q=vec2(dot(rd,U),dot(rd,V))/max(f,.01), a=abs(q);
  float w=step(0.,f)*smoothstep(.30+s,.28-s,a.x)*smoothstep(.42+s,.40-s,a.y)*(s>.05?.8:smoothstep(.014,.024,a.x)*smoothstep(.014,.024,abs(a.y-.13)));
  c+=w*min(uKey*2.2+uSky*1.8+.25,vec3(3.2));
  vec3 W2=normalize(vec3(-uKeyDir.x*1.1,.25,.75)), U2=normalize(cross(vec3(0,1,0),W2)), V2=cross(W2,U2); f=dot(rd,W2); a=abs(vec2(dot(rd,U2),dot(rd,V2))/max(f,.01));
  return c+step(0.,f)*smoothstep(.08+s,.05-s,a.x)*smoothstep(.75,.55,a.y)*(uSky*1.3+.06);
}`;
const TRI = `void main(){ vec2 p=vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.; vUv=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;

GLSL.bg = [HEAD + `out vec2 vUv;` + TRI, HEAD + ROOM + `in vec2 vUv; out vec4 o; uniform mat4 uInv;
void main(){ vec4 q=uInv*vec4(vUv*2.-1.,1.,1.); o=vec4(room(uCam,normalize(q.xyz/q.w-uCam)),1.); }`];

GLSL.city = [HEAD + LENS + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec4 aK; layout(location=4) in vec2 aU;
uniform mat4 uModel; uniform float uMirror; uniform mat4 uShVP; uniform bool uShadowPass;
out vec3 vW,vL,vN,vC,vB; out vec4 vS; out vec2 vU; flat out vec3 vK;
void main(){
  vL=(uModel*vec4(aP,1.)).xyz; vL.y+=${GROUND}; vW=uRot*vL+uCtr; vN=uRot*(mat3(uModel)*aN); vC=aC; vK=aK.xyz; vU=aU;
  int b=gl_VertexID%3; vB=vec3(b==0,b==1,b==2);
  if(uShadowPass){ gl_Position=uShVP*vec4(vW,1.); return; }
  vS=uShVP*vec4(vW+vN*.006,1.);
  vec3 q=vL; if(uMirror>.5) q.y=2.*${(GROUND + WATER).toFixed(4)}-q.y;
  gl_Position=lens(uRot*q+uCtr);
}`, HEAD + `
in vec3 vW,vL,vN,vC,vB; in vec4 vS; in vec2 vU; flat in vec3 vK; out vec4 o;
uniform sampler2DShadow uShadow; uniform sampler2D uMaps, uAcc; uniform float uMirror; uniform bool uWire; uniform bool uShadowPass;
float shade(){ vec3 p=vS.xyz/vS.w*.5+.5; float s=0.; for(int i=0;i<9;i++) s+=texture(uShadow,vec3(p.xy+vec2(i%3-1,i/3-1)*.00075,p.z-.0012)); return s/9.; }
// a grid of windows; returns glass coverage and how brightly each is lit
vec2 panes(vec2 uv, vec2 cell, vec2 half_, float arch, float odds, float seed){
  vec2 g=uv/cell, id=floor(g), f=fract(g)-vec2(.5,.45); vec2 w=fwidth(g);
  float top=arch*(abs(f.x)/half_.x)*(abs(f.x)/half_.x)*.22;
  float cov=smoothstep(half_.x+w.x,half_.x-w.x,abs(f.x))*smoothstep(half_.y+w.y,half_.y-w.y,abs(f.y)+(f.y>0.?top:0.));
  float far=smoothstep(.35,.9,max(w.x,w.y)); cov=mix(cov,4.*half_.x*half_.y,far);
  float h=hash(id+seed*7.3); return vec2(cov,cov*mix(step(h,odds)*(.55+.9*fract(h*17.)),odds,far));
}
void main(){
  if(uShadowPass) return;
  if(uMirror>.5 && vL.y<${(GROUND + WATER).toFixed(4)}) discard;
  if(uWire){ vec3 w=fwidth(vB), a=smoothstep(vec3(0.),w*1.2,vB); float e=1.-min(min(a.x,a.y),a.z); if(e<.08) discard; o=vec4(mix(vec3(.75),vC*1.4+.15,.55)*e*(.5+.5*uNight)+e*.15,1.); return; }
  int k=int(vK.x+.5); vec3 N=normalize(vN), V=normalize(uCam-vW), alb=vC, em=vec3(0.); if(dot(N,V)<0.) N=-N;
  vec2 muv=vL.xz*.5+.5; vec4 mp=texture(uMaps,muv); float y=vL.y+${-GROUND};
  float ao=1.-.62*smoothstep(0.,.075,mp.g-y); float rough=1.;
  vec3 warm=vec3(1.,.56,.22), gold=vec3(1.,.62,.27);
  if(k==4||k==6){ float tw=k==6? .55+.6*sin(uTime*(1.5+fract(vK.y*.37)*2.)+vK.y*2.4):1.; em=vC*(.12+uNight*(k==6?4.2:(vK.y>0.?1.9:4.6))*max(tw,.12)); alb*=.5; }
  if(k==1){ vec2 w=vK.y<.5? panes(vU,vec2(.0163,.0262),vec2(.25,.33),1.,.72,vK.y):panes(vU,vec2(.0135,.034),vec2(.18,.32),1.,.8,vK.y); alb=mix(alb,vec3(.10,.09,.10),w.x*.85); em+=warm*w.y*uNight*2.3; }
  if(k==2){ vec2 w=vU.y>.007? panes(vU,vec2(.0142,.0168),vec2(.24,.30),0.,.46,vK.y):vec2(0.); alb=mix(alb,vec3(.11,.12,.15),w.x*.85); em+=mix(warm,vec3(1.,.72,.42),fract(vK.y))*w.y*uNight*2.2; }
  if(k==8){ float z=abs(fract(vU.x*26.)-.5)*2.; float b=fract(vU.y*34.+z*.8); alb=b<.33?vec3(.72,.33,.10):b<.62?vec3(.12,.34,.22):vec3(.84,.74,.52); }
  if(k==9){ vec2 w=panes(vU+vec2(0.,.0005),vec2(.0085,.0095),vec2(.36,.30),0.,1.,0.); alb=mix(alb,vec3(.12,.13,.15),w.x*.9); em+=vec3(1.,.78,.5)*w.x*uNight*1.8; }
  float snow=0., acc=texture(uAcc,muv).r;
  if(k==5){ float s=vU.x, dug=smoothstep(.060,.052,s)*smoothstep(.004,.008,s);
    float rail=(smoothstep(.0017,.0008,abs(s-.0265))+smoothstep(.0017,.0008,abs(s-.0335)))*step(vL.z,.46)*step(-.02,vL.x-.0+smoothstep(.2,-.2,vL.z)*2.);
    vec3 stoneC=vec3(.36,.33,.34); float cover=smoothstep(.0,.9,acc);
    alb=mix(vC,mix(stoneC,vC,.18+.55*cover),dug); alb=mix(alb,vec3(.12,.11,.12),rail*.75*(1.-.5*cover)*dug);
    alb=mix(alb,vec3(.40,.36,.34),smoothstep(.012,-.002,s)); snow=(1.-dug*.6);
  } else if(k!=4&&k!=6){ float up=smoothstep(.22,.62,N.y)*smoothstep(-.035,-.004,y-mp.r); snow=up*smoothstep(.02,.75,acc*(.7+.6*hash(floor(vL.xz*420.)))); alb=mix(alb,vec3(.93,.94,.97),snow); }
  float ndl=max(dot(N,uKeyDir),0.), sh=ndl>0.?shade():0.;
  vec3 c=alb*uKey*ndl*sh*.62;
  c+=alb*mix(uGnd,uSky,N.y*.5+.5)*ao*.62;
  c+=alb*uSky*.28*max(dot(N,V),0.)*ao;
  float hg=exp(-max(y-(k==5?vU.y:0.),0.)/.055);
  c+=alb*warm*mp.b*uNight*hg*(.35+.65*max(N.y,0.))*.62;
  // floodlights from below: strongest near the ground, catching what faces outwards
  c+=alb*gold*vK.z*uNight*(1.-.8*max(N.y,0.))*(.26+1.15*exp(-y/.13))*mix(.42,1.,abs(N.z))*.74;
  for(int i=0;i<3;i++){ vec3 d=uFwPos[i]-vW; float r2=dot(d,d); c+=alb*uFwCol[i]*(max(dot(N,d)/sqrt(r2),0.)+.15)*.16/(r2+.06); }
  if(snow>.3){ float g=hash(floor(vL.xz*900.)+floor(vL.y*700.)); vec3 H=normalize(uKeyDir+V); c+=snow*uKey*sh*step(.985,g)*pow(max(dot(normalize(N+(vec3(fract(g*91.),fract(g*57.),fract(g*37.))-.5)*.8),H),0.),24.)*1.6; }
  if(k==7){ vec3 H=normalize(uKeyDir+V); c+=vC*uKey*pow(max(dot(N,H),0.),30.)*sh; }
  o=vec4(c+em,1.);
}`];

GLSL.water = [GLSL.city[0], HEAD + `
in vec3 vW,vL; in vec3 vN,vC,vB; in vec4 vS; in vec2 vU; flat in vec3 vK; out vec4 o; uniform sampler2D uRefl, uMaps; uniform vec2 uRes; uniform bool uWire;
uniform sampler2DShadow uShadow;
float wv(vec2 p){ float t=uTime; return sin(p.x*61.+t*.9+sin(p.y*37.-t*.5)*1.4)*.5+sin(p.y*83.-t*1.1+sin(p.x*51.+t*.4)*1.7)*.5+sin((p.x+p.y)*131.+t*1.7)*.25; }
void main(){
  if(uWire){ vec3 w=fwidth(vB), a=smoothstep(vec3(0.),w*1.2,vB); float e=1.-min(min(a.x,a.y),a.z); if(e<.08) discard; o=vec4(vec3(.25,.55,.7)*e,1.); return; }
  float e=.002; vec2 g=vec2(wv(vL.xz+vec2(e,0.))-wv(vL.xz-vec2(e,0.)),wv(vL.xz+vec2(0.,e))-wv(vL.xz-vec2(0.,e)));
  vec2 uv=gl_FragCoord.xy/uRes; vec3 V=normalize(uCam-vW), N=normalize(uRot*vec3(-g.x*.10,1.,-g.y*.10));
  vec4 r=vec4(0.); for(int i=0;i<5;i++) r+=texture(uRefl,uv+vec2(g.x*.006,g.y*.016)*(1.+float(i-2)*.35)+vec2(0.,float(i-2)*.0022)); r/=5.;
  vec3 sky=mix(uWallB,uWallA,.5)*.75; vec3 refl=mix(sky,r.rgb/max(r.a,.001),r.a);
  float F=.10+.90*pow(1.-max(dot(V,N),0.),3.2);
  vec3 p=vS.xyz/vS.w*.5+.5; float sh=texture(uShadow,vec3(p.xy,p.z-.001));
  vec3 deep=vec3(.035,.115,.13)*(uSky*1.5+uKey*.35*sh)+vec3(.004,.012,.014);
  vec3 H=normalize(uKeyDir+V); o=vec4(mix(deep,refl,clamp(F+.18,0.,1.))+uKey*sh*pow(max(dot(N,H),0.),220.)*2.,1.);
}`];

GLSL.snow = [HEAD + LENS + `
layout(location=0) in vec4 aP; uniform float uPx; uniform sampler2D uMaps; out vec4 vC;
void main(){
  vec3 l=aP.xyz, w=uRot*l+uCtr; gl_Position=lens(w); float s=aP.w*uPx/gl_Position.w*1.33; gl_PointSize=max(s,1.2);
  vec4 mp=texture(uMaps,l.xz*.5+.5); float y=l.y+${-GROUND}, id=float(gl_VertexID), tw=pow(.5+.5*sin(uTime*(1.+fract(id*.618)*3.)+id),12.);
  vec3 c=uSky*.95+uKey*(.55+1.1*tw)+vec3(1.,.56,.22)*uNight*(mp.b*.5*exp(-max(y,0.)/.06)+.16*exp(-max(y,0.)/.3));
  for(int i=0;i<3;i++){ vec3 d=uFwPos[i]-w; c+=uFwCol[i]*.13/(dot(d,d)+.05); }
  vC=vec4(c*.95,min(1.,s*s/1.44)*(1.-gEdge));
}`, HEAD + `in vec4 vC; out vec4 o; void main(){ vec2 p=gl_PointCoord*2.-1.; float a=smoothstep(1.,.35,length(p))*vC.a; o=vec4(vC.rgb*a,a); }`];

GLSL.flow = [HEAD + LENS + `layout(location=0) in vec4 aP; out float vM; void main(){ vM=aP.w; gl_Position=lens(uRot*aP.xyz+uCtr); }`,
HEAD + `in float vM; out vec4 o; void main(){ float m=clamp(vM*1.5,0.,1.); vec3 c=mix(vec3(.10,.42,.85),mix(vec3(.2,1.,.75),vec3(1.,.95,.55),smoothstep(.45,1.,m)),smoothstep(0.,.5,m)); float a=.25+.75*smoothstep(0.,.12,vM); o=vec4(c*a*(.9+uNight*.5),a); }`];

// fireworks: every spark's path is a formula of time, so the graphics card draws the trails unaided
GLSL.fire = [HEAD + LENS + `
layout(location=0) in vec3 aD; uniform vec4 uO; uniform vec4 uC1; uniform vec3 uC2; uniform float uPx, uMirror, uKind; out vec4 vC;
void main(){
  int j=gl_InstanceID; float i=float(gl_VertexID), h=hash(vec2(i,uO.w)), t=uO.w-float(j)*(uKind>1.5?.05:.028), life=uC1.w; vec3 p; float a;
  if(uKind>2.5){ vec3 r=normalize(cross(vec3(0,1,0),uCam-uCtr)); float g=1.-exp(-5.*max(t,0.)); p=uO.xyz+(r*aD.x+vec3(0,1,0)*aD.y)*g+vec3(0.,-.012,0.)*t*t; a=smoothstep(life,life*.62,t+h*.0+fract(i*.618)*.5)*(.55+.6*fract(sin(i*12.9+floor(uTime*14.))*43.7)); }
  else { float sp=uKind>1.5?.20:.27, dr=uKind>1.5?1.9:2.6; p=uO.xyz+aD*sp*(1.-exp(-dr*max(t,0.)))*(uKind>1.5?1.:.9+.2*fract(i*.37)); p.y-=(uKind>1.5?.050:.030)*t*t; a=smoothstep(life,life*.35,t+fract(i*.618)*.3); if(t>life*.5) a*=.4+.9*step(.4,fract(sin(i*7.1+floor(uTime*18.))*91.)); }
  a*=step(0.,t)*pow(1.-float(j)/float(uKind>1.5?14:9),1.6); float r=length(p-uCtr); a*=smoothstep(.97,.9,r);
  vec3 q=p; if(uMirror>.5) q.y=2.*(uCtr.y+${(GROUND + WATER).toFixed(4)})-q.y;
  gl_Position=a>.002?lens(q):vec4(2.,2.,2.,1.); gl_PointSize=max(uPx*(uKind>2.5?(j==0?.0070:.0045):j==0?.0095:.0062)/gl_Position.w,1.5);
  vC=vec4(mix(uC1.rgb,uC2,smoothstep(.1,.9,t/life)+(uKind<1.5?0.:0.))*a*(j==0?5.:2.),1.);
}`, HEAD + `in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord*2.-1.); o=vec4(vC.rgb*smoothstep(1.,.1,d),0.); }`];

GLSL.glass = [HEAD + `out vec3 vP; void main(){ int i=gl_VertexID/6, k=gl_VertexID%6; ivec2 c=ivec2(i%128,i/128)+ivec2(k==1||k==2||k==4,k==2||k==4||k==5);
  float a=float(c.x)/128.*2.*PI, b=float(c.y)/64.*PI; vP=vec3(sin(b)*cos(a),cos(b),sin(b)*sin(a)); gl_Position=uVP*vec4(vP+uCtr,1.); }`,
HEAD + ROOM + `in vec3 vP; out vec4 o; uniform bool uBack;
void main(){
  vec3 N=normalize(vP), ro=N+uCtr, rd=normalize(ro-uCam); float c=-dot(rd,N); if(c<0.) discard;
  float F=.03+.97*pow(1.-c,5.); vec3 T=refract(rd,N,1./uIor); vec3 B=N+T*(-2.*dot(T,N));
  if(uBack){ // the room seen through the whole ball, upside down as in any glass marble
    vec3 X=refract(T,-B,uIor); if(dot(X,X)<.5) X=reflect(T,-B); vec3 bg=room(B+uCtr,normalize(X));
    vec3 body=mix(uWallB,uWallA,.45)*vec3(.80,.78,.84); o=vec4(mix(bg,body,.55)*mix(vec3(1.),vec3(.90,.97,.98),length(B-N)*.5),1.); return;
  }
  vec3 refl=studio(reflect(rd,N),0.);
  vec3 R2=reflect(T,-B), E=R2*(-2.*dot(R2,B))+B, X2=refract(R2,-E,uIor); float cb=max(dot(T,B),0.), F2=.035+.5*pow(1.-cb,4.);
  vec3 ghost=dot(X2,X2)>.5?studio(normalize(X2),0.):vec3(0.);
  float edge=pow(1.-c,3.);
  o=vec4(refl*F*1.15+ghost*F2*.55, clamp(F+edge*.22,0.,1.));
}`];

GLSL.base = [HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=3) in vec4 aK; layout(location=4) in vec2 aU; uniform mat4 uModel;
out vec3 vW,vN; out vec2 vU; out float vK,vY; void main(){ vec3 l=(uModel*vec4(aP,1.)).xyz; vY=l.y; vW=uRot*l+uCtr; vN=uRot*(mat3(uModel)*aN); vU=aU; vK=aK.x; gl_Position=uVP*vec4(vW,1.); }`,
HEAD + ROOM + `in vec3 vW,vN; in vec2 vU; in float vK,vY; out vec4 o; uniform sampler2D uPlate;
vec3 brass(vec3 N, vec3 V, float ao){ vec3 R=reflect(-V,N); float c=max(dot(N,V),0.); vec3 F0=vec3(.93,.62,.27), F=F0+(1.-F0)*pow(1.-c,5.); vec3 H=normalize(uKeyDir+V);
  vec3 s=studio(R,.10); s=mix(s,vec3(dot(s,vec3(.3,.6,.1))),.65)*.85; s=min(s,vec3(1.7))*mix(vec3(1.),vec3(1.3,1.,.72),uNight); return (s*F*.95+F0*(uSky*.25+uKey*max(dot(N,uKeyDir),0.)*.22)+F0*uKey*pow(max(dot(N,H),0.),60.)*.5)*ao; }
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vW); if(dot(N,V)<0.) N=-N; float ao=mix(.35,1.,smoothstep(-1.12,-.86,vW.y))*mix(.55,1.,smoothstep(-.50,-.60,vY)+step(-.505,vY)), k;
  vec3 warm=vec3(1.,.5,.2)*uNight*.10*smoothstep(-.8,-.5,vY);
  if(vK>10.5){ o=vec4(brass(N,V,mix(.6,1.,smoothstep(-1.12,-.95,vW.y)))+warm,1.); return; }
  vec2 q=vec2(vU.x/.40, (vU.y+.775)/.105); vec2 a=abs(q)*vec2(.40,.105); float rd=length(max(a-vec2(.355,.062),0.))-.040; // the engraved plate
  float px=max(fwidth(rd),1e-4); float m=smoothstep(px,-px,rd);
  float c=max(dot(N,V),0.), F=.045+.955*pow(1.-c,5.); vec3 H=normalize(uKeyDir+V);
  float grain=sin(vU.y*70.+sin(vU.x*3.+vU.y*9.)*2.2+hash(floor(vec2(vU.x*300.,vU.y*20.)))*.5)*.5+.5;
  vec3 alb=mix(vec3(.165,.012,.022),vec3(.25,.022,.03),grain*.6);
  vec3 col=alb*(uKey*max(dot(N,uKeyDir),0.)*.9+mix(uGnd,uSky,N.y*.5+.5)*.9)+studio(reflect(-V,N),.004)*F;
  col=col*ao+warm*.5;
  if(m>0.){ vec2 t=q*.5*vec2(1.,1.)+.5; vec2 e=vec2(1./1024.,1./256.)*1.5; float g=texture(uPlate,t).r;
    float gx=texture(uPlate,t+vec2(e.x,0.)).r-texture(uPlate,t-vec2(e.x,0.)).r, gy=texture(uPlate,t+vec2(0.,e.y)).r-texture(uPlate,t-vec2(0.,e.y)).r;
    vec3 T=normalize(cross(vec3(0,1,0),N)), B=cross(N,T); vec3 n=normalize(N+(T*gx+B*gy)*.45);
    float bev=smoothstep(-.010,-.002,rd); n=normalize(n+B*clamp(q.y*1.5,-1.,1.)*bev*.35);
    vec3 p=brass(n,V,1.)*mix(1.,.22,g); col=mix(col,p+warm,m); }
  col*=1.-.55*smoothstep(.012,0.,abs(rd))*(1.-m);
  o=vec4(col,1.);
}`];

GLSL.down = [HEAD + `out vec2 vUv;` + TRI, HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPxl; uniform float uFirst;
void main(){ vec3 c=vec3(0.); for(int i=0;i<16;i++){ vec3 s=min(texture(uT,vUv+(vec2(i%4,i/4)-1.5)*uPxl).rgb,vec3(24.)); if(uFirst>.5){ float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.95,2.2,l); } c+=s; } o=vec4(c/16.,1.); }`];
GLSL.up = [GLSL.down[0], HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPxl;
void main(){ vec3 c=vec3(0.); float w=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float k=float((2-abs(x))*(2-abs(y))); c+=k*texture(uT,vUv+vec2(x,y)*uPxl).rgb; w+=k; } o=vec4(c/w,1.); }`];
GLSL.post = [GLSL.down[0], HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT, uB; uniform vec2 uRes;
void main(){ vec3 c=texture(uT,vUv).rgb+texture(uB,vUv).rgb*.20; vec2 q=(vUv-.5)*vec2(1.,.9); c*=1.-.35*dot(q,q)*1.5;
  float peak=max(c.r,max(c.g,c.b)); vec3 t=c; const float s=.72; if(peak>s){ float n=1.-(1.-s)*(1.-s)/(peak+1.-2.*s); t=mix(c*n/peak,vec3(n),1.-1./(.10*(peak-n)+1.)); } // keep hues, roll off highlights
  t=pow(t,vec3(1./2.2)); t+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014; o=vec4(t,1.); }`];
