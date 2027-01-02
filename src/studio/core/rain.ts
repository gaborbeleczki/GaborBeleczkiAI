import * as THREE from 'three';

// Falling rain over the balcony, only when a visitor asks for it. Every drop is a thin quad drawn
// along the path it covers in one exposure; the GPU moves them all, so thousands cost next to
// nothing. Drops are never thinner than a pixel (they fade instead), so they do not sparkle.

const DROPS = 2600;

const vert = /* glsl */ `
  attribute vec4 seed;      // x, z, phase, size (0..1)
  uniform float time;
  uniform float amount;
  uniform vec2 screen;      // pixels per metre at one metre
  varying vec2 vUv;
  varying float vA;
  void main() {
    float speed = 6.2 + 2.6 * seed.w;
    vec3 fall = normalize(vec3(0.085 + 0.03 * (seed.z - 0.5), -1.0, 0.03));
    float span = 7.2;
    float y = 4.4 - mod(seed.z * span * 7.0 + time * speed, span);
    // nearer the window there is less air to fall through: most drops hang further out
    float away = seed.y * seed.y;
    vec3 p = vec3(mix(-4.6, 5.4, seed.x), y, -2.62 - 7.0 * away);
    p.x += fall.x / -fall.y * (4.4 - y);
    vec3 eye = cameraPosition - p;
    float d = length(eye);
    vec3 side = normalize(cross(fall, eye));
    float px = d / screen.x;
    float w = 0.0011 + 0.0007 * seed.w;
    float wide = max(w, px * 1.7);
    p += side * position.x * wide + fall * position.y * speed * 0.021;
    vUv = position.xy;
    vA = (w / wide) * step(seed.w * 0.999 + 0.0005, amount * 1.6);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const frag = /* glsl */ `
  uniform vec3 color;
  varying vec2 vUv;
  varying float vA;
  void main() {
    float a = vA * (1.0 - vUv.x * vUv.x * 4.0) * smoothstep(0.5, 0.15, abs(vUv.y));
    gl_FragColor = vec4(color * a, 1.0);
  }
`;

export class Rain {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    // a fixed scatter (golden-ratio steps), the same on every visit
    const seed = new Float32Array(DROPS * 4);
    for (let i = 0; i < DROPS; i++) {
      seed[i * 4] = (i * 0.7548776662) % 1;
      seed[i * 4 + 1] = (i * 0.5698402909) % 1;
      seed[i * 4 + 2] = (i * 0.6180339887) % 1;
      seed[i * 4 + 3] = ((i * 0.3819660113 + 0.37) * 1.7) % 1;
    }
    geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    geo.instanceCount = DROPS;
    this.mat = new THREE.ShaderMaterial({
      name: 'rain',
      uniforms: { time: { value: 0 }, amount: { value: 0 }, screen: { value: new THREE.Vector2(900, 900) }, color: { value: new THREE.Color(0.36, 0.345, 0.36) } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1.5; // in front of the city, behind the pane
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
  }

  /** `amount` 0 dry .. 1 pouring; `height` of the picture in device pixels */
  update(time: number, amount: number, camera: THREE.PerspectiveCamera, height: number): void {
    this.mesh.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    const u = this.mat.uniforms;
    u.time.value = time % 3600;
    u.amount.value = amount;
    (u.screen.value as THREE.Vector2).setScalar(height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  }
}
