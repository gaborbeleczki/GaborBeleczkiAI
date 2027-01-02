import * as THREE from 'three';
import { ROOM_REFLECTION, type ReflectUniforms } from './reflect.ts';
import { Rain } from './rain.ts';
import { Glide, Glide3 } from './physics.ts';
import { Sights, type Aim, type Hang } from './sight.ts';

// The view out of the window: two real photographs of Budapest (blue hour and a mild autumn afternoon)
// rebuilt as a small 3D scene. Each photo comes with a data map (blender/window_photos.py):
//   R  sqrt(10 m / depth) of the background (city, river, bridge), 0 = sky
//   G  river surface (background) or how much a crown sways (foreground)
//   B  0.45 * point lights / sun glints (background), or 0.5 + 0.5 * foreground cover
// and a fill texture with the background guessed behind the foreground trees.
//
// The photo hangs on a surface outside, beyond the balcony, and is looked up by view direction, so
// it is the city at its real distance: for every pixel we follow the viewer's ray into the photo,
// the background by fixed-point iteration on its depth, the foreground (trees and roofs below the
// terrace) as one plane in front. Moving your head slides the layers against each other. The river
// is a plane of water: waves on it bend what it mirrors, and it mirrors the far bank (the same
// photo, folded over the waterline). Tram 2 and two boats move; nothing else does.
// In front of it all: the pane, which reflects the room.

type Path = number[][]; // [x, y down, depth m]

export interface WindowPhoto {
  size: [number, number];
  fx: number;
  fy: number;
  horizon: number;
  /** the river's plane: this over the height below the horizon (in plates) is metres away */
  river: number;
  foreground: number;
  /** where the far bank meets the water: heights (y down) at evenly spaced x */
  bank: number[];
  paths: Record<string, Path | Path[]>;
}

export interface WindowCredit {
  title: string;
  author: string;
  license: string;
  url: string;
  changes?: string;
}

export interface WindowMeta {
  credits: Record<'evening' | 'day', WindowCredit>;
  evening: WindowPhoto;
  day: WindowPhoto;
}

export interface WindowTextures {
  plate: THREE.Texture;
  data: THREE.Texture;
  fill: THREE.Texture;
}

type State = 'evening' | 'day';
const STATES: State[] = ['evening', 'day'];

/**
 * How each photo hangs behind the glass: virtual field of view, turn and tilt (degrees).
 * Wide enough that the window close-up, leaning as far as the pointer goes on a 21:9 screen,
 * stays inside the photo: past its sides `edge()` mirrors, which doubled the far bridge tower.
 * The evening hangs a little lower, so the quay and the dusk over Pest show from the middle of the room,
 * and turned so that at the window the bridge's far tower waits behind the frame until you lean. The day
 * has the Parliament, the bridge and the Basilica all in the frame.
 * (blender/render_stills.py hangs the same photos: keep its HANG in step)
 */
export const WINDOW_VIEW: Record<State, { hfov: number; yaw: number; pitch: number; gain: number }> = {
  evening: { hfov: 92, yaw: 5.2, pitch: 4, gain: 0.92 },
  day: { hfov: 92, yaw: 4.6, pitch: -3, gain: 1.0 },
};

const hang = (v: (typeof WINDOW_VIEW)[State], near: number): Hang => ({
  yaw: THREE.MathUtils.degToRad(v.yaw),
  pitch: THREE.MathUtils.degToRad(v.pitch),
  half: Math.tan(THREE.MathUtils.degToRad(v.hfov) / 2),
  near,
});

const NS = 24; // moving things per photo
const NSPR = 16; // vehicle sprites

const NB = 17; // points along the far bank's waterline

const vertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragment = /* glsl */ `
  #define NS ${NS}
  #define NB ${NB}
  #define NSPR ${NSPR}
  uniform sampler2D plateA;
  uniform sampler2D dataA;
  uniform sampler2D fillA;
  uniform sampler2D plateB;
  uniform sampler2D dataB;
  uniform sampler2D fillB;
  uniform vec4 camA;        // tan(hfov / 2), aspect, yaw, pitch
  uniform vec4 camB;
  uniform vec4 fgA;         // foreground: inverse virtual depth, sway amount; z, w: the river's plane
  uniform vec4 fgB;
  uniform vec4 sA0[NS];
  uniform vec4 sA1[NS];
  uniform vec4 sB0[NS];
  uniform vec4 sB1[NS];
  uniform int countA;
  uniform int countB;
  uniform float kb;         // background: inverse virtual depth = R * kb
  uniform float mixT;       // 0 evening, 1 day
  uniform float time;
  uniform float wind;
  uniform vec2 gain;
  uniform vec3 origin;      // the middle of the window, in the room
  uniform vec3 stand;       // where the photos were taken from, in window space
  uniform vec3 viewer;      // eye in window space (x right, y up, z into the city)
  uniform float bankA[NB];  // the far bank's waterline (v, from the bottom) across the photo
  uniform float bankB[NB];
  // vehicles modelled in Blender (blender/vehicles.py): side views, premultiplied alpha
  uniform sampler2D vehDay;
  uniform sampler2D vehNight;
  uniform vec4 spr[NSPR];   // sprite box in the atlas (u, v, w, h)
  uniform vec4 lamps[NSPR]; // head lamp (x, y) and tail lamp (x, y), as fractions of the sprite
  uniform float atlasW;
  uniform float rain;       // rain on the pane: 0 dry, 1 pouring
  varying vec3 vWorld;

  // set per pixel in main(), read by the photo functions
  float gPix = 0.0;         // the angle one pixel covers, from the undisturbed view direction
  float gBlur = 1.0;        // 1 = clear glass; more = misted (a blurrier look-up)

  // ---------------------------------------------------------------- rain on the glass
  // The wet pane is a height field, in metres across the glass. Two kinds of water sit on it:
  // beads, one to a cell of a jittered grid, each slowly forming and merging away; and runners,
  // one to a vertical lane, that creep, stop, let go, and leave a streak that thins into beads.
  // Returns x: the height of the water (0..1), y: how far a streak has wiped the mist (0..1).
  float h11(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  vec2 h22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }

  float beadField(vec2 p, float t, float cell) {
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g);
    float h = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 r = h22(id + o);
        // each bead lives on its own clock: it forms, sits, and is gone
        float life = fract(t * (0.015 + 0.03 * r.x) + r.y * 7.0);
        float size = (0.16 + 0.3 * r.x * r.y) * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.86, 1.0, life));
        vec2 c = o + 0.5 + (r - 0.5) * 0.62;
        float d = length(f - c) / max(size, 1e-3);
        float b = max(0.0, 1.0 - d * d);
        h += b * b * step(0.55, r.x + r.y * 0.6);   // some cells stay dry
      }
    }
    return h;
  }

  vec2 runField(vec2 p, float t, float lane, float seed) {
    float x = p.x / lane;
    float id = floor(x);
    float fx = fract(x) - 0.5;
    float r1 = h11(id * 17.31 + seed);
    float r2 = h11(id * 5.71 + seed * 3.1 + 1.7);
    float span = 10.0 + 8.0 * r2;                    // the lane repeats this many lane-widths down
    float s = t * (0.3 + 0.55 * r1) + r2 * 50.0;
    // stick and slip: time moves on in eased steps, so the drop hesitates and then runs
    float q = fract(s);
    float adv = floor(s) + q * q * q * (q * (q * 6.0 - 15.0) + 10.0);
    float head = mod(adv * 2.6 + r1 * span, span);   // how far the drop has fallen
    float y = mod(-p.y / lane + r2 * span, span);    // how far down the cycle this point is
    float up = head - y;                             // distance above the drop (negative: below, still dry)
    up += span * step(up, -span * 0.5);              // a streak carries on across the wrap
    float cx = (r1 - 0.5) * 0.45 + 0.11 * sin(y * 1.7 + r2 * 6.2832);
    float dx = fx - cx;
    // the drop itself, a little longer than it is wide
    float dh = length(vec2(dx, up * 0.72)) / 0.21;
    float drop = max(0.0, 1.0 - dh * dh);
    drop *= drop;
    // the film of water behind it narrows with distance
    float behind = smoothstep(0.0, 0.25, up) * (1.0 - smoothstep(2.0, 6.0, up));
    float w = 0.02 + 0.075 * (1.0 - smoothstep(0.0, 5.0, up));
    float streak = (1.0 - smoothstep(w * 0.4, w, abs(dx))) * behind;
    // and breaks up into round beads, unevenly spaced, that dry as they are left behind
    float k = floor(y / 0.36);
    float r3 = h11(k * 3.17 + id * 11.9 + seed);
    float by = (k + 0.5 + (r3 - 0.5) * 0.45) * 0.36;
    float bx = (r1 - 0.5) * 0.45 + 0.11 * sin(by * 1.7 + r2 * 6.2832) + (r3 - 0.5) * 0.05;
    float age = head - by;
    age += span * step(age, -span * 0.5);
    float size = (0.055 + 0.075 * fract(r3 * 7.3)) * (1.0 - 0.55 * smoothstep(0.4, 5.0, age));
    float db = length(vec2(fx - bx, (y - by) * 0.9)) / size;
    float bead = max(0.0, 1.0 - db * db);
    bead *= bead * step(0.22, r3) * smoothstep(0.3, 0.7, age) * (1.0 - smoothstep(4.0, 6.0, age));
    return vec2(drop + bead * 0.75, max(streak, max(drop, bead)));
  }

  vec2 wetPane(vec2 p, float t, float a0, float a1, float a2) {
    float h = beadField(p, t, 0.012) * a0;
    vec2 big = runField(p, t, 0.044, 1.0) * a1;
    vec2 small = runField(p + vec2(0.021, 0.0), t * 1.25, 0.025, 7.0) * a2;
    return vec2(clamp(h + big.x + small.x, 0.0, 1.0), max(big.y, small.y));
  }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }

  vec3 turn(vec3 v, vec4 cam) {
    float c = cos(cam.z), s = sin(cam.z);
    v = vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
    c = cos(cam.w); s = sin(cam.w);
    return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c);
  }

  // past the bottom edge: mirror (more of the trees below); past the top: clamp (sky)
  vec2 edge(vec2 uv) {
    uv.x = uv.x < 0.0 ? -uv.x : (uv.x > 1.0 ? 2.0 - uv.x : uv.x);
    uv.y = uv.y < 0.0 ? -uv.y : min(uv.y, 0.999);
    return uv;
  }

  float coverOf(vec3 d) { return clamp((d.b - 0.5) * 2.0, 0.0, 1.0); }
  float waterOf(vec3 d) { return d.b < 0.495 ? d.g : 0.0; }
  float sparkOf(vec3 d) { return d.b < 0.48 ? d.b / 0.45 : 0.0; }

  // ---------------------------------------------------------------- moving things

  float glow(vec2 p, vec2 c, float r) {
    vec2 d = (p - c) / r;
    return exp(-dot(d, d));
  }

  // A vehicle sprite, sampled at the detail its size on screen needs. Returns linear colour
  // premultiplied by coverage.
  vec4 vehicle(int id, vec2 t, bool night, float lod) {
    vec4 r = spr[id];
    vec2 uv = r.xy + clamp(t, 0.0, 1.0) * r.zw;
    vec4 c = night ? textureLod(vehNight, uv, lod) : textureLod(vehDay, uv, lod);
    if (c.a < 0.002) return vec4(0.0);
    return vec4(pow(c.rgb / c.a, vec3(2.2)) * c.a, c.a);
  }

  // One thing: base line a -> b (back to front) in plate uv, height h (v units), kind.sprite,
  // sqrt(10 m / depth) for where it stands, and an extra (brake light, or a boat's wake).
  vec3 thing(vec3 col, vec4 s0, vec4 s1, vec2 uvInf, vec2 delta, float wHit, float water, float aspect, float px, bool night) {
    float kind = floor(s1.z);
    float variant = fract(s1.z);
    float ws = s1.y * kb;
    vec2 uv = uvInf + delta * ws;
    vec2 p = vec2(uv.x * aspect, uv.y);
    vec2 a = vec2(s0.x * aspect, s0.y);
    vec2 b = vec2(s0.z * aspect, s0.w);
    float h = s1.x;
    // something nearer (a bridge tower, the deck) stands in front. Boats pass close behind the
    // bridge and the tram runs under its Pest end, so a hull or a tram gives way at a small
    // difference in depth (the bridge is entered a little nearer in the depth map for this);
    // a boat's reflection keeps to the water.
    bool hidden = ws < wHit * 0.9 - 1e-5;
    bool hiddenBody = ws < wHit * (kind < 4.5 ? 0.97 : 0.9) - 1e-5;

    if (kind < 4.5) {
      // cars, buses, the tram and boats: a sprite stretched along the road (or the river), so it
      // follows the slope of the bridge and the curve of the embankment
      float span = b.x - a.x;
      if (abs(span) < 1e-6) return col;
      int id = int(variant * 64.0 + 0.5);
      float extra = s1.w;
      float tx = (p.x - a.x) / span;
      float yb = mix(a.y, b.y, clamp(tx, 0.0, 1.0));
      float ty = (p.y - yb) / max(h, 1e-6);
      // texels per screen pixel along the length: pick the mip level to match
      float lod = log2(max(spr[id].z * atlasW * px / abs(span), 1.0));
      vec4 lp = lamps[id];
      bool boat = kind > 3.5;
      if (!boat && !hiddenBody) {
        // a soft contact shadow on the road by day
        if (!night && ty < 0.02 && ty > -0.16) {
          float sh = smoothstep(-0.16, 0.0, ty) * smoothstep(-0.02, 0.06, tx) * smoothstep(1.02, 0.94, tx);
          col *= 1.0 - 0.32 * sh;
        }
        // lamps: dipped beams ahead, tail lights behind (brighter when braking)
        vec2 head = vec2(mix(a.x, b.x, lp.x) + sign(span) * px, mix(a.y, b.y, lp.x) + lp.y * h);
        vec2 tail = vec2(mix(a.x, b.x, lp.z) - sign(span) * px, mix(a.y, b.y, lp.z) + lp.w * h);
        float r = max(h * 0.16, px * 0.8);
        if (night) {
          col += vec3(1.0, 0.92, 0.78) * (glow(p, head, r) * 1.1 + glow(p, head + vec2(sign(span) * r * 2.5, 0.0), r * 3.2) * 0.1);
          col += vec3(1.0, 0.12, 0.05) * (glow(p, tail, r * 0.8) * (0.7 + 1.3 * extra) + glow(p, tail, r * 2.6) * (0.06 + 0.12 * extra));
        } else {
          col += vec3(1.0, 0.1, 0.04) * glow(p, tail, r * 0.7) * extra * 0.7;
        }
      }
      if (tx < -0.6 || tx > 1.1) return col;
      if (ty >= 0.0 && ty <= 1.0 && tx >= 0.0 && tx <= 1.0) {
        if (hiddenBody) return col;
        vec4 sp = vehicle(id, vec2(tx, ty), night, lod);
        return col * (1.0 - sp.a) + sp.rgb;
      }
      if (!boat || hidden) return col;
      // the river: a reflection mirrored at the waterline, broken by the current, a wake behind
      float under = -ty;
      if (under <= 0.0 || water < 0.3) return col;
      float fade = (1.0 - smoothstep(0.0, 0.85, under)) * water;
      if (tx >= 0.0 && tx <= 1.0 && under < 0.85) {
        // (waves tilt it a little; the blurrier look-up stands for the ones too small to see)
        float wob = (noise(vec2(p.x * 90.0, p.y * 420.0 - time * 0.5)) - 0.5) * 0.02;
        vec4 rf = vehicle(id, vec2(tx + wob, under * 1.15 + wob * 3.0), night, max(lod, 0.0) + 2.0);
        col = mix(col, col * (1.0 - rf.a) + rf.rgb * (night ? 0.75 : 0.55), fade * (night ? 0.8 : 0.55));
      }
      if (!night) {
        // foam: a bow wave and a widening wake astern, stronger the faster the boat goes
        float back = -tx;
        float wake = smoothstep(0.0, 0.05, back) * (1.0 - smoothstep(0.1, 0.6, back)) * smoothstep(0.12 + back * 0.25, 0.0, under);
        float bow = smoothstep(0.9, 1.0, tx) * (1.0 - smoothstep(1.0, 1.06, tx)) * smoothstep(0.08, 0.0, under);
        float churn = noise(vec2(p.x * 1800.0 + time * 2.0, p.y * 3000.0));
        col = mix(col, vec3(0.92, 0.94, 0.95), clamp((wake * 0.55 + bow * 0.45) * churn * extra * water, 0.0, 0.6));
      }
      return col;
    }
    return col;
  }

  #define THINGS(S0, S1, COUNT, NIGHT) for (int i = 0; i < NS; i++) { if (i >= COUNT) break; col = thing(col, S0[i], S1[i], uvInf, delta, wHit, water, cam.y, px, NIGHT); }

  // ---------------------------------------------------------------- the river

  #define bankAt(B, X) mix(B[int(clamp((X), 0.0, 0.9999) * float(NB - 1))], B[int(clamp((X), 0.0, 0.9999) * float(NB - 1)) + 1], fract(clamp((X), 0.0, 0.9999) * float(NB - 1)))

  // Slopes of the water (x across, y towards us), about -1..1. Three trains of waves, long crests
  // across the wind, drifting downstream. Each fades out before it gets finer than a pixel, so
  // the far river is smooth instead of shimmering.
  vec2 waves(float x, float d, float foot) {
    float a = noise(vec2(x * 0.055 - time * 0.10, d * 0.26 + time * 0.10)) - 0.5;
    float b = noise(vec2(x * 0.14 - time * 0.17 + 7.0, d * 0.62 - time * 0.13)) - 0.5;
    float c = noise(vec2(x * 0.42 - time * 0.30 + 3.0, d * 1.7 + time * 0.22)) - 0.5;
    float fa = 1.0 - smoothstep(0.9, 2.6, foot);
    float fb = 1.0 - smoothstep(0.35, 1.1, foot);
    float fc = 1.0 - smoothstep(0.12, 0.42, foot);
    return vec2(a * fa * 0.9 + b * fb * 0.7, a * fa + b * fb * 0.85 + c * fc * 0.6);
  }

  // ---------------------------------------------------------------- one photo

  #define PHOTO(NAME, PLATE, DATA, FILL, CAM, FG, BANK, S0, S1, COUNT, NIGHT)                                 \\
  vec3 NAME(vec3 Pw, vec3 dw) {                                                                       \\
    vec4 cam = CAM;                                                                                   \\
    vec3 P = turn(Pw - stand, cam);                                                                   \\
    vec3 d = turn(dw, cam);                                                                           \\
    vec2 n = d.xy / max(d.z, 1e-3);                                                                   \\
    vec2 k = vec2(1.0, cam.y) / (2.0 * cam.x);                                                        \\
    vec2 uvInf = 0.5 + n * k;                                                                         \\
    vec2 delta = (P.xy - n * P.z) * k;                                                                \\
    /* mip selection from the smooth view direction: parallax jumps at edges would blur them */       \\
    vec2 gx = dFdx(uvInf), gy = dFdy(uvInf);                                                          \\
    /* through wet glass the direction jumps from drop to drop: size the look-up from the pixel */    \\
    if (rain > 0.001) { gx = vec2(gPix * k.x * gBlur, 0.0); gy = vec2(0.0, gPix * k.y * gBlur); }    \\
    /* background: settle on the depth the ray meets */                                               \\
    vec2 uv = uvInf;                                                                                  \\
    vec3 dat;                                                                                         \\
    for (int i = 0; i < 5; i++) {                                                                     \\
      dat = texture2D(DATA, edge(uv)).rgb;                                                            \\
      uv = uvInf + delta * (dat.r * kb);                                                              \\
    }                                                                                                 \\
    dat = texture2D(DATA, edge(uv)).rgb;                                                              \\
    float wHit = dat.r * kb;                                                                          \\
    float water = waterOf(dat);                                                                       \\
    float spark = sparkOf(dat);                                                                       \\
    float px = max(fwidth(uv.y), 1e-5);                                                               \\
    /* the river: where on the water this is (metres across, metres away), and its waves */           \\
    /* (from the river's own plane, exact; the data map's 8 bits would step by 28 m out there) */     \\
    float D = FG.z / max(FG.w - uv.y, 2e-3);                                                          \\
    float xw = (uv.x - 0.5) * D * 2.0 * cam.x;                                                        \\
    float foot = fwidth(D) + 0.02;                                                                    \\
    vec2 wave = water > 0.01 ? waves(xw, D, foot) : vec2(0.0);                                        \\
    vec2 rip = vec2(wave.x * 0.5, wave.y) * (1.5 / D) * water;                                        \\
    vec2 cuv = edge(uv + rip);                                                                        \\
    vec3 base = textureGrad(PLATE, cuv, gx, gy).rgb;                                                            \\
    /* sky: a slow drift of the clouds (two offsets cross-faded so it never jumps) */                 \\
    float sky = NIGHT ? 0.0 : smoothstep(0.53, 0.58, cuv.y) * step(dat.r, 0.002);                     \\
    if (sky > 0.0) {                                                                                  \\
      float ph = fract(time / 45.0);                                                                  \\
      vec2 o1 = vec2(ph * 0.014, 0.0), o2 = vec2(fract(ph + 0.5) * 0.014, 0.0);                       \\
      vec3 drift = mix(textureGrad(PLATE, edge(cuv - o1), gx, gy).rgb, textureGrad(PLATE, edge(cuv - o2), gx, gy).rgb, abs(ph * 2.0 - 1.0)); \\
      base = mix(base, drift, sky);                                                                   \\
    }                                                                                                 \\
    /* where the photo has a tree in front, use the guessed background instead */                     \\
    vec3 col = mix(base, textureGrad(FILL, cuv, gx, gy).rgb, coverOf(dat));                                     \\
    if (water > 0.01) {                                                                               \\
      /* the mirror: the far bank folded over its waterline. Waves tilt the mirror, which draws */    \\
      /* every light out into an upright streak, longer the nearer the water is */                    \\
      float vb = bankAt(BANK, uv.x);                                                                  \\
      float below = max(vb - uv.y, 0.0);                                                              \\
      float reach = 0.008 + below * 0.42;                                                             \\
      vec2 rx = gx * (2.0 + below * 14.0), ry = gy * (3.0 + below * 40.0);                            \\
      vec3 mir = vec3(0.0);                                                                           \\
      for (int i = 0; i < 4; i++) {                                                                   \\
        float k = (float(i) - 1.5) / 1.5;                                                             \\
        vec2 m = vec2(uv.x + wave.x * 0.010, 2.0 * vb - uv.y + (k * 0.5 + wave.y * 0.45) * reach);    \\
        mir += textureGrad(PLATE, edge(vec2(m.x, max(m.y, vb + 0.002))), rx, ry).rgb;                 \\
      }                                                                                               \\
      mir *= 0.25;                                                                                    \\
      /* water mirrors most at a glancing angle: strongest by the far bank */                         \\
      float fr = (NIGHT ? 0.10 : 0.05) + (NIGHT ? 0.34 : 0.26) * exp(-below * 5.5);                   \\
      fr *= water * (1.0 + wave.y * 0.22);                                                            \\
      float dark = 1.0 - smoothstep(0.10, 0.45, dot(col, vec3(0.2126, 0.7152, 0.0722)));              \\
      col = mix(col, mir, fr * (NIGHT ? 0.35 + 0.65 * dark : 0.8));                                   \\
      if (!NIGHT) {                                                                                   \\
        /* a little sun on the crests */                                                              \\
        col += vec3(1.0, 0.95, 0.86) * smoothstep(0.55, 1.0, wave.y) * spark * water * 0.10;          \\
      }                                                                                               \\
    }                                                                                                 \\
    /* the small world: tram 2 and the boats */                                                    \\
    THINGS(S0, S1, COUNT, NIGHT)                                                                      \\
    /* foreground plane: trees and roofs right below the terrace, swaying */                          \\
    vec2 uf = uvInf + delta * FG.x;                                                                   \\
    vec3 df = texture2D(DATA, edge(uf)).rgb;                                                          \\
    float sw = coverOf(df) > 0.0 ? df.g : 0.0;                                                        \\
    float gust = 0.6 + 0.4 * sin(time * 0.31) * sin(time * 0.17 + 1.3);                               \\
    vec2 bend = vec2(                                                                                 \\
      sin(time * 0.7 + uf.y * 9.0 + uf.x * 4.0) * 0.6 + sin(time * 1.3 + uf.x * 23.0) * 0.25,         \\
      sin(time * 0.9 + uf.x * 13.0) * 0.35) * FG.y * wind * gust * sw;                                \\
    vec2 ufs = edge(uf + bend * vec2(1.0, cam.y));                                                    \\
    float cover = coverOf(texture2D(DATA, ufs).rgb);                                                  \\
    col = mix(col, textureGrad(PLATE, ufs, gx, gy).rgb, cover);                                                 \\
    return col;                                                                                       \\
  }

  PHOTO(photoA, plateA, dataA, fillA, camA, fgA, bankA, sA0, sA1, countA, true)
  PHOTO(photoB, plateB, dataB, fillB, camB, fgB, bankB, sB0, sB1, countB, false)

  void main() {
    // window space: x right, y up, z into the city
    vec3 Pw = vec3(vWorld.xy - origin.xy, origin.z - vWorld.z);
    vec3 dw = normalize(Pw - viewer);
    // where this ray passes the pane
    Pw = viewer + dw * (-viewer.z / max(dw.z, 1e-3));
    float mist = 0.0;
    if (rain > 0.001) {
      gPix = length(fwidth(dw.xy / max(dw.z, 1e-3)));
      vec2 pm = Pw.xy;                                  // metres across the pane
      // from across the room a bead is smaller than a pixel: each size of water fades out
      // before it can turn into noise
      float pxm = max(length(fwidth(pm)), 1e-6);
      float t = time;
      float a0 = smoothstep(0.1, 0.7, rain) * clamp(0.0035 / pxm / 2.5 - 1.0, 0.0, 1.0);
      float a1 = smoothstep(0.0, 0.5, rain) * clamp(0.0090 / pxm / 2.5 - 1.0, 0.0, 1.0);
      float a2 = smoothstep(0.2, 0.8, rain) * clamp(0.0052 / pxm / 2.5 - 1.0, 0.0, 1.0);
      vec2 c = wetPane(pm, t, a0, a1, a2);
      float e = max(0.0006, pxm * 0.75);
      vec2 slope = vec2(wetPane(pm + vec2(e, 0.0), t, a0, a1, a2).x - c.x, wetPane(pm + vec2(0.0, e), t, a0, a1, a2).x - c.x) / e;
      // water wipes the mist: under a drop, and along the streak it left
      float clear = clamp(smoothstep(0.03, 0.2, c.x) + c.y, 0.0, 1.0);
      mist = (1.0 - clear) * rain;
      // each drop is a small lens: bend the view by the slope of its surface. A pixel inside one
      // takes in a wide piece of the city, so the look-up is as blurred as the lens is strong
      vec2 bend = clamp(slope * 0.0009, -0.22, 0.22);
      gBlur = 1.5 + 1.7 * mist + min(0.7 * length(fwidth(bend)) / max(gPix, 1e-6), 40.0);
      dw = normalize(dw + vec3(bend, 0.0));
    }
    vec3 col;
    if (mixT <= 0.001) col = photoA(Pw, dw) * gain.x;
    else if (mixT >= 0.999) col = photoB(Pw, dw) * gain.y;
    else col = mix(photoA(Pw, dw) * gain.x, photoB(Pw, dw) * gain.y, mixT);
    // misted glass scatters a little of the room's warmth back
    col = mix(col, col * 0.93 + vec3(0.035, 0.026, 0.018), mist);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------------- the small world

interface PathPoint {
  u: number;
  v: number;
  D: number;
  s: number; // metres along the path
}

class Track {
  readonly pts: PathPoint[];
  readonly length: number;

  constructor(raw: Path, fx: number, offsetV = 0) {
    let s = 0;
    let prev: { X: number; Z: number } | null = null;
    this.pts = raw.map(([x, y, D]) => {
      const X = ((x - 0.5) / fx) * D;
      if (prev) s += Math.hypot(X - prev.X, D - prev.Z);
      prev = { X, Z: D };
      return { u: x, v: 1 - y + offsetV, D, s };
    });
    this.length = s;
  }

  at(s: number): { u: number; v: number; D: number } {
    const p = this.pts;
    if (s <= 0) return p[0];
    if (s >= this.length) return p[p.length - 1];
    let i = 1;
    while (i < p.length - 1 && p[i].s < s) i++;
    const a = p[i - 1];
    const b = p[i];
    const t = (s - a.s) / Math.max(b.s - a.s, 1e-6);
    return { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t, D: a.D + (b.D - a.D) * t };
  }
}

interface Mover {
  track: Track;
  s: number;
  dir: 1 | -1;
  /** speed now and the speed it would like (m/s) */
  v: number;
  v0: number;
  acc: number;
  length: number;
  height: number;
  kind: number;
  sprite: number;
  /** brake lights 0..1 (smoothed) */
  brake: number;
  /** tram: where it will stop next (metres along the track) and how long it has left there */
  stops: number[];
  dwell: number;
  phase: number;
}

interface Lane {
  track: Track;
  dir: 1 | -1;
  kind: number;
  max: number;
  gap: [number, number];
  speed: [number, number];
  /** which sprites this lane draws, with weights */
  pool: { sprite: number; w: number }[];
  stops?: number[];
  timer: number;
}

export interface VehicleSprite {
  name: string;
  kind: 'car' | 'bus' | 'tram' | 'boat';
  length: number;
  height: number;
  uv: [number, number, number, number];
  lamps: { head: [number, number]; tail: [number, number] };
}

export interface VehicleMeta {
  size: [number, number];
  sprites: VehicleSprite[];
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Car-following (the intelligent driver model): ease up behind whoever is ahead, keep a time gap. */
function idm(v: number, v0: number, gap: number, dv: number, amax: number, bcomf: number): number {
  const s0 = 2.0;
  const T = 1.3;
  const sStar = s0 + Math.max(0, v * T + (v * dv) / (2 * Math.sqrt(amax * bcomf)));
  const free = 1 - Math.pow(v / Math.max(v0, 0.1), 4);
  return amax * (free - (gap < Infinity ? Math.pow(sStar / Math.max(gap, 0.3), 2) : 0));
}

/** Tram 2 and the river boats for one photo, packed into shader uniforms. (No cars, buses, plane
 *  or birds: they made the view busy; the tram and the boats move slowly, as they do.) */
class World {
  private readonly lanes: Lane[] = [];
  private readonly movers: Mover[] = [];
  private clock = 0;
  count = 0;

  constructor(
    private readonly photo: WindowPhoto,
    private readonly night: boolean,
    private readonly s0: THREE.Vector4[],
    private readonly s1: THREE.Vector4[],
    private readonly sprites: VehicleSprite[],
  ) {
    const p = photo.paths;
    const fx = photo.fx;
    const idx = (name: string) => Math.max(0, sprites.findIndex((x) => x.name === name));
    const lane = (raw: Path, dir: 1 | -1, kind: number, max: number, gap: [number, number], speed: [number, number], pool: Lane['pool'], offsetV = 0, stops?: number[]) =>
      this.lanes.push({ track: new Track(raw, fx, offsetV), dir, kind, max, gap, speed, pool, stops, timer: rand(0, gap[1]) });
    // tram 2 runs along the river on the Pest side, at city speed, and stops on the way
    const tram = (night ? p.quay : p.tram) as Path;
    lane(tram, 1, 3, 1, [40, 80], [5.2, 6.2], [{ sprite: idx('tram'), w: 1 }], night ? -0.0005 : 0, [0.38, 0.74]);
    lane(tram, -1, 3, 1, [50, 90], [5.2, 6.2], [{ sprite: idx('tram'), w: 1 }], night ? -0.0005 : 0, [0.3, 0.66]);
    // river boats, slow (about walking pace from up here): a sightseeing boat and a cruise ship
    const river = p.river as Path[];
    lane(river[0], -1, 4, 1, [60, 120], [1.8, 2.3], [{ sprite: idx('sightseeing'), w: 1 }]);
    lane(river[1], 1, 4, 1, [50, 100], [2.0, 2.6], [{ sprite: idx('cruise'), w: 1 }]);
    // start with the world already busy
    for (let i = 0; i < 300; i++) this.update(0.5, true);
  }

  private pick(pool: Lane['pool']): number {
    const total = pool.reduce((a, b) => a + b.w, 0);
    let r = Math.random() * total;
    for (const e of pool) if ((r -= e.w) <= 0) return e.sprite;
    return pool[0].sprite;
  }

  private spawn(l: Lane): void {
    const busy = this.movers.filter((m) => m.track === l.track && m.dir === l.dir && m.kind === l.kind);
    if (busy.length >= l.max) return;
    const start = l.dir > 0 ? 0 : l.track.length;
    if (busy.some((m) => Math.abs(m.s - start) < m.length + 16)) return;
    const sprite = this.pick(l.pool);
    const sp = this.sprites[sprite];
    const v0 = sp.kind === 'bus' ? l.speed[0] * 0.85 : rand(l.speed[0], l.speed[1]);
    const stops = (l.stops ?? []).map((f) => f * l.track.length).sort((x, y) => (x - y) * l.dir);
    this.movers.push({
      track: l.track,
      s: start,
      dir: l.dir,
      v: v0 * 0.9,
      v0,
      acc: 0,
      length: sp?.length ?? 4.4,
      height: sp?.height ?? 1.5,
      kind: l.kind,
      sprite,
      brake: 0,
      stops,
      dwell: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  update(dt: number, warm = false): void {
    this.clock += dt;
    for (const l of this.lanes) {
      l.timer -= dt;
      if (l.timer <= 0) {
        this.spawn(l);
        l.timer = rand(l.gap[0], l.gap[1]);
      }
    }
    // integrate in small steps so the following model stays smooth at any frame rate
    const n = Math.max(1, Math.ceil(dt / 0.1));
    const h = dt / n;
    for (let k = 0; k < n; k++) this.drive(h);
    for (let i = this.movers.length - 1; i >= 0; i--) {
      const m = this.movers[i];
      if (m.s < -m.length - 20 || m.s > m.track.length + m.length + 20) this.movers.splice(i, 1);
    }
    if (!warm) this.pack();
  }

  private drive(h: number): void {
    for (const m of this.movers) {
      const tram = m.kind === 3;
      const boat = m.kind === 4;
      const amax = tram ? 0.55 : boat ? 0.08 : m.length > 8 ? 1.0 : 1.6;
      const bcomf = tram ? 0.8 : boat ? 0.08 : 2.2;
      // whoever is ahead in the same lane
      let gap = Infinity;
      let dv = 0;
      for (const o of this.movers) {
        if (o === m || o.track !== m.track || o.dir !== m.dir || o.kind !== m.kind) continue;
        const d = (o.s - m.s) * m.dir - (o.length + m.length) / 2;
        if (d > -1 && d < gap) {
          gap = Math.max(d, 0.05);
          dv = m.v - o.v;
        }
      }
      // a tram stop is a car that never moves, until the doors have closed
      if (tram && m.stops.length) {
        const stopGap = (m.stops[0] - m.s) * m.dir - m.length / 2;
        if (m.dwell > 0) {
          m.dwell -= h;
          m.v = 0;
          m.acc = -1;
          if (m.dwell <= 0) m.stops.shift();
          m.brake += (1 - m.brake) * Math.min(1, h * 6);
          continue;
        }
        if (stopGap < 0.6 && m.v < 0.25) {
          m.dwell = rand(12, 22);
          continue;
        }
        if (stopGap < gap) {
          gap = Math.max(stopGap, 0.05);
          dv = m.v;
        }
      }
      m.acc = Math.max(-6, idm(m.v, m.v0, gap, dv, amax, bcomf));
      m.v = Math.max(0, m.v + m.acc * h);
      m.s += m.dir * m.v * h;
      const braking = m.acc < -0.5 || (m.v < 0.3 && gap < 12) ? 1 : 0;
      m.brake += (braking - m.brake) * Math.min(1, h * 6);
    }
  }

  hurry(): void {
    for (const l of this.lanes) l.timer = Math.min(l.timer, rand(1, 4));
  }

  private pack(): void {
    const { fy } = this.photo;
    let n = 0;
    const put = (a: { u: number; v: number }, b: { u: number; v: number }, h: number, R: number, kind: number, extra: number) => {
      if (n >= NS) return;
      this.s0[n].set(a.u, a.v, b.u, b.v);
      this.s1[n].set(h, R, kind, extra);
      n++;
    };
    // far things first, so nearer ones paint over them
    const sorted = this.movers.map((m) => ({ m, D: m.track.at(m.s).D })).sort((p, q) => q.D - p.D);
    for (const { m, D } of sorted) {
      const back = { ...m.track.at(m.s - (m.dir * m.length) / 2) };
      const front = { ...m.track.at(m.s + (m.dir * m.length) / 2) };
      const hv = (m.height * fy) / D;
      let extra = m.brake;
      if (m.kind === 4) {
        // boats ride the swell: a slow bob and a little pitch
        const bob = Math.sin(this.clock * 0.7 + m.phase) * 0.035 * hv;
        const pitch = Math.sin(this.clock * 0.43 + m.phase * 1.7) * 0.02 * hv;
        back.v += bob - pitch;
        front.v += bob + pitch;
        extra = m.v / Math.max(m.v0, 0.1);
      }
      put(back, front, hv, Math.sqrt(10 / D), m.kind + m.sprite / 64, extra);
    }
    this.count = n;
  }
}

// ------------------------------------------------------------------------- the view

/** The pane itself: nothing but what it mirrors, strongest at a glancing look. */
const paneVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const paneFragment = /* glsl */ `
  uniform float mixT;
  varying vec3 vWorld;
  ${ROOM_REFLECTION}
  void main() {
    vec3 v = normalize(vWorld - cameraPosition);
    float c = clamp(abs(v.z), 0.0, 1.0);
    // two faces of glass: 8% straight on, a mirror at a grazing angle
    float f = 0.04 + 0.96 * pow(1.0 - c, 5.0);
    f = 2.0 * f / (1.0 + f);
    vec3 r = vec3(v.xy, -v.z);
    gl_FragColor = vec4(roomLight(vWorld, r, 0.10, mixT) * f, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // laid over a picture that is already display-encoded: a screen blend, held back a little
    gl_FragColor = vec4(gl_FragColor.rgb * 0.36, 1.0);
  }
`;

export class WindowView {
  readonly mesh: THREE.Mesh;
  readonly pane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly material: THREE.ShaderMaterial;
  readonly drops = new Rain();
  private readonly origin: THREE.Vector3;
  private readonly size: [number, number];
  private readonly worlds: Record<State, World>;
  /** how the photos hang, and how far they are turned aside for the view at hand (core/sight.ts) */
  private readonly hangs: Record<State, Hang>;
  private readonly turn: Record<State, Glide> = { evening: new Glide(0), day: new Glide(0) };
  private readonly wide: Record<State, Glide> = { evening: new Glide(1), day: new Glide(1) };
  private readonly sights = new Sights();
  private readonly held: Aim = { turn: 0, wide: 1 };
  /**
   * Where the photos were taken from (window space): where the visitor stands at the window, or at
   * the telescope. There the picture is the photograph itself; anywhere else the near trees slide
   * in front of the city, and a strip of the background guessed behind them shows.
   */
  private readonly stand = new Glide3(new THREE.Vector3());

  /** Background: inverse virtual depth = sqrt(10 m / depth) * KB. A gentle squeeze of real
   *  distances, so the bridge and the far bank still slide against each other a little. */
  static readonly KB = 0.12;

  /** The foreground plane's virtual distance for a real one (same squeeze). */
  static virtualDepth(metres: number): number {
    return 1 / (Math.sqrt(10 / metres) * WindowView.KB);
  }

  constructor(opts: {
    center: THREE.Vector3;
    size: [number, number];
    meta: WindowMeta;
    evening: WindowTextures;
    day: WindowTextures;
    vehicles: VehicleMeta;
    vehicleTextures: { day: THREE.Texture; night: THREE.Texture };
    reflect: ReflectUniforms;
  }) {
    const { meta } = opts;
    this.origin = opts.center.clone();
    this.size = opts.size;
    const vecs = () => Array.from({ length: NS }, () => new THREE.Vector4());
    const sA0 = vecs();
    const sA1 = vecs();
    const sB0 = vecs();
    const sB1 = vecs();
    const bank = (p: WindowPhoto) => Array.from({ length: NB }, (_, i) => 1 - (p.bank?.[i] ?? p.horizon + 0.1));
    const near = (p: WindowPhoto) => 1 / WindowView.virtualDepth(p.foreground);
    this.hangs = { evening: hang(WINDOW_VIEW.evening, near(meta.evening)), day: hang(WINDOW_VIEW.day, near(meta.day)) };
    const cam = (p: WindowPhoto, h: Hang) => new THREE.Vector4(h.half, p.size[0] / p.size[1], h.yaw, h.pitch);
    this.material = new THREE.ShaderMaterial({
      name: 'window-view',
      uniforms: {
        plateA: { value: opts.evening.plate },
        dataA: { value: opts.evening.data },
        fillA: { value: opts.evening.fill },
        plateB: { value: opts.day.plate },
        dataB: { value: opts.day.data },
        fillB: { value: opts.day.fill },
        camA: { value: cam(meta.evening, this.hangs.evening) },
        camB: { value: cam(meta.day, this.hangs.day) },
        // the near trees: their parallax and how far they sway; then the river's plane
        fgA: { value: new THREE.Vector4(this.hangs.evening.near, 0.0008, meta.evening.river, 1 - meta.evening.horizon) },
        fgB: { value: new THREE.Vector4(this.hangs.day.near, 0.0011, meta.day.river, 1 - meta.day.horizon) },
        sA0: { value: sA0 },
        sA1: { value: sA1 },
        sB0: { value: sB0 },
        sB1: { value: sB1 },
        countA: { value: 0 },
        countB: { value: 0 },
        kb: { value: WindowView.KB },
        mixT: { value: 0 },
        time: { value: 0 },
        wind: { value: 1 },
        gain: { value: new THREE.Vector2(WINDOW_VIEW.evening.gain, WINDOW_VIEW.day.gain) },
        origin: { value: this.origin },
        stand: { value: new THREE.Vector3() },
        viewer: { value: new THREE.Vector3(0, 0, -3) },
        bankA: { value: bank(meta.evening) },
        bankB: { value: bank(meta.day) },
        vehDay: { value: opts.vehicleTextures.day },
        vehNight: { value: opts.vehicleTextures.night },
        spr: { value: Array.from({ length: NSPR }, (_, i) => new THREE.Vector4(...(opts.vehicles.sprites[i]?.uv ?? [0, 0, 0, 0]))) },
        lamps: {
          value: Array.from({ length: NSPR }, (_, i) => {
            const l = opts.vehicles.sprites[i]?.lamps;
            return l ? new THREE.Vector4(l.head[0], l.head[1], l.tail[0], l.tail[1]) : new THREE.Vector4();
          }),
        },
        atlasW: { value: opts.vehicles.size[0] },
        rain: { value: 0 },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      toneMapped: false,
      // nothing lies behind the city; the rain falls in front of it at any depth
      depthWrite: false,
    });
    this.worlds = {
      evening: new World(meta.evening, true, sA0, sA1, opts.vehicles.sprites),
      day: new World(meta.day, false, sB0, sB1, opts.vehicles.sprites),
    };
    // the city hangs outside, beyond the balcony: any surface will do, the photo is looked up along
    // the line of sight. Drawn after the room, so nothing is shaded that a wall hides.
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(22, 14), this.material);
    this.mesh.position.copy(this.origin).add(new THREE.Vector3(0, 0, -2.6));
    this.mesh.name = 'window_view';
    this.mesh.renderOrder = 1;
    this.pane = new THREE.Mesh(
      new THREE.PlaneGeometry(opts.size[0], opts.size[1]),
      new THREE.ShaderMaterial({
        name: 'pane',
        uniforms: { mixT: this.material.uniforms.mixT, ...opts.reflect } as unknown as Record<string, THREE.IUniform>,
        vertexShader: paneVertex,
        fragmentShader: paneFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcColorFactor,
      }),
    );
    this.pane.position.copy(this.origin);
    this.pane.name = 'window_pane';
    this.pane.renderOrder = 2;
  }

  /** Swap a photo's textures (the sharp plate arrives after the first frames). */
  setTextures(state: State, t: Partial<WindowTextures>): void {
    const k = state === 'evening' ? 'A' : 'B';
    if (t.plate) this.swap(`plate${k}`, t.plate);
    if (t.data) this.swap(`data${k}`, t.data);
    if (t.fill) this.swap(`fill${k}`, t.fill);
  }

  /** The traffic's sprite sheet for one light (the other light borrows it until its own arrives). */
  setVehicles(state: State, tex: THREE.Texture): void {
    this.swap(state === 'evening' ? 'vehNight' : 'vehDay', tex);
  }

  /** Put a texture in a slot; the one it replaces goes once nothing else shows it. */
  private swap(uniform: string, tex: THREE.Texture): void {
    const u = this.material.uniforms;
    const old = u[uniform].value as THREE.Texture | null;
    u[uniform].value = tex;
    if (old && old !== tex && !Object.values(u).some((x) => x.value === old)) old.dispose();
  }

  /** Live tuning: how one photo hangs behind the glass. */
  frame(state: State, v: Partial<(typeof WINDOW_VIEW)[State]>): void {
    this.hangs[state] = hang(Object.assign(WINDOW_VIEW[state], v), this.hangs[state].near);
    (this.material.uniforms.gain.value as THREE.Vector2).set(WINDOW_VIEW.evening.gain, WINDOW_VIEW.day.gain);
  }

  /**
   * Hang the photos for a view: everything its cameras can show through the pane (the pointer moves
   * them) falls inside each photo. Most views need no change; a few look so far to one side that
   * a photo turns by a handful of degrees, while the camera is on its way.
   * `lookout`: where the visitor stands to look out (at the window or the telescope).
   */
  aim(cameras: THREE.PerspectiveCamera[], lookout: THREE.Vector3, duration = 0): void {
    const { stand } = this.sights.clear();
    stand.subVectors(lookout, this.origin);
    stand.z *= -1;
    for (const c of cameras) this.sights.add(c, this.origin, this.size[0], this.size[1]);
    const go = <V>(glide: { freq: number; to(v: V): void; snap(v: V): void }, to: V): void => {
      if (duration > 0) {
        glide.freq = 1 / duration;
        glide.to(to);
      } else glide.snap(to);
    };
    go(this.stand, stand);
    for (const s of STATES) {
      const to = this.sights.aim(this.hangs[s], { turn: 0, wide: 1 }, { turn: 0, wide: 1 });
      go(this.turn[s], to.turn);
      go(this.wide[s], to.wide);
    }
  }

  /** Physics step (fixed rate), in time with the camera. */
  step(h: number): void {
    for (const s of STATES) {
      this.turn[s].step(h);
      this.wide[s].step(h);
    }
    this.stand.step(h);
  }

  /** Rain on the pane and over the balcony (0 dry .. 1 pouring), evenings only. Off until a
   *  visitor asks for it (or `?rain`): moving drops make the city behind them shimmer. */
  rain = /[?&]rain\b/.test(location.search) ? 0.4 : 0;
  private wet = this.rain;

  setState(t: number): void {
    this.material.uniforms.mixT.value = t;
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, reduceMotion: boolean, height = 900): void {
    const u = this.material.uniforms;
    u.time.value = reduceMotion ? 0 : time;
    u.wind.value = reduceMotion ? 0 : 1;
    // by day the pane is dry
    const evening = 1 - THREE.MathUtils.smoothstep(u.mixT.value as number, 0, 0.6);
    // a shower comes and goes over a couple of seconds
    this.wet += THREE.MathUtils.clamp(this.rain - this.wet, -dt * 0.25, dt * 0.25);
    // through the telescope the pane is far out of focus: the drops on it are gone
    const angle = Math.min(camera.fov, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect)));
    u.rain.value = this.wet * evening * THREE.MathUtils.smoothstep(angle, 16, 28);
    this.drops.update(time, reduceMotion ? 0 : this.wet * evening, camera, height);
    const v = u.viewer.value as THREE.Vector3;
    const p = camera.position;
    // window space: x right, y up, z into the city (three.js -z)
    v.set(p.x - this.origin.x, p.y - this.origin.y, -(p.z - this.origin.z));
    // on the way from one view to the next the edges stay out of sight too
    (u.stand.value as THREE.Vector3).copy(this.stand.value);
    this.sights.clear().stand.copy(this.stand.value);
    this.sights.add(camera, this.origin, this.size[0], this.size[1]);
    for (const [k, s] of [['camA', 'evening'], ['camB', 'day']] as const) {
      const c = u[k].value as THREE.Vector4;
      const h = this.hangs[s];
      this.sights.aim(h, { turn: this.turn[s].value, wide: this.wide[s].value }, this.held);
      c.x = h.half * this.held.wide;
      c.z = h.yaw + this.held.turn;
      c.w = h.pitch;
    }
    const step = reduceMotion ? 0 : dt;
    const t = u.mixT.value as number;
    // only the visible photo's world needs to move (both while they cross-fade)
    if (t < 0.999) this.worlds.evening.update(step);
    if (t > 0.001) this.worlds.day.update(step);
    u.countA.value = this.worlds.evening.count;
    u.countB.value = this.worlds.day.count;
  }

  /** Bring the tram, a boat and a plane forward (the window close-up should feel alive). */
  hurry(): void {
    this.worlds.evening.hurry();
    this.worlds.day.hurry();
  }
}
