import * as THREE from 'three';
import { AIR, type AirUniforms } from './air.ts';
import { ROOM_REFLECTION, type ReflectUniforms } from './reflect.ts';

// Baked surfaces. Blender's path tracer has already worked out how much light reaches every point
// (two light maps, evening and day, stored as sRGB(L / Lmax) in 8-bit WebP), so the matt part of a
// surface is colour × light. What the bake cannot hold is everything that depends on where you
// stand; that is added live, per surface (blender/lib/surfaces.py):
//   - relief: the grain and weave in the colour map, and a scanned plaster, tilt the surface a
//     little, and the tilted surface catches the lamps and the window differently
//   - polish: each surface mirrors the room as sharply as its roughness allows (core/reflect.ts);
//     what the light maps say is dark stays dark
//   - metals, which have no colour of their own, only tinted reflections
//   - the floor's staves: none lies quite level, so each catches the window in its own way
//   - sunlight in the air between the eye and the surface (core/air.ts)
// Tone mapping and output colour space come from the renderer, as for the live-lit objects.

// Secondary motion on the GPU. Blender writes a per-vertex 'sway' attribute (r weight, g kind,
// b phase): curtains billow, leaves flutter, the pendant swings about its ceiling hook. The
// angles and the breeze come from the physics on the CPU; the bake stays as it is (the motion is
// a few centimetres at most).
const vertex = /* glsl */ `
  #ifdef USE_SWAY
  attribute vec4 sway;
  #endif
  uniform float time;
  uniform float wind;
  uniform vec2 pendant;   // pendulum tilt about x and z (radians)
  uniform vec3 pivot;     // where the pendant cord meets the ceiling
  uniform float wallId;   // the plaster's surface
  centroid varying vec2 vUv;   // never read past the edge of an island, which showed as dots along edges
  varying vec3 vPos;
  varying vec3 vNor;
  varying float vSurf;

  vec3 swing(vec3 r, vec2 a) {
    float cx = cos(a.x), sx = sin(a.x), cz = cos(a.y), sz = sin(a.y);
    r = vec3(r.x, r.y * cx - r.z * sx, r.y * sx + r.z * cx);
    return vec3(r.x * cz - r.y * sz, r.x * sz + r.y * cz, r.z);
  }

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    #ifdef USE_SWAY
    float w = sway.r;
    if (w > 0.002) {
      float ph = sway.b * 6.2831853;
      if (sway.g > 0.62) {
        wp.xyz = pivot + swing(wp.xyz - pivot, pendant);
      } else if (sway.g > 0.37) {
        // leaves: a quick flutter, livelier in a gust
        vec3 f = vec3(sin(time * 3.1 + ph), 0.5 * sin(time * 2.3 + ph * 1.3), cos(time * 2.7 + ph * 0.7));
        wp.xyz += f * 0.0035 * w * (0.35 + wind);
      } else {
        // curtains: a slow billow into the room, a little sideways
        float billow = sin(time * 0.62 + ph) * 0.6 + sin(time * 1.27 + ph * 2.0) * 0.25;
        wp.z += billow * 0.016 * w * (0.25 + wind);
        wp.x += sin(time * 0.8 + ph * 0.5) * 0.004 * w * (0.25 + wind);
      }
    }
    vSurf = sway.a;
    #else
    vSurf = 0.0;
    #endif
    vPos = wp.xyz;
    vNor = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * wp;
    #ifdef USE_SWAY
    // walls are seen from inside only: the camera arrives through the one behind the visitor
    if (abs(floor(vSurf * 255.0 / 8.0) - wallId) < 0.5 && dot(vNor, cameraPosition - wp.xyz) < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #endif
  }
`;

/** what gives the relief its direction: the lamps in the evening, the window's two halves by day */
const LAMPS = 6;
const WINDOWS = 2;
const SURFACES = 26;

