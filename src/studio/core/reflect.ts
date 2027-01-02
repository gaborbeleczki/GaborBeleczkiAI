import * as THREE from 'three';

// What a shiny surface in the room sees. Blender renders the room once from a probe near its
// middle (blender/envmap.py), three.js filters that picture for every roughness (PMREM, a cube
// map), and the shader bends each reflected ray to the wall it would really meet: the room is a
// box, so the window's reflection sits where it belongs on the floor, the desk and the glass.
//
// One set of uniforms is shared by every material that reflects; loading swaps the maps in.

export interface ReflectUniforms {
  envA: { value: THREE.Texture | null };
  envB: { value: THREE.Texture | null };
  /** last mip of the filtered maps */
  envLod: { value: number };
  /** 0 until the first map is in */
  envOn: { value: number };
  roomMin: { value: THREE.Vector3 };
  roomMax: { value: THREE.Vector3 };
  probe: { value: THREE.Vector3 };
}

/** A black cube, so the samplers are always complete. */
function blackCube(): THREE.CubeTexture {
  const face = () => {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  };
  const c = new THREE.CubeTexture([face(), face(), face(), face(), face(), face()]);
  c.needsUpdate = true;
  return c;
}

export function reflectUniforms(room: { min: THREE.Vector3; max: THREE.Vector3 }, probe: THREE.Vector3): ReflectUniforms {
  const none = blackCube();
  const lo = room.min.clone().min(room.max);
  const hi = room.max.clone().max(room.min);
  return {
    envA: { value: none },
    envB: { value: none },
    envLod: { value: 5 },
    envOn: { value: 0 },
    roomMin: { value: lo },
    roomMax: { value: hi },
    probe: { value: probe },
  };
}

/** Put a filtered map in its slot (until the other light's arrives, both slots show this one). */
export function setReflection(u: ReflectUniforms, state: 'evening' | 'day', env: THREE.Texture, both: boolean): void {
  if (state === 'evening' || both) u.envA.value = env;
  if (state === 'day' || both) u.envB.value = env;
  const mips = (env.mipmaps as unknown[] | undefined)?.length ?? 0;
  if (mips > 1) u.envLod.value = mips - 1;
  u.envOn.value = 1;
}

/** GLSL: `roomLight(position, direction, roughness, mix)` in the bake's own units. */
export const ROOM_REFLECTION = /* glsl */ `
  uniform samplerCube envA;
  uniform samplerCube envB;
  uniform float envLod;
  uniform float envOn;
  uniform vec3 roomMin;
  uniform vec3 roomMax;
  uniform vec3 probe;

  // from the probe's picture to this point: follow the ray to the wall, look there
  vec3 boxRay(vec3 p, vec3 r) {
    vec3 s = vec3(r.x < 0.0 ? -1.0 : 1.0, r.y < 0.0 ? -1.0 : 1.0, r.z < 0.0 ? -1.0 : 1.0);
    vec3 inv = s / max(abs(r), vec3(1e-4));
    vec3 far = max((roomMin - p) * inv, (roomMax - p) * inv);
    return p + r * max(min(min(far.x, far.y), far.z), 0.0) - probe;
  }

  vec3 roomLight(vec3 p, vec3 r, float rough, float t) {
    vec3 q = boxRay(p, r);
    float lod = envLod * rough * (2.0 - rough);
    vec3 a = t < 0.999 ? textureLod(envA, q, lod).rgb : vec3(0.0);
    vec3 b = t > 0.001 ? textureLod(envB, q, lod).rgb : vec3(0.0);
    return mix(a, b, t) * envOn;
  }
`;
