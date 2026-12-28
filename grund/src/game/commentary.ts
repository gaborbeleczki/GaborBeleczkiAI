import type { Ev } from '../sim/types.ts';
import type { Match } from '../sim/match.ts';
import { getLang } from '../ui/i18n.ts';
type Pair = [string, string];
const C: Record<string, Pair[]> = {
  goal: [['Góóól! {p} a hálóba lövi, {s}!', 'Goal! {p} finds the net, it is {s}!'], ['Ott van! {p} nem hibáz, {s} az állás!', 'It’s in! {p} makes no mistake, {s}!'], ['{p}! Micsoda pillanat a(z) {t} szurkolóinak, {s}!', '{p}! What a moment for the {t} fans, {s}!'], ['Ezt már nem lehetett védeni! {p} gólja után {s}.', 'No keeper is stopping that! {p} makes it {s}.']],
  assist: [['A gólpasszt {q} adta.', 'Set up by {q}.'], ['Remek volt {q} átadása is.', 'Lovely ball from {q} too.']],
  own: [['Jaj, ez öngól! {p} pechére {s}.', 'Oh no, an own goal! Unlucky for {p}, {s}.']],
  hat: [['Mesterhármas! {p} hazaviheti a labdát!', 'Hat-trick! {p} can take the match ball home!']], late: [['Az utolsó percekben! Hihetetlen befejezés!', 'In the dying minutes! What a finish to this game!']],
  save: [['{p} véd! Óriási bravúr.', 'Saved by {p}! Brilliant stop.'], ['{p} a helyén van, hárít.', '{p} is equal to it.'], ['{q} lövését {p} hatástalanítja.', '{q} shoots, {p} keeps it out.']],
  near: [['Centikkel mellé! {p} a fejét fogja.', 'Inches wide! {p} can’t believe it.'], ['De közel volt! {p} majdnem betalált.', 'So close! {p} nearly had it.']], wide: [['{p} lövése elszáll a kaputól.', '{p} drags it well off target.'], ['Ez nem sikerült, {p} messze célzott.', 'Not his best, {p} misses by some way.']],
  post: [['Kapufa! Remeg a léc!', 'Off the woodwork!'], ['Kapufa! {p} balszerencsés.', 'It hits the post! {p} is desperately unlucky.']], block: [['Blokkolják a lövést!', 'Blocked!']],
  yellow: [['Sárga lap {p} számára.', 'Yellow card for {p}.'], ['{p} neve bekerül a játékvezető füzetébe.', '{p} goes into the book.']], red: [['Piros lap! {p} kiállítva, a(z) {t} emberhátrányban!', 'Red card! {p} is off and {t} are a man down!']],
  penalty: [['Tizenegyes! A játékvezető a pontra mutat!', 'Penalty! The referee points to the spot!']], offside: [['Les. {p} túl korán indult.', 'Offside. {p} went too early.']], corner: [['Szöglet a(z) {t} javára.', 'Corner to {t}.']],
  freekick: [['Veszélyes helyről jöhet szabadrúgás.', 'Free kick in a dangerous spot.']], kickoff: [['Elkezdődött! {t} – {u}.', 'We are under way! {t} against {u}.']], half: [['Vége az első félidőnek, {s}.', 'Half-time, {s}.']], full: [['Vége! A végeredmény {s}.', 'Full time! It finishes {s}.']], extra: [['Jöhet a hosszabbítás!', 'Extra time it is!']], shootout: [['Tizenegyesrúgások döntenek!', 'It will be settled from the spot!']],
  sub: [['Csere a(z) {t} csapatánál: {p} jön, {q} megy.', 'Change for {t}: {p} on, {q} off.']], tackle: [['{p} tisztán szerel!', 'Clean tackle from {p}!'], ['Szép közbelépés, {p} megszerzi.', 'Well timed, {p} wins it back.']], through: [['{p} kiugratja a társát!', '{p} slides it through!']], press: [['Nagy a nyomás a(z) {t} kapuja előtt.', 'The pressure is building on {t}.']],
};
let last = ''; const say = (k: string, v: Record<string, string>) => { const a = C[k]; let i = Math.floor(Math.random() * a.length); if (a.length > 1 && a[i][0] === last) i = (i + 1) % a.length; last = a[i][0]; let s = a[i][getLang() === 'hu' ? 0 : 1]; for (const q in v) s = s.replaceAll('{' + q + '}', v[q]); if (getLang() === 'hu') s = s.replace(/a\(z\) (.)/g, (_, c) => (/[aáeéiíoóöőuúüű]/i.test(c) ? 'az ' : 'a ') + c).replace(/A\(z\) (.)/g, (_, c) => (/[aáeéiíoóöőuúüű]/i.test(c) ? 'Az ' : 'A ') + c); return s; };
/** one line of commentary with its importance (0 filler .. 3 must hear) */
export function comment(e: Ev, m: Match): [string, number] | null {
  const T = m.cfg.teams, s = `${m.score[0]}–${m.score[1]}`, v = { p: e.p?.def.short ?? '', q: e.p2?.def.short ?? '', t: T[e.team].name, u: T[1 - e.team].name, s };
  switch (e.t) {
    case 'goal': { if (e.v === 99) return null; if (e.own) return [say('own', v), 3]; const n = m.scorers.filter((x) => x.p === e.p && !x.own).length; let r = say('goal', v); if (n === 3) r += ' ' + say('hat', v); else if (m.clock > 86 && Math.abs(m.score[0] - m.score[1]) <= 1) r += ' ' + say('late', v); else if (e.p2) r += ' ' + say('assist', v); return [r, 3]; }
    case 'save': return e.v === 99 ? null : [say('save', v), 2]; case 'miss': return (e.v ?? 9) < 1.4 ? [say('near', v), 2] : [say('wide', v), 1]; case 'post': return [say('post', v), 2]; case 'block': return [say('block', v), 1]; case 'yellow': return [say('yellow', v), 2]; case 'red': return [say('red', v), 3]; case 'penalty': return [say('penalty', v), 3]; case 'offside': return [say('offside', v), 1]; case 'corner': return [say('corner', v), 1];
    case 'freekick': return Math.abs(e.x ?? 0) > m.L2 - 32 && m.adv(e.team, e.x ?? 0) > 0 ? [say('freekick', v), 1] : null; case 'half': return [say('half', v), 2]; case 'full': return [say('full', v), 3]; case 'extra': return [say('extra', v), 3]; case 'shootout': return [say('shootout', v), 3]; case 'sub': return [say('sub', { ...v, q: (e as any).outName ?? '' }), 1]; case 'tackle': return Math.random() < 0.3 ? [say('tackle', v), 0] : null;
  } return null;
}
export const kickoffLine = (m: Match) => say('kickoff', { t: m.cfg.teams[0].name, u: m.cfg.teams[1].name });
let voiceBusy = 0;
export function speak(text: string, pri: number, vol: number) { try { const s = window.speechSynthesis; if (!s) return; const now = performance.now(); if (pri < 2 && now < voiceBusy) return; if (pri >= 3) s.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = getLang() === 'hu' ? 'hu-HU' : 'en-GB'; const vs = s.getVoices().filter((v) => v.lang.startsWith(u.lang.slice(0, 2))); if (vs.length) u.voice = vs.find((v) => /natural|online|google/i.test(v.name)) ?? vs[0]; else return; u.rate = 1.12; u.pitch = pri >= 3 ? 1.25 : 1.02; u.volume = vol; voiceBusy = now + 900 + text.length * 62; s.speak(u); } catch { /* no voices here */ } }
