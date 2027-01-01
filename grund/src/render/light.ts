import * as THREE from 'three';

/**
 * One lighting layer for every lit surface in the game. The pieces of the three.js standard shader that deal with
 * sun shadows, sky light, reflections and fog are replaced once, here, and every MeshStandardMaterial picks them up:
 *  - sun shadows in two cascades whose edge gets softer with the distance to whatever casts them
 *  - bounce light from a path traced irradiance volume (tools/bake), falling back to the sky's own light
 *  - reflections that go dark where the volume says little light arrives
 *  - haze that takes its colour from the horizon of the sky photo
 *  - the share of direct light per pixel, kept in alpha, so that ambient occlusion never dims the sun
 */
const v4 = (x = 0, y = 0, z = 0, w = 0) => ({ value: new THREE.Vector4(x, y, z, w) });
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
const no3d = new THREE.Data3DTexture(new Uint16Array(4 * 9), 1, 1, 9); no3d.type = THREE.HalfFloatType; no3d.format = THREE.RGBAFormat; no3d.needsUpdate = true;
const no2d = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); no2d.needsUpdate = true;
export const blank2d = no2d;

export const LU = {
  /** irradiance volume: first probe + on/off, extent + slices, (normal offset, reflection damping, reach beyond the edge, gain) */
  uGi: { value: no3d as THREE.Data3DTexture }, uGiA: v4(), uGiB: v4(1, 1, 1, 1), uGiC: v4(0.9, 1, 50, 1),
  /** baked light on the ground: picture, rect (x0, z0, 1/w, 1/h), brightness of its white */
  uGl: { value: no2d as THREE.Texture }, uGlR: v4(0, 0, 1, 1), uGlK: { value: 1 },
  /** closest caster per block: near cascade left, far cascade right */
  uBlk: { value: no2d as THREE.Texture }, uBlkA: v4(100, 100, 40, 40),
  /** tangent of the sun's radius, taps, widest penumbra in metres, number of cascades */
  uSoft: v4(0.012, 5, 0.6, 1),
  /** floodlights stand in for the sun at night: middle of the lit place, full to here, gone from there (0 = everywhere) */
  uPool: v4(0, 0, 0, 0),
  /** shadows of everything that never moves, to the horizon: drawn once. On, depth bias, reach of a tap, push along the normal */
  /** turns the grain of the soft shadows from one frame of a photo to the next */ uJit: { value: 0 },
  /** how this graphics chip compares the four pixels of a block: 0 = row by row, 1 = always against the same pixel, whose place follows */ uQuad: v3(0, 0, 0),
  uWide: { value: null as THREE.Texture | null }, uWideM: { value: new THREE.Matrix4() }, uWideP: v4(0, 0, 0, 0),
  /** horizon colours away from, beside and towards the sun */
  uFogA: v3(0.6, 0.7, 0.8), uFogB: v3(0.6, 0.7, 0.8), uFogC: v3(0.6, 0.7, 0.8),
  /** density per metre, height falloff, ground level, clear distance */
  uFogP: v4(0.001, 0.02, 0, 0), uFogS: v4(1, 0, 0, 0),
  /** picture of the scene seen from below a level mirror, its camera, (on, height, typical distance, pixels per unit slope) */
  uMir: { value: no2d as THREE.Texture }, uMirM: { value: new THREE.Matrix4() }, uMirP: v4(0, 0, 14, 400),
  /** the room the reflections were photographed in: corners and the spot of the camera (w = in use) */
  uBoxA: v4(), uBoxB: v4(), uBoxP: v4(),
};
const giNames = ['uGi', 'uGiA', 'uGiB', 'uGiC', 'uGl', 'uGlR', 'uGlK'] as const, shNames = ['uBlk', 'uBlkA', 'uSoft', 'uPool', 'uJit', 'uQuad', 'uWide', 'uWideM', 'uWideP'] as const, fgNames = ['uFogA', 'uFogB', 'uFogC', 'uFogP', 'uFogS'] as const, mrNames = ['uMir', 'uMirM', 'uMirP', 'uBoxA', 'uBoxB', 'uBoxP'] as const;
export const pick = (...k: (keyof typeof LU)[]) => Object.fromEntries(k.map((n) => [n, LU[n]])) as Record<string, THREE.IUniform>;
export const fogUniforms = () => pick(...fgNames);
/** gives a hand written material (with fog: true) the haze of the scene */
export function hazed<T extends THREE.ShaderMaterial>(m: T): T { m.defines = { ...m.defines, GLHAZE: '' }; Object.assign(m.uniforms, fogUniforms()); return m; }
/** plain light for pictures made ahead of time; the result puts everything back */
export function neutral(): () => void { const A = LU.uGiA.value.w, B = LU.uBoxP.value.w, M = LU.uMirP.value.x, P = LU.uPool.value.clone(), F = LU.uFogP.value.x, S = LU.uSoft.value.clone(); LU.uGiA.value.w = -1; LU.uBoxP.value.w = 0; LU.uMirP.value.x = 0; LU.uPool.value.set(0, 0, 0, 0); LU.uFogP.value.x = 0; LU.uSoft.value.set(0.01, 5, 0.6, 1); return () => { LU.uGiA.value.w = A; LU.uBoxP.value.w = B; LU.uMirP.value.x = M; LU.uPool.value.copy(P); LU.uFogP.value.x = F; LU.uSoft.value.copy(S); }; }

