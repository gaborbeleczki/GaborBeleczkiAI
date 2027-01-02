import * as THREE from 'three';

// The colour grade, as the last step of tone mapping: AgX (the same curve Blender uses) with a
// little more contrast and colour, shadows leaning towards the blue hour outside and lights
// towards the lamps. It is a fixed curve, so it costs nothing and cannot flicker; there is no
// film grain for the same reason.

const LOOK = /* glsl */ `
  {
    float lookL = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = pow(max(color, vec3(0.0)), vec3(1.07));
    color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.10);
    color += vec3(-0.006, 0.000, 0.010) * (1.0 - smoothstep(0.02, 0.38, lookL));
    color *= mix(vec3(1.0), vec3(1.012, 1.002, 0.982), smoothstep(0.45, 0.95, lookL));
  }
`;

const SLOT = /vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{\s*return color;\s*\}/;
/** AgX's contrast curve: what comes out of it is display-referred, the place for a look */
const CURVE = /color\s*=\s*agxDefaultContrastApprox\(\s*color\s*\);/;

/** Write the grade into three.js's slot for a custom curve. Returns the tone mapping to use: the
 *  graded curve, or plain AgX should a later three.js be laid out differently. */
export function installGrade(): THREE.ToneMapping {
  const C = THREE.ShaderChunk as Record<string, string>;
  const src = C.tonemapping_pars_fragment;
  if (src.includes('lookL')) return THREE.CustomToneMapping;
  // the function's text, to its closing brace
  const from = src.indexOf('vec3 AgXToneMapping(');
  let to = from < 0 ? -1 : src.indexOf('{', from);
  for (let depth = 0; to >= 0 && to < src.length; to++) {
    if (src[to] === '{') depth++;
    else if (src[to] === '}' && --depth === 0) break;
  }
  const agx = from < 0 ? '' : src.slice(from, to + 1);
  if (!SLOT.test(src) || !CURVE.test(agx)) {
    console.warn('[studio] the colour grade does not fit this three.js: using plain AgX');
    return THREE.AgXToneMapping;
  }
  const graded = agx.replace('AgXToneMapping', 'CustomToneMapping').replace(CURVE, (m) => `${m}\n${LOOK}`);
  C.tonemapping_pars_fragment = src.replace(SLOT, () => '') + `\n${graded}\n`;
  return THREE.CustomToneMapping;
}
