import * as THREE from 'three';
import { smooth } from '../core/math.ts';
import type { Animator } from '../anim/animator.ts';

/** What the officials carry: the assistants' quartered flags and the referee's cards. */
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), q3 = new Float32Array(3), R = { hand: 0, fore: 0 };
function cloth() {
  const pos: number[] = [], col: number[] = [], a = new THREE.Color('#ff5a1f'), b = new THREE.Color('#f7e51d'), nx = 8, ny = 6, at = (i: number, j: number) => { const u = i / nx, v = j / ny; return [0.008 + u * 0.35, 0.2 + v * 0.29 - u * u * 0.035, Math.sin(u * 8 + v * 1.3) * 0.022 * u + Math.sin(u * 3 + 2) * 0.03 * u]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const c = i < nx / 2 === j < ny / 2 ? a : b; for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { pos.push(...at(i + s, j + t)); col.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
export class Tools {
  readonly flags: THREE.Group[] = []; readonly card: THREE.Mesh; private cardMat = new THREE.MeshStandardMaterial({ color: '#ffd400', roughness: 0.55 }); private junk: { dispose(): void }[] = [];
  constructor(root: THREE.Object3D) {
    const pole = new THREE.CylinderGeometry(0.006, 0.006, 0.44, 6).translate(0, 0.28, 0), grip = new THREE.CylinderGeometry(0.013, 0.012, 0.15, 8).translate(0, 0, 0), cl = cloth(), pm = new THREE.MeshStandardMaterial({ color: '#d9dde0', roughness: 0.4 }), gm = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.8 }), cm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 });
    for (let i = 0; i < 2; i++) { const f = new THREE.Group(); for (const [g, m] of [[pole, pm], [grip, gm], [cl, cm]] as [THREE.BufferGeometry, THREE.Material][]) { const s = new THREE.Mesh(g, m); s.castShadow = s.receiveShadow = true; f.add(s); } this.flags.push(f); root.add(f); }
    const cg = new THREE.BoxGeometry(0.078, 0.11, 0.002); this.card = new THREE.Mesh(cg, this.cardMat); this.card.castShadow = true; this.card.visible = false; root.add(this.card); this.junk.push(pole, grip, cl, pm, gm, cm, cg, this.cardMat);
  }
  /** puts one thing into the right hand of a person standing at (x, y, z) with heading h */
  private hold(o: THREE.Object3D, an: Animator, x: number, y: number, z: number, h: number, t: number, flag: boolean) {
    const S = an.scale, cs = Math.cos(h), sn = Math.sin(h), P = an.P, w = (a: number, b: number, c: number, v: THREE.Vector3) => v.set(a * cs + c * sn, b, -a * sn + c * cs); an.rightArm(R); an.palms(2, q3); const a = R.fore * 3, b = R.hand * 3;
    w(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2], Y).normalize(); if (flag) { const up = smooth(-0.1, 0.5, Y.y); Y.multiplyScalar(0.5 + 0.5 * up); Y.y -= 0.85 * (1 - up); Y.normalize(); }
    if (flag) { X.set(-sn * 0.35 + Math.sin(t * 2.3) * 0.16, -1, -cs * 0.35 + Math.cos(t * 1.7) * 0.16); X.addScaledVector(Y, -X.dot(Y)); if (X.lengthSq() < 0.03) X.set(cs, 0, -sn).addScaledVector(Y, -(cs * Y.x - sn * Y.z)); X.normalize(); Z.crossVectors(X, Y); } else { Z.set(sn, 0, cs).addScaledVector(Y, -(sn * Y.x + cs * Y.z)).normalize(); X.crossVectors(Y, Z); }
    o.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); o.position.set(x + (q3[0] * cs + q3[2] * sn) * S, y + q3[1] * S, z + (-q3[0] * sn + q3[2] * cs) * S); if (!flag) o.position.addScaledVector(Y, 0.055);
  }
  /** who: 0 referee, 1 and 2 assistants; card: 0 none, 1 yellow, 2 red */
  set(who: number, an: Animator, x: number, y: number, z: number, h: number, t: number, card: number) { if (who === 0) { this.card.visible = card > 0; if (!card) return; this.cardMat.color.set(card > 1 ? '#d3121b' : '#ffd400'); this.hold(this.card, an, x, y, z, h, t, false); } else if (who < 3) this.hold(this.flags[who - 1], an, x, y, z, h, t + who * 3, true); }
  dispose() { for (const j of this.junk) j.dispose(); }
}