/** haze along a view ray; also used by the sky dome, water and particles so that everything meets at the horizon */
export const FOG_GLSL = `uniform vec3 uFogA,uFogB,uFogC; uniform vec4 uFogP,uFogS;
vec3 glHaze(vec3 d){ float c=dot(d.xz,uFogS.xy)/max(length(d.xz),1e-4); vec3 a=mix(uFogA,uFogB,smoothstep(-1.,.3,c)); return mix(a,uFogC,pow(max(c,0.),5.)*exp(-max(d.y,0.)*4.)); }
float glClear(vec3 d,float l,float y){ float b=uFogP.y,k=uFogP.x*exp(-max(y-uFogP.z,-4.)*b),t=d.y*b,m=max(l-uFogP.w,0.); float o=k*(abs(t*m)>1e-3?(1.-exp(-clamp(m*t,-30.,30.)))/t:m); return exp(-min(o,40.)); }`;

const GI_GLSL = `uniform highp sampler3D uGi; uniform vec4 uGiA,uGiB,uGiC,uGlR; uniform sampler2D uGl; uniform float uGlK;
vec3 glWorld(vec3 p){ return ((vec4(p,1.)-viewMatrix[3])*viewMatrix).xyz; }
/* first order spherical harmonics, one channel per texel, reconstructed without negative lobes */
vec3 giEval(vec4 r,vec4 g,vec4 b,vec3 n){ vec3 R0=max(vec3(r.w,g.w,b.w),1e-5),L=max(vec3(length(r.xyz),length(g.xyz),length(b.xyz)),1e-6); vec3 q=clamp(.5+.5*vec3(dot(r.xyz,n),dot(g.xyz,n),dot(b.xyz,n))/L,0.,1.); vec3 k=min(L/R0,.97),p=1.+2.*k,a=(1.-k)/(1.+k); return PI*R0*(a+(1.-a)*(p+1.)*pow(q,p)); }
float giFetch(vec3 wp,vec3 wn,out vec4 r,out vec4 g,out vec4 b){ vec3 s=uGiB.xyz,q=(wp+wn*uGiC.x-uGiA.xyz)/s; vec3 e=max(max(-q,q-1.),0.)*s; float w=uGiA.w*(1.-smoothstep(uGiC.z,uGiC.z*2.5,max(e.x,e.z)))*(1.-smoothstep(0.,9.,max(q.y-1.,0.)*s.y)); if(w<=0.) return 0.; float nz=uGiB.w,D=3.*(nz+2.); q=clamp(q,0.,1.); q.y=pow(q.y,.588235); vec2 n=vec2(textureSize(uGi,0).xy); q.xy=(q.xy*(n-1.)+.5)/n; float z=q.z*(nz-1.)+1.5; r=textureLod(uGi,vec3(q.xy,z/D),0.); g=textureLod(uGi,vec3(q.xy,(z+nz+2.)/D),0.); b=textureLod(uGi,vec3(q.xy,(z+2.*nz+4.)/D),0.); return w; }`;