const fragment = /* glsl */ `
  uniform sampler2D albedoMap;
  uniform sampler2D lightA;
  uniform sampler2D lightB;
  uniform sampler2D sunMap;          // where the day's sun falls, and how squarely
  uniform vec3 sunLight;             // what a matt white surface facing it gives back
  uniform vec3 scaleA;     // what the light maps' white stands for, colour by colour
  uniform vec3 scaleB;
  uniform float mixT;
  uniform float boost;
  uniform float seen;      // 0..1 while a late arrival fades in (see Studio.arrive)
  uniform float dim;
  uniform vec4 surfA[${SURFACES}];   // roughness, reflectance, metal, relief read from the colour
  uniform vec4 surfB[${SURFACES}];   // scanned relief, sheen, staves, -
  uniform sampler2D reliefMap;       // normals of a real plastered wall, tiled
  uniform float fine;                // 0 on machines that struggle: no relief
  uniform vec4 lampsA[${LAMPS}];     // where the light comes from: position, weight
  uniform vec4 lampsB[${WINDOWS}];
  uniform vec2 ambient;              // light from everywhere, evening and day
  uniform vec2 litLevel;             // what the light maps hold in a well-lit spot
  centroid varying vec2 vUv;
  varying vec3 vPos;
  varying vec3 vNor;
  varying float vSurf;
  ${ROOM_REFLECTION}
  ${AIR}

  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  // The parquet's staves (48 × 8 cm, herringbone at 45° to the window): the same pattern that
  // blender/lib/scans.py cut the colour map to. Returns the tilt of the stave under this point.
  vec2 staveTilt(vec2 p, float px) {
    const float W = 0.08, N = 6.0;
    vec2 q = vec2(p.x + p.y, p.y - p.x) * 0.70710678;
    vec2 c = floor(q / W);
    float k = mod(c.x - c.y, 2.0 * N);
    bool lies = k < N;
    float s = lies ? k : 2.0 * N - 1.0 - k;
    vec2 f = q - c * W;
    float along = s * W + (lies ? f.x : f.y), across = lies ? f.y : f.x;
    vec2 id = lies ? vec2(c.x - s, c.y) : vec2(c.x + 97.0, c.y - s);
    // no board is laid quite level, and each is a little hollow or proud across its width
    vec2 t = (vec2(hash(id), hash(id + 7.3)) - 0.5) * vec2(0.010, 0.016);
    t.y += (across / W - 0.5) * (hash(id + 3.1) - 0.35) * 0.022;
    // the fine bevel along its edges, while a pixel can still show it
    float show = clamp(0.0030 / px, 0.0, 1.0);
    vec2 e = vec2(along, across), far = vec2(N * W, W) - e;
    vec2 near = smoothstep(vec2(0.0026), vec2(0.0), e) - smoothstep(vec2(0.0026), vec2(0.0), far);
    t -= near * 0.16 * show;
    t = lies ? t : t.yx;
    return vec2(t.x - t.y, t.x + t.y) * 0.70710678;
  }

  // what one lamp sends this way: its direction, as long as it stands in front of the surface
  vec3 lampFrom(vec4 lamp, vec3 n0) {
    vec3 l = lamp.xyz - vPos;
    float near = inversesqrt(dot(l, l) + 0.04);
    return l * (step(0.0, dot(l, n0)) * lamp.w * near * near * near);
  }

  void main() {
    vec3 px = dFdx(vPos), py = dFdy(vPos);
    vec3 albedo = texture2D(albedoMap, vUv).rgb;
    // how the brightness changes to the next pixel over and the next one up: free, from what the
    // graphics card has just read (looking the colour up twice more cost as much as the rest together)
    float l0 = log(dot(albedo, LUM) + 0.02);
    vec2 dL = vec2(dFdx(l0), dFdy(l0));
    // evening, day, or both while one turns into the other
    vec3 light = vec3(0.0);
    if (mixT < 1.0) light += texture2D(lightA, vUv).rgb * scaleA * (1.0 - mixT);
    if (mixT > 0.0) light += texture2D(lightB, vUv).rgb * scaleB * mixT;

    int id = clamp(int(vSurf * 255.0 / 8.0), 0, ${SURFACES - 1});
    vec4 sa = surfA[id], sb = surfB[id];
    vec3 V = cameraPosition - vPos;
    V /= length(V);
    vec3 n0 = normalize(vNor);
    if (dot(n0, V) < 0.0) n0 = -n0;
    vec3 n = n0;

    if (fine > 0.5 && (sa.w > 0.0 || sb.x > 0.5 || sb.z > 0.5)) {
      if (sa.w > 0.0) {
        // brighter grain stands proud, pores lie deep: a quarter of a millimetre at most
        vec2 dH = clamp(dL, -0.5, 0.5) * 0.00022 * sa.w;
        vec3 r1 = cross(py, n0), r2 = cross(n0, px);
        float det = dot(px, r1);
        n = normalize(abs(det) * n0 - sign(det) * (dH.x * r1 + dH.y * r2));
      }
      if (sb.x > 0.5) {
        // plaster: a scan of a real wall, mapped along the room's own axes
        vec3 a = abs(n0);
        bool flatY = a.y > a.x && a.y > a.z, sideX = a.x > a.z;
        vec3 U = flatY || !sideX ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
        vec3 T = flatY ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        const float TILE = 1.0 / 1.15;
        vec2 q = vec2(dot(vPos, U), dot(vPos, T)) * TILE;
        vec2 t = textureGrad(reliefMap, q, vec2(dot(px, U), dot(px, T)) * TILE, vec2(dot(py, U), dot(py, T)) * TILE).xy * 2.0 - 1.0;
        n = normalize(n0 - (U * t.x + T * t.y) * 0.55 * sb.x);
      }
      if (sb.z > 0.5) {
        // (Blender's floor is x, y; here it is x, -z)
        vec2 t = staveTilt(vec2(vPos.x, -vPos.z), length(px) + length(py));
        n = normalize(n + vec3(t.x, 0.0, -t.y));
      }
      // The light maps were made for the plain surface. Where the light comes from tells how much
      // more, or less, the tilted one catches.
      vec3 from = vec3(0.0);
      if (mixT < 1.0) for (int i = 0; i < ${LAMPS}; i++) from += lampFrom(lampsA[i], n0) * (1.0 - mixT);
      if (mixT > 0.0) for (int i = 0; i < ${WINDOWS}; i++) from += lampFrom(lampsB[i], n0) * mixT;
      float amb = mix(ambient.x, ambient.y, mixT);
      light *= clamp((amb + dot(from, n)) / (amb + dot(from, n0)), 0.55, 1.6);
    }

    float nv = clamp(dot(n, V), 0.0, 1.0);
    float rough = sa.x, metal = sa.z;
    vec3 col = albedo * light * (1.0 - metal);
    // wool and linen: fine fibres catch the light along the edges
    float edge = 1.0 - nv;
    col += mix(albedo, vec3(dot(albedo, LUM)), 0.4) * light * (sb.y * edge * edge * edge);
    // the polish (Karis' fit of the split-sum BRDF)
    vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a4 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a4 + r.zw;
    vec3 f0 = mix(vec3(sa.y), albedo, metal);
    float occ = clamp(dot(light, LUM) / mix(litLevel.x, litLevel.y, mixT), 0.0, 1.0);
    occ *= 2.0 - occ;
    // (out on the balcony there is no room to mirror: what comes back there is the light it stands in)
    vec3 mirrored = vPos.z < airPlane.x ? light : roomLight(vPos, reflect(-V, n), rough, mixT);
    col += mirrored * (f0 * ab.x + ab.y) * mix(occ, max(occ, 0.25), metal);

    // The sun itself, glancing off varnish, paint and metal. No light map can hold that, because it
    // moves with the visitor; where the sun falls does not, and comes from a map of its own.
    if (mixT > 0.0) {
      float sun = texture2D(sunMap, vUv).r;
      // a curve or a grain finer than a pixel spreads the highlight; it must not flash on and off
      vec3 nx = dFdx(n), ny = dFdy(n);
      float spread = min(0.5 * (dot(nx, nx) + dot(ny, ny)), 0.18);
      if (sun > 0.004) {
        vec3 h = normalize(V - airSun);
        float nh = clamp(dot(n, h), 0.0, 1.0), nl = clamp(-dot(n, airSun), 0.02, 1.0);
        float a = rough * rough + 0.01, a2 = min(a * a + spread, 1.0);
        float d = nh * nh * (a2 - 1.0) + 1.0;
        float far = 1.0 - clamp(dot(V, h), 0.0, 1.0), far2 = far * far;
        vec3 f = f0 + (1.0 - f0) * far2 * far2 * far;
        col += sunLight * (mixT * sun * a2 / (d * d) * 0.5 / mix(2.0 * nl * nv, nl + nv, a)) * f;
      }
    }

    col *= boost * (1.0 - 0.42 * dim);
    col += sunInAir(cameraPosition, vPos);
    gl_FragColor = vec4(col, seen);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface BakedSet {
  albedo: THREE.Texture;
  evening: THREE.Texture;
  day: THREE.Texture;
  /** where the day's sun falls (NO_SUN where it never does) */
  sun: THREE.Texture;
  scaleEvening: THREE.Vector3;
  scaleDay: THREE.Vector3;
}

/** Uniforms shared by every baked material (one update moves them all). */
export interface MotionUniforms {
  time: { value: number };
  wind: { value: number };
  pendant: { value: THREE.Vector2 };
  pivot: { value: THREE.Vector3 };
  /** 0..1: the room recedes while something is held up to read */
  dim: { value: number };
}

export function motionUniforms(pivot: THREE.Vector3): MotionUniforms {
  return { time: { value: 0 }, wind: { value: 0 }, pendant: { value: new THREE.Vector2() }, pivot: { value: pivot.clone() }, dim: { value: 0 } };
}

/** One row of blender/lib/surfaces.py: roughness, reflectance, metal, relief from the colour map,
 *  relief from a scan, sheen. */
export type SurfaceRow = number[];

export interface Lamp {
  pos: THREE.Vector3;
  weight: number;
}

/** What every baked material shares: the surfaces, where the light comes from, the plaster scan. */
export interface SurfaceUniforms {
  surfA: { value: THREE.Vector4[] };
  surfB: { value: THREE.Vector4[] };
  reliefMap: { value: THREE.Texture };
  fine: { value: number };
  wallId: { value: number };
  lampsA: { value: THREE.Vector4[] };
  lampsB: { value: THREE.Vector4[] };
  ambient: { value: THREE.Vector2 };
  litLevel: { value: THREE.Vector2 };
  sunLight: { value: THREE.Vector3 };
}

/** One dark texel: no sun here. */
export const NO_SUN = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
NO_SUN.needsUpdate = true;

export function surfaceUniforms(rows: SurfaceRow[], floor: number, evening: Lamp[], day: Lamp[], sun: THREE.Vector3): SurfaceUniforms {
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  flat.needsUpdate = true;
  const lamps = (l: Lamp[], n: number) => Array.from({ length: n }, (_, i) => (l[i] ? new THREE.Vector4(l[i].pos.x, l[i].pos.y, l[i].pos.z, l[i].weight) : new THREE.Vector4(0, 9, 0, 0)));
  const at = (i: number) => rows[i] ?? [0.85, 0.035, 0, 0, 0, 0];
  return {
    surfA: { value: Array.from({ length: SURFACES }, (_, i) => new THREE.Vector4(at(i)[0], at(i)[1], at(i)[2], at(i)[3])) },
    surfB: { value: Array.from({ length: SURFACES }, (_, i) => new THREE.Vector4(at(i)[4] === 1 ? 1 : 0, at(i)[5], i === floor ? 1 : 0, 0)) },
    reliefMap: { value: flat },
    fine: { value: 1 },
    wallId: { value: rows.findIndex((r) => r[4] === 1) },
    lampsA: { value: lamps(evening, LAMPS) },
    lampsB: { value: lamps(day, WINDOWS) },
    ambient: { value: new THREE.Vector2(0.10, 0.22) },
    litLevel: { value: new THREE.Vector2(0.22, 0.45) },
    sunLight: { value: sun },
  };
}

export function bakedMaterial(set: BakedSet, motion: MotionUniforms, surfaces: SurfaceUniforms, reflect: ReflectUniforms, air: AirUniforms, sway: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'baked',
    defines: sway ? { USE_SWAY: '' } : {},
    uniforms: {
      albedoMap: { value: set.albedo },
      lightA: { value: set.evening },
      lightB: { value: set.day },
      sunMap: { value: set.sun },
      scaleA: { value: set.scaleEvening },
      scaleB: { value: set.scaleDay },
      mixT: { value: 0 },
      boost: { value: 1 },
      seen: { value: 1 },
      ...motion,
      ...surfaces,
      ...reflect,
      ...air,
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    // (single sheets, such as curtains and leaves, carry a copy of their triangles that faces the other
    // way, see scripts/optimize-assets.mjs: drawing the inside of everything closed cost a quarter more)
    side: THREE.FrontSide,
    toneMapped: true,
  });
}

/** Thin clear glass (the storm lantern): what lies behind it, and the room faintly mirrored on top.
 *  No lamp lights it directly, or the candle a hand's breadth away would flood it white. You look
 *  through four panes with two faces each, so each face adds only its share, and a pane seen edge-on
 *  shows a sheen rather than a mirror. */
export function glassMaterial(reflect: ReflectUniforms, mixT: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'glass',
    uniforms: { mixT, ...reflect },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNor;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        vNor = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float mixT;
      varying vec3 vPos;
      varying vec3 vNor;
      ${ROOM_REFLECTION}
      void main() {
        vec3 V = normalize(cameraPosition - vPos);
        vec3 n = normalize(vNor);
        if (dot(n, V) < 0.0) n = -n;
        float f = 0.03 + 0.13 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 4.0);
        // (the sky outside is far brighter than the photograph shows it: keep the mirror to that)
        vec3 seen = min(roomLight(vPos, reflect(-V, n), 0.08, mixT), vec3(0.6));
        gl_FragColor = vec4(seen * f, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** A display under glass: black, mirroring what stands around it, with the picture as light of its own. */
export function displayGlass(picture: THREE.Texture, reflect: ReflectUniforms, mixT: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'display_glass',
    uniforms: { mixT, picture: { value: picture }, ...reflect },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNor;
      varying vec2 vUv;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        vNor = mat3(modelMatrix) * normal;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float mixT;
      uniform sampler2D picture;
      varying vec3 vPos;
      varying vec3 vNor;
      varying vec2 vUv;
      ${ROOM_REFLECTION}
      void main() {
        vec3 V = normalize(cameraPosition - vPos);
        vec3 n = normalize(vNor);
        float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        // (never brighter than a lit wall: a phone that mirrors the display would look switched on)
        gl_FragColor = vec4(min(roomLight(vPos, reflect(-V, n), 0.08, mixT), vec3(0.45)) * f, 1.0);
        #include <tonemapping_fragment>
        // (the picture's colours are final: they go past the tone curve)
        gl_FragColor.rgb += texture2D(picture, vUv).rgb;
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * What the browser lights itself (things that can be picked up) gets the light of the middle of the
 * room. Where such a thing rests there is more, or warmer, light: this is the difference, measured
 * against the baked things right beside it.
 */
export class RestingLight {
  private readonly mats = new Set<THREE.MeshStandardMaterial>();
  private readonly sum = new THREE.Color();

  constructor(private readonly evening: THREE.Color, private readonly day: THREE.Color) {}

  add(m: THREE.Material | THREE.Material[]): void {
    for (const q of Array.isArray(m) ? m : [m]) if ((q as THREE.MeshStandardMaterial).isMeshStandardMaterial) this.mats.add(q as THREE.MeshStandardMaterial);
  }

  /** @param t 0 evening … 1 day  @param dim 0..1: the room recedes while something is held up to read */
  set(t: number, dim: number): void {
    this.sum.copy(this.evening).lerp(this.day, t).multiplyScalar(1 - 0.42 * dim);
    for (const m of this.mats) {
      m.emissive.copy(this.sum).multiply(m.color);
      if (m.emissiveMap !== m.map) {
        m.emissiveMap = m.map;
        m.needsUpdate = true;
      }
    }
  }
}

/** Lamp bulbs, the pendant diffuser and the linen shade: lit live, glowing in the evening. */
export function emitterMaterial(base: THREE.Color, glow: THREE.Color, strength: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: base,
    roughness: 0.85,
    metalness: 0,
    emissive: glow,
    emissiveIntensity: strength,
    // switched off, an opal shade should sit as bright as the baked wall behind it; one probe
    // in the middle of the room under-lights the corners, so the environment counts double
    envMapIntensity: 2.0,
  });
  m.userData.glowStrength = strength;
  return m;
}

export function configureTexture(tex: THREE.Texture, opts: { srgb: boolean; flipY: boolean; grey?: boolean; aniso?: number }): THREE.Texture {
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (opts.grey) tex.format = THREE.RedFormat;
  tex.flipY = opts.flipY;
  tex.anisotropy = opts.aniso ?? 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  // (one that still waits for its picture has nothing to upload yet)
  if (tex.image) tex.needsUpdate = true;
  return tex;
}
