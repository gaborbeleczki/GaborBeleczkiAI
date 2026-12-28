import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The snow globe on the bench, between the seat pad and the Family Hub: a small model of the one
// that opens when it is picked (public/globe/). It is built here rather than in Blender, so the
// room needs no new bake. Like the rest of the room it holds still: the snow in it has settled.

/** On the bench's oak top (world space; the bench is built in blender/lib/cozy.py). */
export const SNOWGLOBE_AT = new THREE.Vector3(1.455, 0.4, -0.652);
/** The model is drawn with a glass of radius 1 and scaled to this many metres. */
const R = 0.059;
const FOOT = 1.1;

type Part = [THREE.BufferGeometry, number, number, number];

const merged = (parts: Part[]): THREE.BufferGeometry => {
  const g = mergeGeometries(
    parts.map(([p, x, y, z]) => {
      const q = p.index ? p.toNonIndexed() : p;
      q.deleteAttribute('uv');
      return q.translate(x, y, z);
    }),
  );
  parts.forEach(([p]) => p.dispose());
  return g;
};
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const cone = (r: number, h: number, n = 8) => new THREE.ConeGeometry(r, h, n).translate(0, h / 2, 0);
/** a hipped roof over w × d */
const roof = (w: number, h: number, d: number) => new THREE.CylinderGeometry(0.42, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w, h, d).translate(0, h / 2, 0);

export class SnowGlobe {
  readonly node = new THREE.Group();
  /** what the pointer hits (never drawn) */
  readonly target: THREE.Mesh;
  /** lit in the evening, with the lamps (userData.glowStrength, like every emitter) */
  readonly emitters: THREE.MeshStandardMaterial[] = [];