const BOX_GLSL = `#ifdef GLX
uniform vec4 uBoxA,uBoxB,uBoxP;
/* reflections from the square itself: where does this ray meet its walls? */
vec3 glBox(vec3 r){ if(uBoxP.w<.5) return r; vec3 p=cameraPosition+transformDirectionByInverseViewMatrix(-vViewPosition,viewMatrix)*length(vViewPosition),q=clamp(p,uBoxA.xyz,uBoxB.xyz),i=1./(r+vec3(equal(r,vec3(0.)))*1e-5),t=max((uBoxA.xyz-q)*i,(uBoxB.xyz-q)*i); return normalize(q+r*min(min(t.x,t.y),t.z)-uBoxP.xyz); }
#endif
`;
const MIR_GLSL = `#ifdef GLMIRROR
uniform sampler2D uMir; uniform mat4 uMirM; uniform vec4 uMirP;
/* the scene in a level mirror: rough surfaces smear it into streaks that run towards the eye */
vec4 glMirror(vec3 wp,vec3 n,float rough){ if(uMirP.x<.5) return vec4(0.); vec3 v=normalize(wp-cameraPosition),r=reflect(v,n); r.y=max(r.y,.015); float al=rough*rough,px=al*uMirP.w; vec3 s=vec3(0.); float w=0.,lod=log2(1.+px*.55); int N=px<3.?0:2; wp.y=uMirP.y; for(int i=-N;i<=N;i++){ float o=float(i)/2.; vec3 q=r; q.y=max(.004,q.y+o*al*1.7); vec4 c=uMirM*vec4(wp+q*uMirP.z,1.); float g=exp(-o*o*2.); s+=min(textureLod(uMir,c.xy/c.w,lod).rgb,vec3(40.))*g; w+=g; } return vec4(s/w,1.); }
#endif`;
const SHADOW_GLSL = `uniform sampler2D uBlk; uniform float uJit; uniform vec3 uQuad; uniform vec4 uBlkA,uSoft,uPool;
/* the pixels of a block share one fine pattern: each takes every fourth point of it (or third, where one of them cannot be heard), their mean sees them all */
ivec2 glBlock(){ ivec2 p=ivec2(gl_FragCoord.xy)&1; if(uQuad.x<.5) return ivec2(p.x+2*p.y,4); p=p^ivec2(uQuad.yz); return ivec2((p.x+2*p.y)%3,3); }
float glMean(float s){ ivec2 p=ivec2(gl_FragCoord.xy)&1; if(uQuad.x<.5){ vec2 q=vec2(p)-.5; s-=dFdx(s)*q.x; return s-dFdy(s)*q.y; }
 ivec2 e=p^ivec2(uQuad.yz); return (dFdx(e.y==0?(e.x==1?s:-s):0.)*(1.-2.*uQuad.y)+dFdy(e.x==0&&e.y==1?s:0.)*(1.-2.*uQuad.z))/3.; }
#ifdef STANDARD
uniform highp sampler2DShadow uWide; uniform mat4 uWideM; uniform vec4 uWideP;
float glWide(vec3 p,vec3 n,float phi){ if(uWideP.x<.5) return 1.; vec3 c=(uWideM*vec4(p+n*uWideP.w,1.)).xyz; c.z-=uWideP.y; vec2 e=abs(c.xy-.5)*2.; float o=1.-smoothstep(.93,.99,max(e.x,e.y)); if(o<=0.||c.z>=1.) return 1.; float s=0.; ivec2 j=glBlock(); for(int i=0;i<4;i++) s+=texture(uWide,vec3(c.xy+vogelDiskSample(i*j.y+j.x,4*j.y,phi)*uWideP.z,c.z)); return mix(1.,s*.25,o); }
#endif
float glCascade(sampler2DShadow m,vec4 sc,float bias,int k,float phi){ vec3 c=sc.xyz/sc.w; c.z+=bias; if(c.z>=1.) return 1.; float w=k==0?uBlkA.z:uBlkA.w,D=k==0?uBlkA.x:uBlkA.y; float R=uSoft.z/w,zs=0.,n=0.; float pen=.9/2048.; ivec2 j=glBlock();
 if(uSoft.y>6.5){ for(int i=0;i<9;i++){ vec2 o=vogelDiskSample(i,9,phi+float(j.x)*1.5708),u=clamp(c.xy+o*length(o)*R,.004,.996); float z=textureLod(uBlk,vec2((u.x+float(k))*.5,u.y),0.).r; if(z<c.z-.0012){ zs+=z; n+=1.; } } if(n<.5){ /* nothing far away in between; an arm or a shoe close by still counts */ float q=0.; for(int i=0;i<4;i++) q+=texture(m,vec3(c.xy+vogelDiskSample(i*j.y+j.x,4*j.y,phi)*.012/w,c.z)); return q*.25; } pen=clamp((c.z-zs/n)*D*uSoft.x,.012,uSoft.z)/w; } else pen=clamp(uSoft.x*2.5,.02,uSoft.z)/w;
 float s=0.; int N=int(uSoft.y); for(int i=0;i<32;i++){ if(i>=N) break; s+=texture(m,vec3(c.xy+vogelDiskSample(i*j.y+j.x,N*j.y,phi)*pen,c.z)); } return s/float(N); }
float glInside(vec4 sc){ vec2 e=abs(sc.xy/sc.w-.5)*2.; return 1.-smoothstep(.86,.98,max(e.x,e.y)); }`;

