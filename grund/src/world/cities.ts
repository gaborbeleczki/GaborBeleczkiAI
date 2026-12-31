import * as THREE from 'three';
import { box, cyl } from '../sim/solids.ts';
import type { City, CityDef } from './city.ts';
import type { FacadeStyle } from './facade.ts';
import { G, Geo, K } from './mesh.ts';
import { sceneryMaterial } from './surfaces.ts';
import { budaCastle, chainBridge, muralTexture, parliament } from './landmarks.ts';
import { barcelona, london, naples } from './cities1.ts';
import { buenos, marrakech, rio, tokyo } from './cities2.ts';
import { FLEET, straight } from './cars.ts';
import { crateGeo } from './things.ts';

const pest: FacadeStyle = { wall: 'plaster', win: { w: 1.12, h: 1.95, y: 0.72, panes: [2, 2], frame: '#efe9dc', lintel: 'tri', trim: '#ece4d2', closed: 0.06 }, ground: 'shops', doors: ['#3a2a1c', '#2f3b2c', '#40261c'], shopFrame: ['#23372f', '#4a1f1c', '#2a2f36', '#3b2d1f'], pilaster: true, attic: 'small', dirt: 0.9 };
const pest2: FacadeStyle = { wall: 'plaster', win: { w: 1.05, h: 1.85, y: 0.75, panes: [2, 2], frame: '#5b3f2a', lintel: 'flat', trim: '#e4dac6', closed: 0.1 }, ground: 'rustic', doors: ['#33261b', '#253229'], band: '#d9cfba', dirt: 1.2 };
const pest3: FacadeStyle = { wall: 'brick', base: '#b0553b', mortar: '#a89c8a', win: { w: 1.0, h: 1.8, y: 0.8, panes: [2, 2], frame: '#efe9dc', lintel: 'arch', trim: '#e6dcc6', closed: 0.08 }, ground: 'shops', doors: ['#3a2a1c'], shopFrame: ['#1f3a34', '#26303a'], dirt: 0.7 };

