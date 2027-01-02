import * as THREE from 'three';

// Sunlight you can see in the air. A beam through a window pane is a slanted box: looked at along
// the sun's direction it is just the pane's rectangle. So instead of marching through the room,
// the shader slides both ends of the line of sight along the sun onto the window and measures
// how much of the line lies inside each pane. Exact, no noise, nothing that could flicker.
//
// The same few lines run in every material of the room, so the haze lies in front of things exactly
// as deep as it should. The built-in materials get them through three.js's fog slot (installAir):
// they copy their uniforms, so what never changes is set before they compile, and the one thing
// that does (how strong the sun is) travels as the fog's colour, which three.js keeps up to date.

export const MAX_PANES = 8;

export interface AirUniforms {
  /** x0, y0, x1, y1 of each pane in the plane of the window */
  airPanes: { value: THREE.Vector4[] };
  /** the rectangle round all of them: a line of sight that misses it crosses no beam */
  airAll: { value: THREE.Vector4 };
  /** the window's plane (z), the height of the desk top */
  airPlane: { value: THREE.Vector2 };
  /** the desk top: x0, z0, x1, z1. It keeps the sun off what is under it. */
  airDesk: { value: THREE.Vector4 };
  airSun: { value: THREE.Vector3 };
  /** colour × density; black at night */
  airLight: { value: THREE.Color };
}

export function airUniforms(): AirUniforms {
  return {
    airPanes: { value: Array.from({ length: MAX_PANES }, () => new THREE.Vector4(9, 9, 9, 9)) },
    airAll: { value: new THREE.Vector4(9, 9, 9, 9) },
    airPlane: { value: new THREE.Vector2(-2.39, 0.75) },
    airDesk: { value: new THREE.Vector4(9, 9, 9, 9) },
    airSun: { value: new THREE.Vector3(0.42, -0.38, 0.82) },
    airLight: { value: new THREE.Color(0, 0, 0) },
  };
}

const CODE = /* glsl */ `
  uniform vec4 airPanes[${MAX_PANES}];
  uniform vec4 airAll;
  uniform vec2 airPlane;
  uniform vec4 airDesk;
  uniform vec3 airSun;
  #ifdef USE_FOG
    #define airLight fogColor
    uniform vec3 fogColor;
  #else
    uniform vec3 airLight;
  #endif

  // the part (from, to) of the segment a→b that lies inside a rectangle; to < from when none does
  vec2 airSpan(vec2 a, vec2 b, vec4 r) {
    vec2 d = b - a;
    d = mix(d, vec2(1e-5), lessThan(abs(d), vec2(1e-5)));
    vec2 t0 = (r.xy - a) / d, t1 = (r.zw - a) / d;
    vec2 lo = min(t0, t1), hi = max(t0, t1);
    return vec2(max(max(lo.x, lo.y), 0.0), min(min(hi.x, hi.y), 1.0));
  }

  vec3 sunInAir(vec3 eye, vec3 p) {
    if (airLight.r <= 0.0) return vec3(0.0);
    // both ends slid along the sun onto the window
    vec2 k = airSun.xy / airSun.z;
    vec2 a = eye.xy - k * (eye.z - airPlane.x), b = p.xy - k * (p.z - airPlane.x);
    vec2 any = airSpan(a, b, airAll);
    if (any.y <= any.x) return vec3(0.0);
    // and up to the height of the desk top: what lies in its shadow does not glow
    vec2 h = airSun.xz / airSun.y;
    vec2 da = eye.xz - h * (eye.y - airPlane.y), db = p.xz - h * (p.y - airPlane.y);
    vec2 sh = airSpan(da, db, airDesk);
    float below = eye.y > airPlane.y ? (p.y < airPlane.y ? (eye.y - airPlane.y) / (eye.y - p.y) : 1.0) : 0.0;
    sh.x = max(sh.x, below);
    float sum = 0.0;
    for (int i = 0; i < ${MAX_PANES}; i++) {
      if (airPanes[i].x > 8.0) break;
      vec2 s = airSpan(a, b, airPanes[i]);
      sum += max(s.y - s.x, 0.0) - max(min(s.y, sh.y) - max(s.x, sh.x), 0.0);
    }
    vec3 v = p - eye;
    float len = length(v);
    // dust scatters forward: a beam is brightest when you look towards the window (by less than in
    // real air, or it would lie over the view like a veil)
    float c = dot(v / max(len, 1e-4), -normalize(airSun));
    float phase = 0.6 + 0.25 * c * c;
    return airLight * (1.0 - exp(-max(sum, 0.0) * len * 0.55)) * phase;
  }
`;

/** For the room's own shaders. */
export const AIR = CODE;

let installed = false;

/** Give three.js's built-in materials the same air. Call once the uniforms hold the window, before
 *  any material compiles; put the result in `scene.fog` and share its colour with `airLight`. */
export function installAir(u: AirUniforms): THREE.Fog {
  const C = THREE.ShaderChunk as Record<string, string>;
  if (!installed) {
    installed = true;
    C.fog_pars_vertex = '#ifdef USE_FOG\n  varying vec3 vAirPos;\n#endif\n';
    C.fog_vertex = '#ifdef USE_FOG\n  vAirPos = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif\n';
    C.fog_pars_fragment = `#ifdef USE_FOG\n  varying vec3 vAirPos;\n${CODE}\n#endif\n`;
    C.fog_fragment = '';
    // before tone mapping, where light still adds up
    C.opaque_fragment = `#ifdef USE_FOG\n  outgoingLight += sunInAir(cameraPosition, vAirPos);\n#endif\n${C.opaque_fragment}`;
  }
  const { airLight, ...fixed } = u;
  for (const lib of Object.values(THREE.ShaderLib as unknown as Record<string, { uniforms: Record<string, unknown> }>)) {
    if (lib.uniforms?.fogColor) Object.assign(lib.uniforms, fixed);
  }
  const fog = new THREE.Fog(0x000000, 1e6, 1e7);
  fog.color = airLight.value;
  return fog;
}