const C = THREE.ShaderChunk as Record<string, string>; let done = false;
const swap = (k: string, a: string | RegExp, b: string) => { const s = C[k], t = s.replace(a as any, () => b); if (s === t) console.warn('light: chunk changed', k); C[k] = t; };

function patchChunks() {
  if (done || (C as any).__glx) return; done = true; (C as any).__glx = '1';
  // ---- a rough surface seen from afar: whatever the bumps inside one pixel do to the light belongs to its roughness, otherwise wet stone glitters
  swap('lights_physical_fragment', 'material.roughness = min( material.roughness, 1.0 );', `material.roughness = min( material.roughness, 1.0 );
{ vec3 ga = dFdx( normal ), gb = dFdy( normal ); material.roughness = min( 1., sqrt( sqrt( pow2( pow2( material.roughness ) ) + min( .5 * ( dot( ga, ga ) + dot( gb, gb ) ), .2 ) ) ) ); }`);
  // dry stone, plaster and cloth are full of pores: at a flat angle they shine far less than a smooth surface would
  C.lights_physical_fragment += '\nmaterial.specularF90 *= mix( 1., .42, smoothstep( .5, .85, material.roughness ) );\n';
  // ---- sun shadows
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(/#endif\s*$/, `
	#if defined( GLX ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
	${SHADOW_GLSL}
	#define SUNX
	#ifdef GLLEAF
	#define GLLIT true
	#else
	#define GLLIT ( dot( geometryNormal, directLight.direction ) > 0. )
	#endif
	#endif
#endif
`);
  swap('lights_fragment_begin', /#if defined\( USE_SHADOWMAP \) && \( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS \)[\s\S]*?#endif\s*\n\s*RE_Direct\( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight \);/, `#if defined( SUNX ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		#if UNROLLED_LOOP_INDEX == 0
		float glS = 1.;
		#endif
		if ( directLight.visible && receiveShadow && GLLIT ) {
			#if UNROLLED_LOOP_INDEX == 0
				float glPhi = .7 + uJit * 2.39996323, glIn = glInside( vDirectionalShadowCoord[ 0 ] );
				#if NUM_DIR_LIGHT_SHADOWS > 1
				if ( glIn < 1. && uSoft.w > 1.5 ) { float o = glInside( vDirectionalShadowCoord[ 1 ] );
					#ifdef STANDARD
					if ( o < 1. ) glS = glWide( glWorld( geometryPosition ), transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ), glPhi );
					#endif
					if ( o > 0. ) glS = mix( glS, glCascade( directionalShadowMap[ 1 ], vDirectionalShadowCoord[ 1 ], directionalLightShadows[ 1 ].shadowBias, 1, glPhi ), o ); }
				#endif
				if ( glIn > 0. ) glS = mix( glS, glCascade( directionalShadowMap[ 0 ], vDirectionalShadowCoord[ 0 ], directionalLightShadow.shadowBias, 0, glPhi ), glIn );
			#endif
		}
		#if UNROLLED_LOOP_INDEX == 0
		// every pixel of a block of four has looked at other spots of the light: their mean is worth four times the samples
		glS = glMean( glS );
		if ( directLight.visible && receiveShadow ) {
			directLight.color *= mix( 1., clamp( glS, 0., 1. ), directionalLightShadow.shadowIntensity );
			#ifdef STANDARD
			if ( uPool.w > 0. ) directLight.color *= mix( 1., .08, smoothstep( uPool.z, uPool.w, distance( glWorld( geometryPosition ).xz, uPool.xy ) ) );
			#endif
		}
		#endif
		#elif defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif

		#if defined( SUNX ) && UNROLLED_LOOP_INDEX == 1
		if ( uSoft.w < 1.5 ) /* the second light only carries the wide cascade */
		#endif
		{
		#ifdef GLLEAF /* the sun behind a leaf shines through it */
		{
			float glB = clamp( .35 - .65 * dot( geometryNormal, directLight.direction ), 0., 1. ), glF = pow( clamp( - dot( geometryViewDir, directLight.direction ), 0., 1. ), 6. );
			reflectedLight.directDiffuse += directLight.color * BRDF_Lambert( material.diffuseContribution ) * uThru * ( glB * .8 + glF * 1.6 );
		}
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}`);
  // ---- light from everywhere else
  C.envmap_physical_pars_fragment = BOX_GLSL + C.envmap_physical_pars_fragment.replace('reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', `reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			#ifdef GLX
			reflectVec = glBox( reflectVec );
			#endif`) + `\n#ifdef GLX\n${GI_GLSL}\n${MIR_GLSL}\nfloat glLift=1.; vec3 glBounce=vec3(-1.); float glWet=0.;\n#endif\n`;
  swap('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );', `#if defined( GLX ) && defined( STANDARD )
				vec3 glWp = glWorld( geometryPosition ), glN = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ); vec4 glr, glg, glb; float glK = giFetch( glWp, glN, glr, glg, glb );
				vec3 glE = getIBLIrradiance( geometryNormal );
				#ifdef GLGROUND
				{ vec2 q = ( glWp.xz - uGlR.xy ) * uGlR.zw; if ( all( greaterThan( q, vec2( 0. ) ) ) && all( lessThan( q, vec2( 1. ) ) ) ) glBounce = pow( texture2D( uGl, q ).rgb, vec3( 2.2 ) ) * uGlK * PI; }
				#endif
				if ( glK > 0. ) { vec3 e = giEval( glr, glg, glb, glN ) * uGiC.w; if ( glBounce.x >= 0. ) e = glBounce * clamp( e / max( giEval( glr, glg, glb, vec3( 0., 1., 0. ) ), vec3( 1e-4 ) ), .25, 1.6 ); glE = mix( glE, e, glK ); } irradiance += glE * glLift;
			#else
				irradiance += getIBLIrradiance( geometryNormal );
			#endif`);
  swap('lights_fragment_maps', 'radiance += iblRadiance;', `#if defined( GLX ) && defined( STANDARD ) && defined( ENVMAP_TYPE_PMREM )
		if ( glK > 0. ) { vec3 r = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); float a = dot( giEval( glr, glg, glb, r ), vec3( .333 ) ) * uGiC.w, b = dot( getIBLIrradiance( reflect( - geometryViewDir, geometryNormal ) ), vec3( .333 ) ); iblRadiance *= mix( 1., clamp( a / max( b, 1e-4 ), .04, 1.6 ), glK * uGiC.y * mix( .6, 1., material.roughness ) ); }
	#endif
	#if defined( GLMIRROR ) && defined( GLX )
	{ vec4 m = glMirror( glWorld( geometryPosition ), transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ), material.roughness ); iblRadiance = mix( iblRadiance, m.rgb, m.a ); }
	#endif
	radiance += iblRadiance;`);
  // ---- how much of a pixel is direct light (alpha); see-through things add to it by themselves
  swap('opaque_fragment', 'diffuseColor.a = 1.0;', `#if defined( GLX ) && defined( STANDARD )
{ float a = dot( reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular * .5, vec3( .3333 ) ), b = dot( outgoingLight, vec3( .3333 ) ); diffuseColor.a = uGiA.w < 0. ? 1. : 1. - clamp( a / max( b, 1e-4 ), 0., 1. ); }
#else
diffuseColor.a = 1.0;
#endif`);
  // ---- haze
  C.fog_pars_fragment = `#if defined( USE_FOG ) && defined( GLX )\n${FOG_GLSL}\n#endif\n` + C.fog_pars_fragment;
  C.fog_fragment = `#if defined( USE_FOG ) && defined( GLX ) && defined( STANDARD )
	{ vec3 d = glWorld( - vViewPosition ) - cameraPosition; float l = length( d ); d /= max( l, 1e-4 ); gl_FragColor.rgb = mix( glHaze( d ), gl_FragColor.rgb, glClear( d, l, cameraPosition.y ) ); }
#else
${C.fog_fragment}
#endif
`;
  // ---- the same haze for materials of our own that ask for it with hazed()
  C.fog_pars_vertex = '#ifdef GLHAZE\nvarying vec3 vHz;\n#endif\n' + C.fog_pars_vertex; C.fog_vertex += '\n#ifdef GLHAZE\n\tvHz = ( ( vec4( mvPosition.xyz, 1. ) - viewMatrix[3] ) * viewMatrix ).xyz;\n#endif\n';
  C.fog_pars_fragment = `#ifdef GLHAZE\nvarying vec3 vHz;\n${FOG_GLSL}\n#endif\n` + C.fog_pars_fragment; C.fog_fragment = `#ifdef GLHAZE\n\t{ vec3 d = vHz - cameraPosition; float l = length( d ); d /= max( l, 1e-4 ); gl_FragColor.rgb = mix( glHaze( d ), gl_FragColor.rgb, glClear( d, l, cameraPosition.y ) ); }\n#else\n${C.fog_fragment}\n#endif\n`;
}

