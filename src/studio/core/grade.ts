import * as THREE from 'three';

// The colour grade, as the last step of tone mapping: AgX (the same curve Blender uses) with a
// little more contrast and colour, shadows leaning towards the blue hour outside and lights
// towards the lamps. It is a fixed curve, so it costs nothing and cannot flicker; there is no
// film grain for the same reason.

const LOOK = /* glsl */ `
  // the look, on AgX's display-referred values
  float L = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = pow(max(color, vec3(0.0)), vec3(1.07));
  color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.10);
  color += vec3(-0.006, 0.000, 0.010) * (1.0 - smoothstep(0.02, 0.38, L));
  color *= mix(vec3(1.0), vec3(1.012, 1.002, 0.982), smoothstep(0.45, 0.95, L));
`;

/** Write the grade into three.js's slot for a custom curve; use with THREE.CustomToneMapping. */
export function installGrade(): void {
  const C = THREE.ShaderChunk as Record<string, string>;
  const src = C.tonemapping_pars_fragment;
  if (src.includes('// the look')) return;
  const from = src.indexOf('vec3 AgXToneMapping( vec3 color ) {');
  const to = src.indexOf('// https://modelviewer.dev/examples/tone-mapping');
  const slot = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  const mark = '// Apply AgX look';
  if (from < 0 || to < 0 || !src.includes(slot) || !src.slice(from, to).includes(mark)) {
    throw new Error('three.js changed its tone mapping: the grade no longer fits');
  }
  const agx = src.slice(from, to).replace('AgXToneMapping', 'CustomToneMapping').replace(mark, `${LOOK}\n${mark}`);
  C.tonemapping_pars_fragment = src.replace(slot, agx);
}
