import { clamp, dist2, hyp, lerp, smooth } from '../core/math.ts';
import { options, tune, value } from './ai.ts';
import { NP, PDT, type Match } from './match.ts';
import type { P } from './types.ts';

/** goalkeeper: positioning, coming off the line, diving, holding and starting attacks */
export function keeperAct(m: Match, p: P, dt: number) {
  const g = m.cfg.pitch, t = p.team, d = m.dir[t], gx = -d * m.L2, b = m.ball, k = g.box, st = p; const face = Math.atan2(b.p.x - p.x, b.p.z - p.z); const go = (x: number, z: number, v: number) => { p.tx = x; p.tz = z; p.tv = v; p.face = face; };
  if (m.held === p && m.phase === 'play') {
    m.heldT += dt; if (m.ctrl === p && m.heldT < 6) return; const f = Math.min(m.L2 - 13 * k, -m.adv(t, p.x)); go(-d * f, p.z * 0.8, 0.35); p.face = Math.atan2(d, 0); if (m.heldT > 1.3 + (p.i % 5) * 0.25 && !p.act) { const o = options(m, p); if (o.spec && o.spec.kind !== 'shot' && o.u > 0.012) { o.spec.first = false; if (o.spec.kind === 'through') o.spec.kind = 'pass'; m.kick(p, o.spec); } else { const f = m.teams[t].filter((q) => !q.off && !q.gk).sort((a, c) => m.adv(t, c.x) - m.adv(t, a.x))[m.rng.int(3)]; if (f) m.kick(p, { kind: 'lob', to: f, x: f.x, z: f.z, y: 1.6, power: 0.8, side: 0 }); } } return;
  }
  if (m.owner === p && m.phase === 'play') { if (p.act || m.ctrl === p) return; p.think -= dt; if (p.hold > 0.35 || p.press < 3) { const o = options(m, p); if (o.spec) m.kick(p, o.spec); else m.kick(p, { kind: 'clear', x: p.x + d * 45, z: p.z + m.rng.gauss() * 10, y: 1, power: 0.8, side: 0 }); } return; }
  if (m.phase === 'restart' || m.phase === 'shootout') { const r = m.restart; if (r?.taker === p) return; if (r?.type === 'penalty' && r.team !== t) { const sway = Math.sin(m.time * 3.1) * 0.35; go(gx + d * 0.15, sway, 0.4); if (m.ctrl === p) st.guess = Math.abs(m.input.mz) > 0.3 ? Math.sign(m.input.mz) : 0; else if (st.guessT !== r) { st.guessT = r; st.guess = m.rng.chance(0.16) ? 0 : m.rng.chance(0.5) ? 1 : -1; } return; } const [x, z] = m.anchor(p, r?.team === t); go(lerp(gx, x, 0.3), z, 0.4); return; }
  if (m.phase !== 'play' && m.phase !== 'dead' && !(m.shoot && m.shoot.state === 'fly')) { return; } if (p.act) { if (p.act.k === 'dive') diveHands(m, p); return; }
  if (m.last && m.last.team === t && !m.last.counted && m.last.kind !== 'touch' && !m.owner && m.lastTouch?.team === t && (m.recv === p || m.best[t] === p)) { go(p.ix, p.iz, 1); return; } // back pass
  // ---- an incoming shot
  const a = m.pred, toward = b.v.x * d < -4; if (toward && !m.owner) {
    const px = p.x; for (let i = 0; i < NP - 1; i++) {
      const x0 = a[i * 3], x1 = a[i * 3 + 3]; if ((x0 - px) * d >= 0 && (x1 - px) * d < 0) {
        const f = clamp((x0 - px) / (x0 - x1), 0, 1), T = (i + f) * PDT, y = lerp(a[i * 3 + 1], a[i * 3 + 4], f), z = lerp(a[i * 3 + 2], a[i * 3 + 5], f); let gy = y, gz = z; for (let j = i; j < NP - 1; j++) if ((a[j * 3 + 3] - gx) * d < 0) { gz = a[j * 3 + 5]; gy = a[j * 3 + 4]; break; }
        if (Math.abs(gz) > g.goalHalfW + 0.9 || gy > g.goalH + 0.7) break; const since = m.time - (m.last?.t ?? 0), react = (0.3 - 0.15 * p.a('ref')) / m.skill[t] + (p.press < 1.2 ? 0.05 : 0) + (g.walls ? tune.cage : 0); if (since < react) { go(p.x, p.z + clamp(z - p.z, -0.3, 0.3), 0.5); return; }
        const pen = m.last && m.last.xg === 0.77; let dz = z - p.z; if (pen && st.guess !== undefined && since < 0.6) { const right = st.guess !== 0 && Math.sign(dz) === st.guess && Math.abs(dz) > 0.6; if (!right && Math.abs(dz) > 0.6) { if (st.guess !== 0) { dive(m, p, 0, st.guess, 0.8, 2.4, 0.5); } return; } }
        if (Math.abs(dz) < 0.55 && y < 2.35) { go(p.x, z, 0.8); if (T < 0.32) p.act = m.mk(p, 'gkcatch', Math.max(0.1, T), Math.max(0.1, T) + 0.56, 0, 0, { y }); return; }
        const reach = Math.abs(dz); if (T < 0.62 || reach > 1.1 + (T - 0.35) * 4.2) dive(m, p, 0, Math.sign(dz), y, reach, T); else go(p.x, z, 1); return;
      }
    }
  }
  // ---- claim crosses, sweep up behind the defence
  const foe = m.best[1 - t]; const inBox = m.inBox(p.ix, p.iz, t); if (!m.owner && inBox && p.it < 3 && (p.iy < 0.8 || (hyp(p.ix - gx, p.iz) < 9 * k && p.iy > 1))) { const lead = (foe ? foe.it : 9) - p.it; if (lead > (p.iy > 1.2 ? 0.05 : 0.2)) { go(p.ix, p.iz, 1); const high = p.iy > 1.75; if (p.iy > 1.6 && p.it < (high ? 0.42 : 0.3)) p.act = m.mk(p, 'gkcatch', Math.max(0.12, p.it), Math.max(0.12, p.it) + (high ? 0.7 : 0.6), 0, 0, { y: p.iy }); return; } }
  const o = m.owner && m.owner.team !== t ? m.owner : null, bx = b.p.x, bz = b.p.z, D = hyp(bx - gx, bz); let out = clamp(0.8 + (D - 8) * 0.085, 0.6, 5.5) * Math.min(1, k + 0.2);
  if (o && D < 24 * k) { const cover = m.teams[t].some((q) => !q.off && !q.gk && (q.x - bx) * d < -0.6 && Math.abs(q.z - bz * clamp(hyp(q.x - gx, 0) / D, 0, 1)) < 2.4); if (!cover) { out = clamp(D - 4.6, 1.2, 10 * k); if (dist2(p.x, p.z, bx, bz) < 2 && dist2(o.x, o.z, bx, bz) > 0.75 && m.rng.chance(0.1)) { dive(m, p, 0, Math.sign(bz - p.z) || 1, 0.2, Math.abs(bz - p.z), 0.3); return; } } }
  const l = D || 1, sh = clamp(bz, -m.W2, m.W2); let x = gx + ((bx - gx) / l) * out, z = (sh / l) * out; if (D < 14 * k && Math.abs(bz) > g.goalHalfW) z = clamp(z * 1.25, -g.goalHalfW + 0.3, g.goalHalfW - 0.3); if (D > 60) x = gx + d * Math.min(14, 5 + (D - 60) * 0.3); const far = dist2(p.x, p.z, x, z); go(x, z, far > 4 ? 1 : far > 1 ? 0.62 : 0.4); void value;
}
function dive(m: Match, p: P, dx: number, dz: number, y: number, reach: number, T: number) { const v = clamp((reach - 0.95) / Math.max(0.14, T - 0.05), 0.6, (3.4 + 1.9 * p.a('ref')) * tune.dive); p.face = Math.atan2(m.dir[p.team], 0); p.act = m.mk(p, 'dive', 0.02, y > 0.9 ? 1.25 : 1.1, dx, dz, { v, y: clamp(y, 0.12, 2.5) }); m.ev('kick', p.team, { v: 2 }); }
/** hands sweep out during the dive; anything they meet is a save */
function hands(p: P) { const a = p.act!, e = smooth(0, 0.34, a.t); return { x: p.x + a.dx * (0.2 + 0.98 * e), z: p.z + a.dz * (0.2 + 0.98 * e), y: lerp(1.05, a.y, smooth(0, 0.3, a.t)) }; }
function diveHands(m: Match, p: P) { const b = m.ball, a = p.act!; if (m.held || p.cool > 0 || a.t > 0.95) return; const h = hands(p); let bd = 9, bf = 0; for (let i = 0; i <= 5; i++) { const f = i / 5, x = lerp(p.x, h.x, f), y = lerp(0.85, h.y, f), z = lerp(p.z, h.z, f), e = Math.hypot(b.p.x - x, b.p.y - y, b.p.z - z); if (e < bd) { bd = e; bf = f; } } if (bd < 0.36 + b.speed * 0.003) save(m, p, bf); }
function save(m: Match, p: P, stretch: number) {
  const b = m.ball, v = b.speed, d = m.dir[p.team], hot = v > 9 && m.last?.team !== p.team, shot = m.last?.kind === 'shot' && m.last.team !== p.team; const c = clamp(tune.gk + p.a('han') * 1.25 - (v - 12) * 0.036 - stretch * 0.38, 0.03, 0.97); if (hot || shot) { p.s.saves++; m.stat[p.team].saves++; if (m.last && !m.last.shotOn && shot) { m.last.shotOn = true; m.last.p.s.onT++; m.stat[m.last.team].onT++; } m.ev('save', p.team, { p, p2: m.last?.p, v }); } if (m.last) { m.last.counted = true; m.last.off.clear(); }
  m.lastTouch = p; if (m.rng.chance(c)) { hold(m, p); return; } const side = Math.sign(b.p.z - p.z || m.rng.next() - 0.5), k = 0.22 + m.rng.next() * 0.2; /* at full stretch the hand turns it round the post */ b.v.x = d * Math.abs(b.v.x) * k * (stretch > tune.wide ? -0.45 : 0.7); b.v.z = side * (2.5 + v * 0.22 + m.rng.next() * 3); b.v.y = Math.abs(b.v.y) * 0.3 + m.rng.next() * 3.2 + (b.p.y > 1.6 ? 3 : 0); b.w.x = b.w.y = b.w.z = 0; p.cool = 0.5; m.owner = null; m.predict(); m.assess();
}
function hold(m: Match, p: P) { if (m.shoot) { m.held = p; return; } m.owner = null; m.held = p; m.heldT = 0; m.lastTouch = p; m.recv = null; m.ev('catch', p.team, { p }); if (m.cfg.human === p.team && m.cfg.lockId === undefined) m.ctrl = p; for (const q of m.ps) q.run = null; }
/** body and hands when standing; returns true if handled */
export function keeperContact(m: Match, p: P, d: number): boolean {
  const b = m.ball; if (!m.inBox(b.p.x, b.p.z, p.team)) return false; if (p.act?.k === 'dive') return false; const back = m.last && m.last.team === p.team && m.last.kind === 'pass' && m.last.p !== p; if (m.owner && m.owner !== p && m.owner.team !== p.team && dist2(m.owner.x, m.owner.z, b.p.x, b.p.z) < 0.7) return false; if (m.owner && m.owner.team === p.team) return false;
  const r = (p.act?.k === 'gkcatch' ? 0.85 : 0.6) * (m.cfg.pitch.walls ? 0.82 : 1); if (d > r || b.p.y > (p.act?.k === 'gkcatch' ? 2.75 : 2.1)) return false; if (back && b.p.y < 0.6) { m.take(p); return true; } if (b.speed > 8 && m.last?.team !== p.team) { save(m, p, clamp(d / r - 0.35, 0, 1) * 0.7); return true; } p.act ??= m.mk(p, 'gkcatch', 0.02, 0.5, 0, 0, { y: b.p.y }); if (m.last && !m.last.counted) m.last.counted = true; hold(m, p); return true;
}