const hook = function (this: any, s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) {
  this.__own?.call(this, s, r); if (this.userData.plainLight) return;
  for (const k of [...giNames, ...shNames, ...fgNames, ...mrNames]) s.uniforms[k] = LU[k]; s.fragmentShader = '#define GLX\n' + s.fragmentShader;
};
let installed = false;
/** must run before the first material is compiled */
export function installLight() {
  if (installed) return; installed = true; patchChunks(); const P = THREE.MeshStandardMaterial.prototype as any;
  Object.defineProperty(P, 'onBeforeCompile', { configurable: true, get() { return hook; }, set(f) { this.__own = f; } });
  P.customProgramCacheKey = function () { return 'glx' + (this.userData.plainLight ? 'p' : '') + (this.__own ? this.__own.toString() : ''); };
}
installLight();
/** adds another change to a material that already has one (reading onBeforeCompile gives the shared hook, so chaining by hand would call itself) */
export function also(m: THREE.Material, key: string, f: (s: THREE.WebGLProgramParametersWithUniforms) => void) { const own = (m as any).__own, k = m.customProgramCacheKey(); m.onBeforeCompile = function (this: any, s, r) { own?.call(this, s, r); f(s); }; m.customProgramCacheKey = () => k + key; }

export interface Haze { away: THREE.Color; side: THREE.Color; sun: THREE.Color; density: number; falloff: number; clear?: number }
export function setHaze(h: Haze, sun: THREE.Vector3) { LU.uFogA.value.set(h.away.r, h.away.g, h.away.b); LU.uFogB.value.set(h.side.r, h.side.g, h.side.b); LU.uFogC.value.set(h.sun.r, h.sun.g, h.sun.b); LU.uFogP.value.set(h.density, h.falloff, 0, h.clear ?? 0); const l = Math.hypot(sun.x, sun.z) || 1; LU.uFogS.value.set(sun.x / l, sun.z / l, 0, 0); }