  constructor() {
    const { node } = this;
    node.name = 'snowglobe';
    node.position.copy(SNOWGLOBE_AT);
    // its front looks out into the room, away from the wall
    node.rotation.y = -Math.PI / 2 + 0.16;
    const model = new THREE.Group();
    model.scale.setScalar(R);
    model.position.y = FOOT * R;
    node.add(model);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = order;
      mesh.raycast = () => {};
      model.add(mesh);
      return mesh;
    };
    const std = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const lit = (color: string, glow: string, strength: number) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: glow, emissiveIntensity: 0 });
      m.userData.glowStrength = strength;
      this.emitters.push(m);
      return m;
    };

    // the stand: red lacquer between two brass rings, with a brass plate
    const curve = Array.from({ length: 13 }, (_, i) => new THREE.Vector2(0.945 + 0.19 * (1 - i / 12) ** 1.7, -1.03 + (0.525 * i) / 12));
    add(new THREE.LatheGeometry(curve, 48), std('#6d0f1c', 0.26));
    const brass = std('#c9964a', 0.3, 0.9);
    const ring = (r: number, t: number, y: number): Part => [new THREE.TorusGeometry(r, t, 10, 48).rotateX(Math.PI / 2), 0, y, 0];
    add(merged([ring(0.93, 0.045, -0.478), ring(1.12, 0.045, -1.056), [new THREE.BoxGeometry(0.72, 0.2, 0.03).rotateX(-0.28), 0, -0.76, 1.012]]), brass);

    // the city, a little larger than life because the water magnifies it
    const y = -0.4;
    const tall = (g: THREE.BufferGeometry) => g.translate(0, -y, 0).scale(1, 1.3, 1).translate(0, y, 0);
    add(new THREE.CylinderGeometry(0.9, 0.86, 0.12, 48).translate(0, y - 0.06, 0), std('#eef1f7', 0.95));
    const stone: Part[] = [
      [box(1.3, 0.24, 0.24), 0, y, -0.22],
      [box(0.26, 0.34, 0.32), 0, y, -0.2],
      [new THREE.CylinderGeometry(0.12, 0.12, 0.2, 16), 0, y + 0.42, -0.2],
    ];
    const roofs: Part[] = [
      [new THREE.SphereGeometry(0.125, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.5, 1), 0, y + 0.52, -0.2],
      [cone(0.035, 0.3), 0, y + 0.68, -0.2],
    ];
    const snow: Part[] = [[roof(1.32, 0.09, 0.26), 0, y + 0.24, -0.22]];
    for (const s of [-1, 1]) {
      stone.push([box(0.24, 0.3, 0.34), s * 0.4, y, -0.2]);
      snow.push([roof(0.26, 0.13, 0.36), s * 0.4, y + 0.3, -0.2]);
      for (const [x, z, h] of [[0.16, -0.02, 0.46], [0.29, -0.03, 0.34], [0.51, -0.03, 0.34], [0.64, -0.1, 0.3]]) {
        stone.push([box(0.05, h, 0.05), s * x, y, z]);
        roofs.push([cone(0.036, 0.17, 6), s * x, y + h, z]);
      }
    }
    add(tall(merged(stone)), lit('#d8c39b', '#ff9a3c', 0.62));
    add(tall(merged(roofs)), std('#5a2219', 0.7));
    add(tall(merged(snow)), std('#e9edf5', 0.95));

    // the river in front, the Chain Bridge over it, and the tree on the square
    add(new THREE.CircleGeometry(0.34, 32).rotateX(-Math.PI / 2).scale(1, 1, 1.15).translate(-0.02, y + 0.003, 0.44), std('#1d3f4b', 0.12));
    const gates: Part[] = [[box(0.78, 0.022, 0.06), -0.02, y + 0.075, 0.44]];
    const bulbs: Part[] = [];
    for (const s of [-1, 1]) gates.push([box(0.06, 0.25, 0.09), -0.02 + s * 0.2, y, 0.44]);
    for (let i = -8; i <= 8; i++) {
      const x = i * 0.045;
      const d = Math.abs(x) < 0.2 ? Math.abs(x) / 0.2 : 1 - (Math.abs(x) - 0.2) / 0.18;
      bulbs.push([new THREE.IcosahedronGeometry(0.011, 0), x - 0.02, y + 0.11 + 0.12 * d * d, 0.485]);
    }
    for (let i = 0; i < 16; i++) bulbs.push([new THREE.IcosahedronGeometry(0.013, 0), 0.56 + Math.sin(i * 2.4) * 0.09 * (1 - i / 18), y + 0.05 + i * 0.014, 0.38 + Math.cos(i * 2.4) * 0.09 * (1 - i / 18)]);
    add(merged(gates), lit('#cbbb9d', '#ff9a3c', 0.5));
    add(merged(bulbs), lit('#e8d2a4', '#ffc27a', 2.4));
    add(cone(0.1, 0.3, 12).translate(0.56, y, 0.38), std('#17402b', 0.9));
    const houses: Part[] = [];
    const caps: Part[] = [];
    for (const [x, z, h] of [[-0.62, 0.2, 0.12], [-0.5, 0.42, 0.1], [-0.66, 0.36, 0.13], [0.46, 0.14, 0.1], [0.72, 0.16, 0.11], [0.42, 0.62, 0.09], [-0.44, 0.62, 0.09]]) {
      houses.push([box(0.11, h, 0.09), x, y, z]);
      caps.push([roof(0.125, 0.06, 0.105), x, y + h, z]);
    }
    add(merged(houses), lit('#b98a5e', '#ff8a3a', 0.35));
    add(merged(caps), std('#e9edf5', 0.95));

    // the glass: clear in the middle, bright at the rim, with the room's window caught in it
    const glass = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 vN; varying vec3 vV;
        void main(){
          vec3 n = normalize(vN); float c = max(dot(n, normalize(vV)), 0.);
          float rim = pow(1. - c, 2.6);
          vec2 q = (n.xy - vec2(-.42, .46)) * mat2(.92, .39, -.39, .92); vec2 a = abs(q);
          float pane = smoothstep(.13, .11, a.x) * smoothstep(.17, .15, a.y) * smoothstep(.006, .02, a.x) * smoothstep(.006, .02, a.y);
          gl_FragColor = vec4(vec3(.86, .92, .96), rim * .7 + .05 + pane * .34);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    add(new THREE.SphereGeometry(1, 48, 32), glass, 2);

    // a soft shadow where it stands
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const fade = g.createRadialGradient(32, 32, 16, 32, 32, 32);
    fade.addColorStop(0, 'rgba(0,0,0,.62)');
    fade.addColorStop(0.45, 'rgba(0,0,0,.26)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(R * 3.8, R * 3.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.0008;
    shade.raycast = () => {};
    node.add(shade);

    this.target = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.15, R * 1.25, R * 2.15, 12), new THREE.MeshBasicMaterial());
    this.target.position.y = R * 1.075;
    this.target.visible = false;
    this.target.userData = { hit: 'snowglobe', label: 'Snow globe · give it a shake' };
    node.add(this.target);
  }
}
