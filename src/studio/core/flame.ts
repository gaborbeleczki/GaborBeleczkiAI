import * as THREE from 'three';
import { GLOW_LAYER } from './post.ts';

// A candle's flame: clear round the wick, blue where it starts, nearly white in its body, amber at
// the tip and along the edge. It stands still (a flicker, bloomed, pulsed the whole corner) and it
// stands upright: turned to the visitor about its own axis only, so from above it looks shorter.

const VERT = /* glsl */ `
  attribute vec2 corner;
  varying vec2 mm;
  void main() {
    mm = corner * 1000.0;
    vec3 foot = modelMatrix[3].xyz;
    vec3 eye = cameraPosition - foot;
    vec3 side = normalize(vec3(eye.z, 0.0, -eye.x));
    gl_Position = projectionMatrix * viewMatrix * vec4(foot + side * corner.x + vec3(0.0, corner.y, 0.0), 1.0);
  }`;

const FRAG = /* glsl */ `
  uniform float on;
  varying vec2 mm;
  const float TALL = 27.0, HALF = 4.4;   // millimetres
  void main() {
    float t = clamp(mm.y / TALL, 0.0, 1.0);
    // a drop: round below, drawn out to a point above
    float w = HALF * 2.74 * sqrt(t) * pow(1.0 - t, 1.15);
    float s = abs(mm.x) / max(w, 0.02);
    float body = (1.0 - smoothstep(0.66, 1.0, s)) * step(0.0, mm.y) * step(mm.y, TALL);
    float rise = smoothstep(0.10, 0.46, t);
    float heart = 1.0 - smoothstep(0.0, 0.9, s);
    float pale = rise * (0.25 + 0.75 * heart) * (1.0 - 0.6 * smoothstep(0.66, 1.0, t));
    float cover = body * mix(0.16, 0.97, rise);
    vec3 col = mix(vec3(1.0, 0.60, 0.20), vec3(1.0, 0.95, 0.79), pale) * cover;
    col += vec3(0.16, 0.30, 0.92) * (0.42 * body * (1.0 - smoothstep(0.04, 0.34, t)) * smoothstep(0.25, 0.9, s));
    // the warm air round it
    vec2 q = (mm - vec2(0.0, 13.0)) / vec2(1.0, 1.25);
    float halo = 0.20 * exp(-dot(q, q) / 128.0);
    halo *= (1.0 - smoothstep(0.55, 1.0, abs(mm.x) / 26.0)) * (1.0 - smoothstep(0.55, 1.0, abs(mm.y - 15.0) / 32.0));
    col += vec3(1.0, 0.62, 0.28) * (halo * (1.0 - cover));
    #ifndef TONE_MAPPING
      // the glow is gathered in linear light
      col = pow(col, vec3(2.2)) * 1.5;
    #endif
    gl_FragColor = vec4(col, cover) * on;
  }`;

export class Flame extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  /** `foot`: where the flame leaves the wick. */
  constructor(foot: THREE.Vector3) {
    const geo = new THREE.BufferGeometry();
    // (all corners in one point for any other material: the glow pass draws the room in black first)
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    geo.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-0.026, -0.017, 0.026, -0.017, 0.026, 0.047, -0.026, 0.047]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.015, 0), 0.05);
    super(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { on: { value: 1 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        // it covers what is behind its body and lends light to what is round it
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.position.copy(foot);
    this.layers.enable(GLOW_LAYER);
    this.raycast = () => {};
  }

  /** 0 blown out … 1 burning */
  set(on: number): void {
    this.visible = on > 0.01;
    this.material.uniforms.on.value = on;
  }
}