/** size of the sun in the sky: a haze-softened disc is wider, so shadows blur sooner */
/** Asks the graphics chip how it takes differences between neighbouring pixels; the soft shadows average over them. */
export function askQuads(r: THREE.WebGLRenderer, draw: (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => void) {
  const t = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'void main(){ ivec2 p=ivec2(gl_FragCoord.xy)&1; float h=p.x+p.y==0?1.:0.; gl_FragColor=vec4(abs(dFdx(h)),abs(dFdy(h)),0.,1.); }' }), b = new Uint8Array(16);
  try { draw(m, t); r.readRenderTargetPixels(t, 0, 0, 2, 2, b); const on = (x: number, y: number, c: number) => b[(y * 2 + x) * 4 + c] > 127, rows = on(0, 0, 0) !== on(0, 1, 0), cols = on(0, 0, 1) !== on(1, 0, 1); LU.uQuad.value.set(rows || cols ? 0 : 1, on(0, 0, 1) ? 0 : 1, on(0, 0, 0) ? 0 : 1); if (rows || cols) LU.uQuad.value.set(0, 0, 0); } finally { m.dispose(); t.dispose(); }
}
export function setSoftness(tan: number, taps: number, widest: number, cascades: number) { LU.uSoft.value.set(tan, taps, widest, cascades); }