export const budapest: CityDef = {
  id: 'bud', name: ['Budapest', 'Budapest'], country: ['Magyarország', 'Hungary'], iso: 'hu', lat: 47.5, lon: 19.05, tod: 'golden', az: 0.62, seed: 1956,
  map: [
    'ww.=.4455.=.tbttbt.=.4455.',
    'ww.=.4455.=.cccccc.=.4455.',
    'ww.=.5544.=.cccccc.=.5544.',
    'ww.=.5544.=.tcttct.=.5544.',
    'ww.=......=........=......',
    'ww.=======================',
    'ww.=......=........=......',
    'ww.=.5544.=.333444.=.4455.',
    'ww.=.5544.=.333444.=.4455.',
    'ww.=.4455.=.dddddd.=.5544.',
    'ww.=.4455.=dpppppd.=.5544.',
    'ww.=.t..t.=dpp+ppd.=.t..t.',
    'ww.=.TggT.=dpppppd.=.cccc.',
    'ww.=.gbgg.=dddddddd=.cbbc.',
    'ww.=.gTgg.=ddddddd.=.c..c.',
    'ww.=.t..t.=.t.tt.t.=.t..t.',
    'ww.=......=........=......',
    'ww.=======================',
    'ww.=......=........=......',
    'ww.=.4455.=.554455.=.4455.',
    'ww.=.4455.=.554455.=.4455.',
    'ww.=.5544.=.445544.=.5544.',
    'ww.=.5544.=.445544.=.5544.',
  ],
  styles: [pest, pest2, pest3], tints: ['#e2c48a', '#d9b27c', '#c9b79a', '#b9c0a0', '#d8a58a', '#cbbfae', '#e6d6b0', '#a9b3ae'], side: 'plaster', sideCol: '#b4a48c', roof: 'mixed', roofCol: ['#9a4a30', '#8a4129', '#7a4a38', '#5b5e60'], cornice: '#ddd3bf', balcony: 0.3, awning: 0.3,
  road: [G.asphalt, '#4a4a4b'], walk: [G.slabs, '#9b948a'], alt: [G.cobble, '#7f7568'], dirt: '#6f5b46', apron: [G.dirt, '#6f5b46'], blank: [{ x0: -12, x1: -4, z0: -21, z1: -19, side: 's' }], pitch: { L: 28, W: 16, ground: 'dirt', surface: 'dirt', fence: 'wood', lines: '#e9e4d6' },
  signs: ['LÁNGOS', 'ESZPRESSZÓ', 'KÖNYVESBOLT', 'PÉKSÉG', 'TRAFIK', 'KIFŐZDE', 'CUKRÁSZDA', 'ZÖLDSÉG · GYÜMÖLCS', 'CIPÉSZ', 'SÖRÖZŐ', 'VIRÁG', 'ANTIKVÁRIUM', 'FODRÁSZAT', 'SPORTBOLT', 'HENTES', 'ÓRÁS', 'PATIKA', 'RETRO BÜFÉ'],
  tree: 'linden', lamp: 'classic', fleet: [...FLEET, { k: 'sedan', w: 2, col: ['#f0b400'], sign: '#f6e27a' }], keep: { c: [3] }, outer: { n: 'city', s: 'city', e: 'city', w: 'water' }, outerH: [3, 5], fly: [[-215, 86, 100, -50, 20, -150], [-105, 56, 34, -10, 6, -70]], land: { bx: 7, bz: 7, fl: [4, 6], far: [3, 6], bank: -285, zones: [[-85, -118, 62, -92, 'g'], [-85, -196, 62, -118, 'c'], [-85, -232, 62, -196, 'T'], [-1200, -460, -285, 460, 'g']] }, water: '#2c4a48', waterY: -5, people: 26,
  sights: (c) => [{ name: ['Lánchíd', 'Chain Bridge'], p: [c.x0 - 71, 8, c.cz(17)], s: 26 }, { name: ['Országház', 'Parliament'], p: [-18, 34, c.z0 - 62], s: 80 }],
  extras(c) {
    const { r } = c, z = c.cz(17) + 0; c.g.at((c.x0 + 2 * 8) - 0.2, 0, z, 0, () => chainBridge(c.g, 175, 12, 6)); c.g.at(-18, 0, c.z0 - 62, 0, () => c.g.lit(() => parliament(c.g))); for (let i = 0; i < 26; i++) c.tree(-90 + i * 6.3, c.z0 - 8 - (i % 3) * 7, 1.1, false);
    const far = new Geo(); far.at(c.x0 - 235, 0, -20, 0, () => far.lit(() => budaCastle(far))); { let last = 0; for (let i = 0; i < 38; i++) { const Z = -340 + i * 18.4, fl = r.chance(0.08) ? 0 : 3 + r.int(2); if (fl) c.sprawl.house(c.x0 - 178, Z, 13.5, 18.4, fl, r.int(c.def.styles.length), [last, i === 37 ? 0 : fl - (r.chance(0.4) ? 1 : 0)], false); last = fl; } } far.box(c.x0 - 168, -5.4, 0, 6, 5.6, 700, '#a39b8b', K.stone); const fm = new THREE.Mesh(far.build(), sceneryMaterial()); c.root.add(fm);
    // tram number 2 up and down the quay
    const rail = [straight(c.cx(3), c.z0 - 58, c.cx(3), c.z1 + 58, 1.7), straight(c.cx(3), c.z1 + 58, c.cx(3), c.z0 - 58, 1.7)]; c.cars.drive({ k: 'tram', w: 1, col: ['#f2a900'], tone: ['#efe6cf', 1] }, rail, c.solids, 9); for (const x of [-1.7 - 0.72, -1.7 + 0.72, 1.7 - 0.72, 1.7 + 0.72]) c.g.box(c.cx(3) + x, 0.002, (c.z0 + c.z1) / 2, 0.07, 0.012, c.z1 - c.z0, '#7c8084', K.metal); for (const x of [-0.0]) for (let j = 1; j < 23; j += 3) { c.g.bar([c.cx(3) + 4.6 + x, 0, c.cz(j)], [c.cx(3) + 4.6, 6.4, c.cz(j)], 0.07, '#2c3230', K.paint); c.g.bar([c.cx(3) + 4.6, 6.0, c.cz(j)], [c.cx(3) - 2, 6.2, c.cz(j)], 0.03, '#2c3230', K.paint); } for (const x of [-1.7, 1.7]) c.g.bar([c.cx(3) + x, 5.2, c.z0], [c.cx(3) + x, 5.2, c.z1], 0.015, '#191c1d', K.paint, 4);
    // the painted firewall north of the pitch
    const zf = c.cz(8) + 4.02, W = 6 * 8; const wall = new THREE.Mesh(new THREE.PlaneGeometry(22, 9.6), new THREE.MeshStandardMaterial({ map: muralTexture('grund', 1408, 640), roughness: 0.95, color: '#a9a59c' })); wall.userData.mural = [22, 9.6]; wall.position.set(c.cx(13), 5.3, zf + 0.03); wall.receiveShadow = true; c.root.add(wall); void W;
    // timber stacks and the red and green flag from the boys of Pál Street
    const stack = (x: number, zz: number, a: number, n: number) => { c.g.at(x, 0, zz, a, () => { for (let y = 0; y < n; y++) for (let i = 0; i < 6; i++) { c.g.box((y % 2 ? 0 : -1.05 + i * 0.42), 0.1 + y * 0.17, (y % 2 ? -1.05 + i * 0.42 : 0), y % 2 ? 2.5 : 0.24, 0.15, y % 2 ? 0.24 : 2.5, ['#8a6f4c', '#987b55', '#7a6143'][(i + y) % 3], K.wood); } }); c.solids.add(box(x, zz, 2.5, 2.5, 0.1 + n * 0.17, { a, tag: 'timber', e: 0.4 })); };
    stack(c.cx(11) + 2, c.cz(9) + 1, 0.2, 9); stack(c.cx(11) - 1.2, c.cz(9) + 0.4, -0.1, 6); stack(c.cx(17) + 1, c.cz(9) + 0.5, 0.35, 11); stack(c.cx(17) + 1, c.cz(13), 0.1, 7); const fx = c.cx(17) + 1, fz = c.cz(9) + 0.5; c.g.bar([fx, 1.9, fz], [fx, 5.2, fz], 0.035, '#8a6a44', K.wood); const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9, 12, 4).translate(0.75, 0, 0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 })); const pa = flag.geometry.getAttribute('position') as THREE.BufferAttribute, fc = new Float32Array(pa.count * 3); for (let i = 0; i < pa.count; i++) { const cc = new THREE.Color(pa.getY(i) > -0.01 ? '#b3242a' : '#1f6b3a'); fc.set([cc.r, cc.g, cc.b], i * 3); } flag.geometry.setAttribute('color', new THREE.BufferAttribute(fc, 3)); flag.position.set(fx, 4.7, fz); flag.castShadow = true; c.root.add(flag); const base = pa.array.slice() as Float32Array; c.ticks.push((t) => { for (let i = 0; i < pa.count; i++) { const X = base[i * 3]; pa.setZ(i, Math.sin(X * 4 - t * 6) * 0.13 * X); pa.setY(i, base[i * 3 + 1] - X * 0.12 + Math.sin(X * 3 - t * 5) * 0.03); } pa.needsUpdate = true; flag.geometry.computeVertexNormals(); });
    // cafe tables on the squares, crates, benches along the pitch
    for (const [i, j] of [[21, 12], [24, 12], [21, 14], [24, 14]] as const) { c.cafe(c.cx(i), c.cz(j)); } for (const x of [-9, 0, 9]) c.bench(x, 11.2, Math.PI); for (const [x, zz] of [[17.5, 8], [18.2, 8.4], [17.8, 7.2]] as const) c.thing('crate', () => crateGeo(), x, zz, r.next(), 1, [0.6, 0.6, 0.55]); void cyl;
  },
};
export const CITIES: CityDef[] = [budapest, london, barcelona, naples, marrakech, rio, buenos, tokyo];
