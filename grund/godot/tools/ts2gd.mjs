// Turns the match engine (src/sim/*.ts) into GDScript, so that the browser game and the Godot game share one football brain.
//   node godot/tools/ts2gd.mjs        writes godot/sim/*.gd
// It covers the part of TypeScript this code uses and stops with file:line on anything else.
import ts from 'typescript'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(ROOT, 'godot/sim');
/** module -> script class; `null` = written by hand on the Godot side */
const MODS = { 'src/sim/types.ts': 'SimP', 'src/sim/formation.ts': 'SimFormation', 'src/sim/setup.ts': 'SimSetup', 'src/sim/ai.ts': 'SimAi', 'src/sim/keeper.ts': 'SimKeeper', 'src/sim/human.ts': 'SimHuman', 'src/sim/match.ts': 'SimMatch' };
const HAND = { 'src/sim/ball.ts': 'SimBall', 'src/core/math.ts': 'JS', 'src/core/db.ts': 'GameDb' };
const files = Object.keys(MODS).map((f) => path.join(ROOT, f));
const prog = ts.createProgram(files, { allowImportingTsExtensions: true, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, skipLibCheck: true, types: [] }), ck = prog.getTypeChecker(), K = ts.SyntaxKind, F = ts.TypeFlags;
const rel = (sf) => path.relative(ROOT, sf.fileName), problems = [];
const where = (n) => { const sf = n.getSourceFile(), { line, character } = sf.getLineAndCharacterOfPosition(n.getStart()); return `${rel(sf)}:${line + 1}:${character + 1}`; };
const bad = (n, why) => { problems.push(`${where(n)}  ${why}: ${n.getText().slice(0, 110)}`); return `<<${why}>>`; };
const RESERVED = new Set('if elif else for while match when break continue pass return class class_name extends is in as self super signal func static const enum var breakpoint preload await yield assert void PI TAU INF NAN and or not true false null abs absf absi sign signf min max minf maxf clamp clampf lerp lerpf floor floorf ceil ceilf round roundf range len load print str sin cos tan sqrt exp log pow fmod atan2 int float bool wrap wrapf step_decimals snapped is_same type_string hash seed randf randi typeof get set call free new script notification has_method input char convert Color Array Dictionary String Callable'.split(' '));
/** record fields that a Dictionary would take for its own functions */
const DICT = new Set('has size keys values clear merge merged erase find_key hash is_empty sort assign duplicate has_all make_read_only set'.split(' '));
const CLASS = { P: 'SimP', Match: 'SimMatch', Ball: 'SimBall', Rng: 'JSRng', HumanState: 'SimHuman' };
const strip = (t) => (t.isUnion() ? t.types.filter((x) => !(x.flags & (F.Null | F.Undefined | F.Void))) : [t]);
const nullable = (t) => !!(t.flags & (F.Null | F.Undefined | F.Any | F.Unknown | F.Void)) || (t.isUnion() && t.types.some((x) => x.flags & (F.Null | F.Undefined)));
const isNum = (t) => strip(t).every((x) => x.flags & F.NumberLike) && strip(t).length > 0, isBool = (t) => strip(t).every((x) => x.flags & F.BooleanLike) && strip(t).length > 0, isStr = (t) => strip(t).every((x) => x.flags & F.StringLike) && strip(t).length > 0;
const isInt = (t) => { const l = strip(t); return l.length > 0 && l.every((x) => x.flags & F.NumberLiteral && Number.isInteger(x.value)); };
const cls = (t) => { const l = strip(t); return l.length === 1 && l[0].symbol && l[0].symbol.flags & ts.SymbolFlags.Class ? CLASS[l[0].symbol.name] ?? null : null; };
const isArr = (t) => { const l = strip(t); return l.length > 0 && l.every((x) => ck.isArrayType(x) || ck.isTupleType(x) || /^(Float32Array|readonly )/.test(ck.typeToString(x))); };
const symName = (t) => strip(t)[0]?.symbol?.name, isSet = (t) => /^(Set|ReadonlySet)$/.test(symName(t) ?? ''), isMap = (t) => symName(t) === 'Map', isFn = (t) => strip(t).length > 0 && strip(t).every((x) => x.getCallSignatures().length > 0);
const isObj = (t) => !isNum(t) && !isBool(t) && !isStr(t) && !isArr(t) && !cls(t) && !isFn(t);
const gd = (t) => { if (t.flags & (F.Any | F.Unknown)) return ''; const c = cls(t); if (c) return c; if (nullable(t)) return ''; if (isInt(t)) return 'int'; if (isNum(t)) return 'float'; if (isBool(t)) return 'bool'; if (isStr(t)) return 'String'; if (isArr(t)) return /Float32Array/.test(ck.typeToString(t)) ? 'PackedFloat32Array' : 'Array'; return ''; };

class Mod {
  constructor(sf, name) { this.sf = sf; this.name = name; this.out = []; this.tmp = 0; this.members = new Set(); this.statics = new Map(); this.boxed = new Set(); }
  // ------------------------------------------------------------ names
  prep() {
    for (const s of this.sf.statements) {
      if (ts.isClassDeclaration(s)) { this.cls = s; for (const m of s.members) if (m.name) this.members.add(m.name.text); }
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) this.statics.set(d.name.text, d); if (ts.isFunctionDeclaration(s)) this.statics.set(s.name.text, s);
    }
    // locals that a closure shares with its surroundings and that change: GDScript lambdas copy, so these live in a one-element array
    const visit = (n) => { if (ts.isIdentifier(n)) { const s = ck.getSymbolAtLocation(n), d = s?.valueDeclaration; if (d && (ts.isVariableDeclaration(d) || ts.isParameter(d) || ts.isBindingElement(d)) && d.getSourceFile() === this.sf && fnOf(d) && fnOf(n) !== fnOf(d)) (this.shared ??= new Set()).add(s); } ts.forEachChild(n, visit); }; visit(this.sf);
    const wr = (n) => { let t = null; if (ts.isBinaryExpression(n) && n.operatorToken.kind >= K.FirstAssignment && n.operatorToken.kind <= K.LastAssignment) t = n.left; else if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === K.PlusPlusToken || n.operator === K.MinusMinusToken)) t = n.operand; if (t && ts.isIdentifier(t)) { const s = ck.getSymbolAtLocation(t); if (this.shared?.has(s)) this.boxed.add(s); } ts.forEachChild(n, wr); }; wr(this.sf);
  }
  sname(n) { let x = n; if (this.members.has(x)) x = 's_' + x; if (RESERVED.has(x)) x += '_'; return x; }
  mname(n) { return RESERVED.has(n) ? n + '_' : n; }
  static key(n) { return RESERVED.has(n) || DICT.has(n) ? `["${n}"]` : '.' + n; }
  local(sym, name) { const f = this.fn; let q = f.names.get(sym); if (q) return q; let b = name; if (RESERVED.has(b) || this.members.has(b) || this.statics.has(b) || CLASS[b] || /^[A-Z][a-z]/.test(b)) b += '_'; let k = 2; q = b; while (f.used.has(q)) q = b + k++; f.used.add(q); f.names.set(sym, q); return q; }
  enter() { const p = this.fn; this.fn = { names: new Map(p?.names ?? []), used: new Set(p?.used ?? []), up: p }; }
  leave() { const u = this.fn; this.fn = u.up; if (this.fn) for (const x of u.used) this.fn.used.add(x); }
  t(p = '_t') { const n = `${p}${++this.tmp}`; return n; }
  // ------------------------------------------------------------ statements; a block is a list of lines without indentation, nested lists are indented
  block(n) { const l = []; const s = ts.isBlock(n) ? n.statements : [n]; for (const x of s) l.push(...this.stmt(x)); return l.length ? l : ['pass']; }
  /** run f collecting statements that have to come first */
  pre(f) { const old = this.hoist; this.hoist = []; const v = f(), h = this.hoist; this.hoist = old; return [h, v]; }
  stmt(n) {
    if (ts.isBlock(n)) { return n.statements.flatMap((x) => this.stmt(x)); }
    if (ts.isEmptyStatement(n)) return [];
    if (ts.isExpressionStatement(n)) return this.exprStmt(n.expression);
    if (ts.isVariableStatement(n)) return n.declarationList.declarations.flatMap((d) => this.decl(d));
    if (ts.isReturnStatement(n)) { if (!n.expression) return ['return']; if (this.voidFn || ck.getTypeAtLocation(n.expression).flags & F.Void) return [...this.exprStmt(n.expression), 'return']; const [h, e] = this.pre(() => this.value(n.expression)); return [...h, `return ${e}`]; }
    if (ts.isIfStatement(n)) {
      const [h, c] = this.pre(() => this.cond(n.expression)), l = [...h, `if ${c}:`, this.block(n.thenStatement)]; if (n.elseStatement) { const e = this.block(n.elseStatement); if (ts.isIfStatement(n.elseStatement) && typeof e[0] === 'string' && e[0].startsWith('if ')) { l.push('el' + e[0], ...e.slice(1)); } else l.push('else:', e); } return l;
    }
    if (ts.isForOfStatement(n)) return this.forOf(n); if (ts.isForStatement(n)) return this.forLoop(n);
    if (ts.isForInStatement(n)) { const d = n.initializer.declarations[0], v = this.local(ck.getSymbolAtLocation(d.name), d.name.text); return [`for ${v} in ${this.ex(n.expression)}.keys():`, this.loop(n.statement)]; }
    if (ts.isWhileStatement(n)) { const [h, c] = this.pre(() => this.cond(n.expression)); return h.length ? ['while true:', [...h, `if not (${c}):`, ['break'], ...this.loop(n.statement)]] : [`while ${c}:`, this.loop(n.statement)]; }
    if (ts.isBreakStatement(n)) return ['break']; if (ts.isContinueStatement(n)) return [...(this.step ?? []), 'continue'];
    if (ts.isFunctionDeclaration(n)) { const v = this.local(ck.getSymbolAtLocation(n.name), n.name.text); return this.lambda(n, `var ${v} = `); }
    return [bad(n, 'statement ' + K[n.kind])];
  }
  loop(b, step = null) { const o = this.step; this.step = step; const l = this.block(b); this.step = o; return l; }
  forOf(n) {
    const d = n.initializer.declarations[0], it = n.expression, T = ck.getTypeAtLocation(it); const [h, e] = this.pre(() => (isMap(T) ? `JS.entries(${this.ex(it)})` : this.ex(it)));
    if (ts.isIdentifier(d.name)) { const s = ck.getSymbolAtLocation(d.name), v = this.local(s, d.name.text); if (this.boxed.has(s)) bad(n, 'loop variable changed in closure'); const ty = gd(ck.getTypeAtLocation(d.name)); return [...h, `for ${v}${/^Sim/.test(ty) || ty === 'int' ? ': ' + ty : ''} in ${e}:`, this.loop(n.statement)]; }
    const t = this.t(); return [...h, `for ${t} in ${e}:`, [...this.pattern(d.name, t), ...this.loop(n.statement)]];
  }
  forLoop(n) {
    const c = n.condition, i = n.incrementor, ds = n.initializer && ts.isVariableDeclarationList(n.initializer) ? n.initializer.declarations : [];
    if (ds.length >= 1 && c && i && ts.isBinaryExpression(c) && (c.operatorToken.kind === K.LessThanToken || c.operatorToken.kind === K.LessThanEqualsToken) && ts.isIdentifier(c.left) && (ts.isPostfixUnaryExpression(i) || ts.isPrefixUnaryExpression(i) || (ts.isBinaryExpression(i) && i.operatorToken.kind === K.PlusEqualsToken && ts.isNumericLiteral(i.right) && Number.isInteger(+i.right.text)))) {
      const d = ds[0], s = ck.getSymbolAtLocation(d.name); if (ck.getSymbolAtLocation(c.left) === s && !writes(n.statement, s) && ts.isNumericLiteral(d.initializer ?? c) | ts.isBinaryExpression(d.initializer) | ts.isIdentifier(d.initializer) && !/\.\d/.test(d.initializer.getText())) {
        (this.ints ??= new Set()).add(s); const v = this.local(s, d.name.text), extra = ds.slice(1).flatMap((x) => this.decl(x)); const [h, [a, b]] = this.pre(() => [this.int(d.initializer), this.ex(c.right)]); const lim = /^\d+$/.test(b) || /\.size\(\)$/.test(b) ? b : `ceili(${b})`; const st = ts.isBinaryExpression(i) ? `, ${i.right.text}` : ''; return [...h, ...extra, `for ${v} in range(${a}, ${c.operatorToken.kind === K.LessThanEqualsToken ? `floori(${b}) + 1` : lim}${st}):`, this.loop(n.statement)];
      }
    }
    const init = n.initializer ? (ts.isVariableDeclarationList(n.initializer) ? ds.flatMap((d) => this.decl(d)) : this.exprStmt(n.initializer)) : [], [h, cc] = c ? this.pre(() => this.cond(c)) : [[], 'true']; if (h.length) bad(n, 'loop condition with side effects'); const st = i ? this.exprStmt(i) : []; return [...init, `while ${cc}:`, [...this.loop(n.statement, st), ...st]];
  }
  decl(d) {
    if (!ts.isIdentifier(d.name)) { const [h, e] = this.pre(() => this.ex(d.initializer)); if (ts.isObjectBindingPattern(d.name) && /^[\w.]+$/.test(e)) return [...h, ...this.pattern(d.name, e, ck.getTypeAtLocation(d.initializer))]; const t = this.t(); return [...h, `var ${t} = ${e}`, ...this.pattern(d.name, t, ck.getTypeAtLocation(d.initializer))]; }
    const s = ck.getSymbolAtLocation(d.name), T = ck.getTypeAtLocation(d.name), ty = d.initializer && ts.isNumericLiteral(d.initializer) && isInt(T) ? 'float' : gd(T);
    if (d.initializer && isFnLit(d.initializer)) { const v = this.local(s, d.name.text); return this.lambda(d.initializer, `var ${v} = `); }
    const [h, e] = d.initializer ? this.pre(() => this.value(d.initializer)) : [[], null], v = this.local(s, d.name.text);
    if (this.boxed.has(s)) return [...h, `var ${v} = [${e ?? 'null'}]`];
    return [...h, `var ${v}${ty ? ': ' + ty : ''}${e !== null ? ' = ' + e : ty ? '' : ' = null'}`];
  }
  pattern(p, src, T) {
    const l = []; p.elements.forEach((el, i) => { if (ts.isOmittedExpression(el)) return; if (!ts.isIdentifier(el.name)) return l.push(bad(el, 'nested pattern')); const s = ck.getSymbolAtLocation(el.name), prop = el.propertyName?.text ?? el.name.text; const v = this.local(s, el.name.text), ty = gd(ck.getTypeAtLocation(el.name)); let e = ts.isArrayBindingPattern(p) ? `${src}[${i}]` : src === 'self' ? this.mname(prop) : T && !cls(T) && ck.getPropertyOfType(strip(T)[0], prop)?.flags & ts.SymbolFlags.Optional ? `${src}.get("${prop}")` : src + Mod.key(prop); if (el.initializer) e = `JS.nn(${e}, ${this.ex(el.initializer)})`; l.push(this.boxed.has(s) ? `var ${v} = [${e}]` : `var ${v}${ty ? ': ' + ty : ''} = ${e}`); }); return l;
  }
  exprStmt(n) {
    n = unp(n); if (ts.isVoidExpression(n)) return [];
    if (ts.isBinaryExpression(n)) {
      const k = n.operatorToken.kind; if (k === K.CommaToken) return [...this.exprStmt(n.left), ...this.exprStmt(n.right)];
      if (k === K.AmpersandAmpersandToken) { const [h, c] = this.pre(() => this.cond(n.left)); return [...h, `if ${c}:`, this.exprStmt(n.right)]; }
      if (k === K.BarBarToken) { const [h, c] = this.pre(() => this.cond(n.left)); return [...h, `if not (${c}):`, this.exprStmt(n.right)]; }
      if (k >= K.FirstAssignment && k <= K.LastAssignment) return this.assign(n);
    }
    if (ts.isConditionalExpression(n)) { const [h, c] = this.pre(() => this.cond(n.condition)); return [...h, `if ${c}:`, this.exprStmt(n.whenTrue), 'else:', this.exprStmt(n.whenFalse)]; }
    if ((ts.isPostfixUnaryExpression(n) || ts.isPrefixUnaryExpression(n)) && (n.operator === K.PlusPlusToken || n.operator === K.MinusMinusToken)) { const [h, e] = this.pre(() => this.target(n.operand)); return [...h, `${e} ${n.operator === K.PlusPlusToken ? '+=' : '-='} 1`]; }
    if (ts.isCallExpression(n)) { // forEach as a real loop
      const c = n.expression; if (ts.isPropertyAccessExpression(c) && c.name.text === 'forEach' && isFnLit(n.arguments[0]) && isArr(ck.getTypeAtLocation(c.expression))) {
        const f = n.arguments[0], [h, a] = this.pre(() => this.ex(c.expression)), ps = f.parameters; if (has(f.body, (x) => ts.isReturnStatement(x))) bad(n, 'return in forEach'); const nm = (p) => this.local(ck.getSymbolAtLocation(p.name), p.name.text); const v = nm(ps[0]); const body = () => (ts.isBlock(f.body) ? this.loop(f.body) : this.exprStmt(f.body));
        if (ps[1]) { (this.ints ??= new Set()).add(ck.getSymbolAtLocation(ps[1].name)); const t = this.t(), i = nm(ps[1]); return [...h, `var ${t} = ${a}`, `for ${i} in range(${t}.size()):`, [`var ${v} = ${t}[${i}]`, ...body()]]; } return [...h, `for ${v} in ${a}:`, body()];
      }
      if (c.questionDotToken || n.questionDotToken) { const [h, o] = this.pre(() => this.ex(c.expression ?? c)); if (n.questionDotToken) { const [h2, f] = this.pre(() => this.ex(c)), [h3, as] = this.pre(() => n.arguments.map((a) => this.value(a)).join(', ')); return [...h2, `if ${f} != null:`, [...h3, `${f}.call(${as})`]]; } const [h2, e] = this.pre(() => this.call(n, o)); return [...h, `if ${o} != null:`, [...h2, e]]; }
    }
    const [h, e] = this.pre(() => this.ex(n)); return [...h, e];
  }
  /** something that can stand on the left of = */
  target(n) { n = unp(n); return this.ex(n, true); }
  assign(n) {
    const k = n.operatorToken.kind, L = unp(n.left);
    if (k === K.EqualsToken) {
      const chain = [L]; let r = unp(n.right); while (ts.isBinaryExpression(r) && r.operatorToken.kind === K.EqualsToken) { chain.push(unp(r.left)); r = unp(r.right); }
      if (ts.isArrayLiteralExpression(L)) { const [h, vs] = this.pre(() => unp(n.right).elements?.map((e) => this.ex(e)) ?? bad(n, 'array assignment')); const ts_ = vs.map(() => this.t()); return [...h, ...vs.map((v, i) => `var ${ts_[i]} = ${v}`), ...L.elements.map((e, i) => `${this.target(e)} = ${ts_[i]}`)]; }
      if (isFnLit(r) && !ts.isBlock(r.body) === false) { const t = this.t('_f'); return [...this.lambda(r, `var ${t} = `), ...chain.map((c) => `${this.target(c)} = ${t}`)]; }
      const [h, v] = this.pre(() => this.value(r, ck.getTypeAtLocation(L))); if (chain.length === 1) { const [h2, t] = this.pre(() => this.target(L)); return [...h, ...h2, `${t} = ${v}`]; }
      if (/^[\w.]+$/.test(v)) return [...h, ...chain.reverse().map((c) => `${this.target(c)} = ${v}`)]; const t = this.t(); return [...h, `var ${t} = ${v}`, ...chain.reverse().map((c) => `${this.target(c)} = ${t}`)];
    }
    const [h, t] = this.pre(() => this.target(L)), [h2, v] = this.pre(() => this.value(n.right));
    if (k === K.QuestionQuestionEqualsToken) return [...h, `if ${t} == null:`, [...h2, `${t} = ${v}`]]; if (k === K.BarBarEqualsToken) return [...h, `if not ${t}:`, [...h2, `${t} = ${v}`]]; if (k === K.AmpersandAmpersandEqualsToken) return [...h, `if ${t}:`, [...h2, `${t} = ${v}`]];
    const op = { [K.PlusEqualsToken]: '+=', [K.MinusEqualsToken]: '-=', [K.AsteriskEqualsToken]: '*=', [K.SlashEqualsToken]: '/=' }[k]; if (!op) return [bad(n, 'assignment operator')]; return [...h, ...h2, op === '/=' ? `${t} = float(${t}) / (${v})` : `${t} ${op} ${v}`];
  }
  // ------------------------------------------------------------ functions
  params(ps) { return ps.map((p) => { if (!ts.isIdentifier(p.name)) return bad(p, 'parameter pattern'); const s = ck.getSymbolAtLocation(p.name), v = this.local(s, p.name.text), T = ck.getTypeAtLocation(p.name), ty = p.questionToken ? '' : gd(T); if (this.boxed.has(s)) bad(p, 'boxed parameter'); return `${v}${ty ? ': ' + ty : ''}${p.initializer ? ` = ${this.value(p.initializer)}` : p.questionToken ? ' = null' : ''}`; }).join(', '); }
  body(n) { const sig = ck.getSignatureFromDeclaration(n), R = sig.getReturnType(), ov = this.voidFn; this.voidFn = !!(R.flags & F.Void); const l = !n.body ? [] : ts.isBlock(n.body) ? this.block(n.body) : this.voidFn ? this.exprStmt(n.body) : (() => { const [h, e] = this.pre(() => this.value(n.body)); return [...h, `return ${e}`]; })(); const r = this.voidFn ? 'void' : gd(R); this.voidFn = ov; return [l.length ? l : ['pass'], r]; }
  lambda(n, head) { const os = this.step; this.step = null; this.enter(); const p = this.params(n.parameters), [b] = this.body(n); this.leave(); this.step = os; if (b.length === 1 && typeof b[0] === 'string') return [`${head}func(${p}): ${b[0]}`]; return [`${head}func(${p}):`, b]; }
  func(n, head) { this.enter(); const p = this.params(n.parameters), [b, r] = this.body(n); this.leave(); return [`${head}(${p})${r ? ' -> ' + r : ''}:`, b]; }
  // ------------------------------------------------------------ expressions
  /** any expression where the value counts; `want` = type of the place it goes to */
  value(n, want) { n = unp(n); if (isFnLit(n)) return this.fnValue(n); return this.ex(n); }
  fnValue(n) { const l = this.lambda(n, ''); if (l.length === 1) return `(${l[0]})`; const t = this.t('_f'); l[0] = `var ${t} = ${l[0]}`; this.hoist.push(...l); return t; }
  cond(n) { n = unp(n); const T = ck.getTypeAtLocation(n); /* a value that is a number in one case and a flag in another: only running it tells */ if (T.isUnion?.() && T.types.some((t) => t.flags & F.NumberLike) && T.types.some((t) => t.flags & F.BooleanLike)) return `JS.truthy(${this.ex(n)})`; if (isArr(T) && !nullable(T)) return `(${this.ex(n)} != null)`; if (isArr(T) || (isObj(T) && !isBool(T) && !(T.flags & F.Any)) || isSet(T)) { if (!ts.isBinaryExpression(n) && !(ts.isPrefixUnaryExpression(n))) return `${this.par(n)} != null`; } return this.ex(n); }
  par(n) { const e = this.ex(n); return /^[\w.\[\]"]+$/.test(e) || /^\w[\w.]*\([^()]*\)$/.test(e) || (e.startsWith('(') && close(e) === e.length - 1) ? e : `(${e})`; }
  int(n) { n = unp(n); if (ts.isNumericLiteral(n)) return n.text; const T = ck.getTypeAtLocation(n); if (ts.isIdentifier(n) && this.ints?.has(ck.getSymbolAtLocation(n))) return this.ex(n); if (isInt(T) && !nullable(T) && !ts.isBinaryExpression(n)) return this.ex(n); return `int(${this.ex(n)})`; }
  isF(n) { n = unp(n); if (ts.isNumericLiteral(n)) return /\./.test(n.text); if (ts.isIdentifier(n)) { const s = ck.getSymbolAtLocation(n), d = s?.valueDeclaration; return !!d && !this.ints?.has(s) && !this.boxed.has(s) && gd(ck.getTypeAtLocation(n)) === 'float' && d.getSourceFile() === this.sf && !!fnOf(d) && !(ts.isParameter(d) && isFnLit(d.parent)); } if (ts.isCallExpression(n)) return /^(Math\.|hyp|clamp|lerp|dist2|smooth|angDiff)/.test(n.getText()) ; if (ts.isBinaryExpression(n) && [K.PlusToken, K.MinusToken, K.AsteriskToken, K.SlashToken].includes(n.operatorToken.kind)) return n.operatorToken.kind === K.SlashToken || this.isF(n.left) || this.isF(n.right); if (ts.isPrefixUnaryExpression(n)) return this.isF(n.operand); return false; }
  ex(n, lhs = false) {
    switch (n.kind) {
      case K.ParenthesizedExpression: { const e = this.ex(n.expression, lhs); return /^[\w.]+$/.test(e) ? e : `(${e})`; }
      case K.AsExpression: case K.NonNullExpression: case K.SatisfiesExpression: return this.ex(n.expression, lhs);
      case K.NumericLiteral: return String(+n.text).includes('e') ? String(+n.text) : String(+n.text); case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: return JSON.stringify(n.text);
      case K.TrueKeyword: return 'true'; case K.FalseKeyword: return 'false'; case K.NullKeyword: return 'null'; case K.ThisKeyword: return 'self';
      case K.Identifier: return this.ident(n); case K.PropertyAccessExpression: return this.prop(n, lhs); case K.ElementAccessExpression: return this.elem(n, lhs);
      case K.CallExpression: return this.call(n); case K.NewExpression: return this.make(n); case K.ConditionalExpression: return this.tern(n);
      case K.ArrayLiteralExpression: return this.array(n); case K.ObjectLiteralExpression: return this.object(n);
      case K.ArrowFunction: case K.FunctionExpression: return this.fnValue(n);
      case K.PrefixUnaryExpression: case K.PostfixUnaryExpression: return this.unary(n); case K.BinaryExpression: return this.bin(n);
      case K.TemplateExpression: return '(' + [JSON.stringify(n.head.text), ...n.templateSpans.flatMap((s) => [`str(${this.ex(s.expression)})`, JSON.stringify(s.literal.text)])].filter((x) => x !== '""').join(' + ') + ')';
      case K.VoidExpression: return 'null';
    } return bad(n, 'expression ' + K[n.kind]);
  }
  ident(n) {
    if (n.text === 'undefined') return 'null'; if (n.text === 'Infinity') return 'INF'; let s = ck.getSymbolAtLocation(n); if (ts.isShorthandPropertyAssignment(n.parent) && n.parent.name === n) s = ck.getShorthandAssignmentValueSymbol(n.parent);
    if (s && s.flags & ts.SymbolFlags.Alias) { const a = ck.getAliasedSymbol(s), d = a.valueDeclaration ?? a.declarations?.[0], m = rel(d.getSourceFile()); if (a.flags & ts.SymbolFlags.Class) return CLASS[a.name]; const o = MODS[m] ?? HAND[m]; if (!o) return bad(n, 'import from ' + m); const M = mods.get(m); return `${o}.${M ? M.sname(a.name) : RESERVED.has(a.name) ? a.name + '_' : a.name}`; }
    if (s?.flags & ts.SymbolFlags.Class) return CLASS[s.name] ?? bad(n, 'class'); const d = s?.valueDeclaration; if (!d) return bad(n, 'unknown name');
    if (d.getSourceFile() === this.sf && !fnOf(d) && (ts.isFunctionDeclaration(d) || ts.isVariableDeclaration(d))) return this.sname(s.name);
    const v = this.local(s, s.name); return this.boxed.has(s) ? `${v}[0]` : v;
  }
  /** a.b?.c.d : everything behind the ?. only counts when the part before it exists */
  chain(n) { const suf = []; let x = n; while (!(x.questionDotToken)) { suf.unshift(x); x = x.expression; } return [x, suf]; }
  prop(n, lhs) {
    if (!lhs && ts.isOptionalChain(n)) { const [q, suf] = this.chain(n); let b = this.ex(q.expression); if (!/^[\w.\[\]"]+$/.test(b)) { const t = this.t(); this.hoist.push(`var ${t} = ${b}`); b = t; } let e = b; const all = [q, ...suf]; all.forEach((s, i) => { if (ts.isPropertyAccessExpression(s)) { if (!(all[i + 1] && ts.isCallExpression(all[i + 1]))) e = this.member(s, e); } else if (ts.isCallExpression(s)) e = ts.isPropertyAccessExpression(unp(s.expression)) && i ? this.call(s, null, e) : `${e}.call(${s.arguments.map((a) => this.value(a)).join(', ')})`; else e = `${e}[${this.int(s.argumentExpression)}]`; }); return `(${e} if ${b} != null else null)`; }
    // flat ball: ball.p.x is ball.px
    const o = unp(n.expression); if (ts.isPropertyAccessExpression(o) && cls(ck.getTypeAtLocation(o.expression)) === 'SimBall' && ['p', 'v', 'w', 'wind'].includes(o.name.text) && ['x', 'y', 'z'].includes(n.name.text)) return `${this.ex(o.expression)}.${o.name.text}${n.name.text}`;
    if (ts.isIdentifier(o) && o.text === 'Math') return { PI: 'PI', SQRT2: 'sqrt(2.0)' }[n.name.text] ?? bad(n, 'Math');
    if (o.kind === K.ThisKeyword) return this.members.has(n.name.text) ? (this.cls && this.isMethodRef(n) ? this.mname(n.name.text) : this.mname(n.name.text)) : bad(n, 'member'); return this.member(n, this.par(n.expression), lhs);
  }
  isMethodRef() { return false; }
  member(n, b, lhs = false) {
    const T = ck.getTypeAtLocation(n.expression), k = n.name.text; if (k === 'length' && (isArr(T) || isStr(T))) return isStr(T) ? `${b}.length()` : `${b}.size()`; if (k === 'size' && (isSet(T) || isMap(T))) return `${b}.size()`; if (b === 'Math') return { PI: 'PI', SQRT2: 'sqrt(2.0)' }[k] ?? bad(n, 'Math');
    const c = cls(T); if (c === 'SimBall' && ['p', 'v', 'w', 'wind'].includes(k)) return `${b}.vec_${k}()`; if (c) return `${b}.${this.mnameOf(c, k)}`;
    const s = ck.getSymbolAtLocation(n.name); if (!lhs && s && s.flags & ts.SymbolFlags.Optional) return `${b}.get("${k}")`; if (T.flags & F.Any) return lhs ? `${b}.${k}` : `${b}.get("${k}")`; return b + Mod.key(k);
  }
  mnameOf(c, k) { return RESERVED.has(k) ? k + '_' : k; }
  elem(n, lhs) {
    if (!lhs && ts.isOptionalChain(n)) return this.prop(n, false); const T = ck.getTypeAtLocation(n.expression), b = this.par(n.expression), a = unp(n.argumentExpression); if (isArr(T)) { const p = n.parent, soft = !lhs && ((ts.isBinaryExpression(p) && p.operatorToken.kind === K.QuestionQuestionToken && p.left === n) || (ts.isPropertyAccessExpression(p) && p.questionDotToken) || ts.isCallExpression(unp(n.expression))); /* a filtered list may be empty */ return soft ? `JS.at(${b}, ${this.int(a)})` : `${b}[${this.int(a)}]`; }
    const p = n.parent, soft = !lhs && ts.isBinaryExpression(p) && p.operatorToken.kind === K.QuestionQuestionToken; const kx = ts.isNumericLiteral(a) ? a.text : this.ex(a); return soft ? `${b}.get(${kx})` : `${b}[${kx}]`;
  }
  tern(n) { const c = this.cond(n.condition); const [h1, a] = this.pre(() => this.value(n.whenTrue)), [h2, b] = this.pre(() => this.value(n.whenFalse)); if (h1.length || h2.length) { const t = this.t(); this.hoist.push(`var ${t} = null`, `if ${c}:`, [...h1, `${t} = ${a}`], 'else:', [...h2, `${t} = ${b}`]); return t; } return `(${a} if ${c} else ${b})`; }
  array(n) { if (n.elements.some(ts.isSpreadElement)) { const parts = []; let cur = []; for (const e of n.elements) if (ts.isSpreadElement(e)) { if (cur.length) parts.push(`[${cur.join(', ')}]`); cur = []; parts.push(this.par(e.expression)); } else cur.push(this.value(e)); if (cur.length) parts.push(`[${cur.join(', ')}]`); return parts.length === 1 ? `${parts[0]}.duplicate()` : `(${parts.join(' + ')})`; } return `[${n.elements.map((e) => this.value(e)).join(', ')}]`; }
  object(n) {
    const props = []; let spread = null;
    for (const p of n.properties) { if (ts.isSpreadAssignment(p)) { const e = this.ex(p.expression); if (props.length || spread) { spread = `JS.join(${spread ?? '{}'}, {${props.splice(0).join(', ')}}, ${e})`; } else spread = `JS.join(${e})`; continue; } const k = ts.isStringLiteral(p.name) || ts.isIdentifier(p.name) || ts.isNumericLiteral(p.name) ? p.name.text : bad(p, 'key'); props.push(`"${k}": ${ts.isShorthandPropertyAssignment(p) ? this.ident(p.name) : this.value(p.initializer)}`); }
    const o = props.length ? `{ ${props.join(', ')} }` : '{}'; return spread ? (props.length ? `JS.join(${spread}, ${o})` : spread) : o;
  }
  unary(n) {
    const o = n.operator; if (o === K.PlusPlusToken || o === K.MinusMinusToken) { const t = this.target(n.operand), op = o === K.PlusPlusToken ? '+=' : '-='; if (this.lazy) bad(n, 'increment behind a condition'); if (ts.isPrefixUnaryExpression(n)) { this.hoist.push(`${t} ${op} 1`); return t; } const v = this.t(); this.hoist.push(`var ${v} = ${t}`, `${t} ${op} 1`); return v; }
    if (o === K.ExclamationToken) { const c = this.cond(n.operand); return `not ${/^[\w.]+$/.test(c) ? c : `(${c})`}`; } if (o === K.MinusToken) return `-${this.par(n.operand)}`; if (o === K.PlusToken) return `float(${this.ex(n.operand)})`; return bad(n, 'unary');
  }
  /** evaluate behind a short circuit: nothing may be moved in front of it */
  late(f, n) { const o = this.lazy; this.lazy = true; const [h, e] = this.pre(f); this.lazy = o; if (h.length) bad(n, 'side effect behind a condition'); return e; }
  bin(n) {
    const k = n.operatorToken.kind, T = ck.getTypeAtLocation(n), L = n.left, R = n.right;
    if (k >= K.FirstAssignment && k <= K.LastAssignment) { if (this.lazy) return bad(n, 'assignment behind a condition'); this.hoist.push(...this.assign(n)); return this.ex(unp(L)); }
    if (k === K.CommaToken) { this.hoist.push(...this.exprStmt(L)); return this.ex(R); }
    if (k === K.AmpersandAmpersandToken || k === K.BarBarToken) {
      const boolish = isBool(ck.getTypeAtLocation(L)) && isBool(T); if (boolish || inCond(n)) { const a = this.cond(L), b = this.late(() => this.cond(R), R); return `${wrap(a)} ${k === K.BarBarToken ? 'or' : 'and'} ${wrap(b)}`; }
      const a = this.par(L), [h, b] = this.pre(() => this.par(R)); let t = a; if (!/^[\w.\[\]"]+$/.test(a)) { if (this.lazy && !h.length && k === K.BarBarToken) return `JS.oor(${unw(a)}, ${b})`; t = this.t(); this.hoist.push(`var ${t} = ${a}`); } if (h.length) bad(n, 'side effect in or-value'); const cnd = isObj(ck.getTypeAtLocation(L)) || isArr(ck.getTypeAtLocation(L)) ? `${t} != null` : t; return k === K.BarBarToken ? `(${t} if ${cnd} else ${b})` : `(${b} if ${cnd} else ${isBool(T) ? 'false' : t})`;
    }
    if (k === K.QuestionQuestionToken) { let a = this.ex(L); if (!/^[\w.\[\]"]+$/.test(a)) { if (this.lazy) { const [h, b] = this.pre(() => this.ex(R)); if (h.length || /\brng\b/.test(b)) bad(n, 'lazy ??'); return `JS.nn(${a}, ${b})`; } const t = this.t(); this.hoist.push(`var ${t} = ${a}`); a = t; } const [h, b] = this.pre(() => this.ex(R)); if (h.length) { const t = this.t(); this.hoist.push(`var ${t} = ${a}`, `if ${t} == null:`, [...h, `${t} = ${b}`]); return t; } return `(${a} if ${a} != null else ${b})`; }
    if (k === K.InKeyword) return `${this.par(R)}.has(${this.ex(L)})`; if (k === K.InstanceOfKeyword) return `${this.par(L)} is ${this.ex(R)}`;
    const a = this.par(L), b = this.par(R);
    if (k === K.EqualsEqualsEqualsToken || k === K.ExclamationEqualsEqualsToken) { const ta = ck.getTypeAtLocation(L), tb = ck.getTypeAtLocation(R), eq = k === K.EqualsEqualsEqualsToken; if (b !== 'null' && a !== 'null' && ((isObj(ta) && !(ta.flags & F.Any)) || isArr(ta)) && (isObj(tb) || isArr(tb))) return `${eq ? '' : 'not '}is_same(${a}, ${b})`; return `${a} ${eq ? '==' : '!='} ${b}`; }
    if (k === K.SlashToken) return this.isF(L) || this.isF(R) ? `${a} / ${b}` : `float(${unw(a)}) / ${b}`; if (k === K.PercentToken) return `fmod(${unw(a)}, ${unw(b)})`; if (k === K.AsteriskAsteriskToken) return `pow(${unw(a)}, ${unw(b)})`;
    if (k === K.PlusToken && isStr(T)) return `${isStr(ck.getTypeAtLocation(L)) ? a : `str(${unw(a)})`} + ${isStr(ck.getTypeAtLocation(R)) ? b : `str(${unw(b)})`}`;
    const op = { [K.PlusToken]: '+', [K.MinusToken]: '-', [K.AsteriskToken]: '*', [K.LessThanToken]: '<', [K.GreaterThanToken]: '>', [K.LessThanEqualsToken]: '<=', [K.GreaterThanEqualsToken]: '>=' }[k]; return op ? `${a} ${op} ${b}` : bad(n, 'operator');
  }
  make(n) { const c = n.expression.getText(), a = n.arguments ?? []; if (c === 'Set') return a.length ? `JS.set_of(${this.ex(a[0])})` : '{}'; if (c === 'Map') return '{}'; if (c === 'Array') return `JS.filled(${this.int(a[0])})`; if (c === 'Float32Array') return `JS.f32(${this.int(a[0])})`; const cn = CLASS[c]; return cn ? `${cn}.new(${a.map((x) => this.value(x)).join(', ')})` : bad(n, 'new'); }
  call(n, optBase = null, chainBase = null) {
    if (!optBase && !chainBase && ts.isOptionalChain(n)) return this.prop(n, false); const c = unp(n.expression), A = n.arguments, args = () => A.flatMap((x) => (ts.isSpreadElement(x) ? [bad(x, 'spread argument')] : [this.value(x)])).join(', ');
    if (ts.isPropertyAccessExpression(c)) {
      const m = c.name.text, o = unp(c.expression), T = ck.getTypeAtLocation(c.expression);
      if (o.kind === K.Identifier && o.text === 'Math') return this.math(n, m, A);
      if (o.kind === K.Identifier && o.text === 'Object') { if (m === 'assign') { const t = unp(A[0]); if (ts.isPropertyAccessExpression(t) && cls(ck.getTypeAtLocation(t.expression)) === 'SimBall') return `${this.ex(t.expression)}.put_${t.name.text}(${this.ex(A[1])})`; return `JS.assign(${args()})`; } if (m === 'values') return `${this.par(A[0])}.values()`; if (m === 'keys') return `${this.par(A[0])}.keys()`; if (m === 'entries') return `JS.entries(${this.ex(A[0])})`; return bad(n, 'Object'); }
      const b = chainBase ?? optBase ?? (o.kind === K.ThisKeyword ? null : this.par(c.expression));
      if (isArr(T)) return this.arrCall(n, m, b, A); if (isSet(T)) return { has: () => `${b}.has(${args()})`, add: () => `JS.add(${b}, ${args()})`, delete: () => `${b}.erase(${args()})`, clear: () => `${b}.clear()` }[m]?.() ?? bad(n, 'Set'); if (isMap(T)) return { has: () => `${b}.has(${args()})`, get: () => `${b}.get(${args()})`, set: () => `JS.put(${b}, ${args()})` }[m]?.() ?? bad(n, 'Map');
      if (isStr(T)) return { includes: () => `${b}.contains(${args()})`, slice: () => `JS.sslice(${b}, ${args()})`, split: () => `Array(${b}.split(${args()}))` }[m]?.() ?? bad(n, 'String'); if (m === 'toFixed') return `("%.${A[0]?.text ?? 0}f" % ${b})`;
      if (b === null) { const mem = this.cls?.members.find((x) => x.name?.text === m); return `${this.mname(m)}${mem && ts.isPropertyDeclaration(mem) ? '.call' : ''}(${args()})`; }
      const cn = cls(T); if (cn) { const d = ck.getSymbolAtLocation(c.name)?.valueDeclaration; return `${b}.${this.mnameOf(cn, m)}${d && ts.isPropertyDeclaration(d) ? '.call' : ''}(${args()})`; } return `${b}${Mod.key(m)}.call(${args()})`;
    }
    if (ts.isIdentifier(c)) { let s = ck.getSymbolAtLocation(c); const al = s.flags & ts.SymbolFlags.Alias ? ck.getAliasedSymbol(s) : s, d = al.valueDeclaration; const quick = MATHS[al.name]; if (quick && rel(d.getSourceFile()) === 'src/core/math.ts') return `${quick}(${args()})`; if (c.text === 'String') return `str(${args()})`; if (c.text === 'Number') return `float(${args()})`; if (c.text === 'Boolean') return `bool(${args()})`; const f = this.ident(c), local = !!fnOf(d) || (ts.isParameter(d)); return local ? `${f}.call(${args()})` : `${f}(${args()})`; }
    return `${this.par(c)}.call(${args()})`;
  }
  math(n, m, A) {
    const v = A.map((x) => (ts.isSpreadElement(x) ? null : this.ex(x))); if (v.includes(null)) return A.length === 1 ? `JS.${m}a(${this.ex(A[0].expression)})` : `JS.${m}a([${v.filter((x) => x !== null).join(', ')}] + ${this.par(A.find(ts.isSpreadElement).expression)})`;
    if ((m === 'min' || m === 'max') && v.length > 2) return v.slice(1).reduce((a, b) => `${m}f(${a}, ${b})`, v[0]); if (m === 'hypot') return `JS.hyp${v.length === 3 ? '3' : ''}(${v.join(', ')})`; if (m === 'round') return `floorf(${v[0]} + 0.5)`;
    const f = { abs: 'absf', max: 'maxf', min: 'minf', sign: 'signf', floor: 'floorf', ceil: 'ceilf', sqrt: 'sqrt', sin: 'sin', cos: 'cos', atan2: 'atan2', exp: 'exp', pow: 'pow', log: 'log', tan: 'tan', atan: 'atan' }[m]; return f ? `${f}(${v.join(', ')})` : bad(n, 'Math');
  }
  arrCall(n, m, b, A) {
    const f = A[0], two = f && isFnLit(f) && f.parameters.length > 1, v = () => A.map((x) => this.value(x)); const plainFn = f && ts.isIdentifier(f) && f.text === 'Boolean' ? 'JS.truthy' : null;
    switch (m) {
      case 'filter': case 'map': return plainFn ? `${b}.${m}(${plainFn})` : two ? `JS.${m}i(${b}, ${v()[0]})` : `${b}.${m}(${v()[0]})`; case 'some': return `${b}.any(${v()[0]})`; case 'every': return `${b}.all(${v()[0]})`; case 'find': return `JS.find(${b}, ${v()[0]})`; case 'findIndex': return `JS.find_index(${b}, ${v()[0]})`; case 'sort': return `JS.sort(${b}, ${v()[0]})`; case 'reduce': return `${b}.reduce(${v().join(', ')})`;
      case 'push': return A.length === 1 && !ts.isSpreadElement(A[0]) ? `${b}.append(${v()[0]})` : `${b}.append_array(${ts.isSpreadElement(A[0]) ? this.ex(A[0].expression) : `[${v().join(', ')}]`})`; case 'slice': return A.length ? `${b}.slice(${A.map((x) => this.int(x)).join(', ')})` : `${b}.duplicate()`; case 'includes': return `${b}.has(${v()[0]})`; case 'indexOf': return `${b}.find(${v()[0]})`; case 'concat': return `(${b} + ${this.par(A[0])})`; case 'splice': return `JS.splice(${b}, ${A.map((x, i) => (i < 2 ? this.int(x) : this.value(x))).join(', ')})`; case 'pop': return `${b}.pop_back()`; case 'shift': return `${b}.pop_front()`; case 'join': return `JS.joins(${b}, ${v()[0]})`; case 'reverse': return `JS.reverse(${b})`; case 'fill': return `JS.fill(${b}, ${v()[0]})`; case 'flatMap': return `JS.flat(${b}.map(${v()[0]}))`;
    } return bad(n, 'Array');
  }
  // ------------------------------------------------------------ the file
  doc(n) { const src = this.sf.text, r = ts.getLeadingCommentRanges(src, n.getFullStart()) ?? []; return r.flatMap((c) => src.slice(c.pos, c.end).replace(/^\/\*\*?|\*\/$|^\/\/ ?/g, '').split('\n').map((l) => l.replace(/^\s*\* ?/, '').trim()).filter((l) => l && !/^-+/.test(l)).map((l) => '## ' + l)); }
  file() {
    const o = [`# made by godot/tools/ts2gd.mjs from ${rel(this.sf)} -- change it there, then run the tool again`, `class_name ${this.name}`, 'extends RefCounted', '']; const statics = [], cl = [];
    for (const s of this.sf.statements) {
      if (ts.isImportDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) continue;
      if (ts.isFunctionDeclaration(s)) { statics.push('', ...this.doc(s), ...this.func(s, `static func ${this.sname(s.name.text)}`)); continue; }
      if (ts.isVariableStatement(s)) { statics.push(...this.doc(s)); for (const d of s.declarationList.declarations) { const nm = this.sname(d.name.text); if (d.initializer && isFnLit(d.initializer)) { statics.push('', ...this.func(d.initializer, `static func ${nm}`)); continue; } this.enter(); const [h, e] = this.pre(() => (d.initializer ? this.value(d.initializer) : 'null')); this.leave(); if (h.length) bad(d, 'static with side effects'); const T = ck.getTypeAtLocation(d.name); statics.push(d.initializer && ts.isNumericLiteral(d.initializer) && s.declarationList.flags & ts.NodeFlags.Const ? `const ${nm} = ${e}` : `static var ${nm}${gd(T) && !isInt(T) ? ': ' + gd(T) : ''} = ${e}`); } continue; }
      if (ts.isClassDeclaration(s)) { cl.push(...this.klass(s)); continue; } if (ts.isExportDeclaration(s)) continue; bad(s, 'top level');
    }
    o.push(...cl, ...(cl.length ? ['', '# ---- module'] : []), ...statics); return render(o) + '\n';
  }
  klass(c) {
    const vars = [], fns = []; for (const m of c.members) {
      if (ts.isPropertyDeclaration(m)) { const T = ck.getTypeAtLocation(m.name), ty = gd(T), nm = this.mname(m.name.text); this.enter(); const [h, e] = this.pre(() => (m.initializer ? this.value(m.initializer) : null)); this.leave(); if (h.length) bad(m, 'initializer'); const d = this.doc(m); vars.push(...d, `var ${nm}${ty ? ': ' + ty : ''}${e !== null && e !== 'null' ? ' = ' + e : ''}`); }
      else if (ts.isGetAccessor(m)) { this.enter(); const [b, r] = this.body(m); this.leave(); vars.push(`var ${this.mname(m.name.text)}${r ? ': ' + r : ''}:`, ['get:', b]); }
      else if (ts.isConstructorDeclaration(m)) { this.enter(); const p = this.params(m.parameters), ov = this.voidFn; this.voidFn = true; const b = this.block(m.body); this.voidFn = ov; this.leave(); fns.push('', `func _init(${p}) -> void:`, b); }
      else if (ts.isMethodDeclaration(m)) fns.push('', ...this.doc(m), ...this.func(m, `func ${this.mname(m.name.text)}`)); else bad(m, 'class member');
    } return [...vars, ...fns];
  }
}
const MATHS = { clamp: 'clampf', lerp: 'lerpf', hyp: 'JS.hyp', dist2: 'JS.dist2', smooth: 'JS.smooth', angDiff: 'JS.angDiff', damp: 'JS.damp', v3: 'JS.v3', hash: 'JS.hash_' };
const unp = (n) => { while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression?.(n)) n = n.expression; return n; };
const isFnLit = (n) => !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n)); const fnOf = (n) => { let p = n.parent; while (p && !ts.isFunctionLike(p)) p = p.parent; return p ?? null; };
const has = (n, f) => { let r = false; const v = (x) => { if (r) return; if (f(x)) { r = true; return; } if (!ts.isFunctionLike(x)) ts.forEachChild(x, v); }; ts.forEachChild(n, v); return r; };
const writes = (n, s) => { let r = false; const v = (x) => { let t = null; if (ts.isBinaryExpression(x) && x.operatorToken.kind >= K.FirstAssignment && x.operatorToken.kind <= K.LastAssignment) t = x.left; else if ((ts.isPrefixUnaryExpression(x) || ts.isPostfixUnaryExpression(x)) && (x.operator === K.PlusPlusToken || x.operator === K.MinusMinusToken)) t = x.operand; if (t && ck.getSymbolAtLocation(t) === s) r = true; ts.forEachChild(x, v); }; v(n); return r; };
const inCond = (n) => { let p = n.parent, c = n; while (ts.isParenthesizedExpression(p) || (ts.isBinaryExpression(p) && [K.AmpersandAmpersandToken, K.BarBarToken].includes(p.operatorToken.kind))) { c = p; p = p.parent; } if (ts.isPrefixUnaryExpression(p) && p.operator === K.ExclamationToken) return true; return ((ts.isIfStatement(p) || ts.isWhileStatement(p)) && p.expression === c) || (ts.isConditionalExpression(p) && p.condition === c) || (ts.isForStatement(p) && p.condition === c); };
const close = (e) => { let d = 0; for (let i = 0; i < e.length; i++) { if (e[i] === '(') d++; else if (e[i] === ')') { d--; if (!d) return i; } } return -1; }; const unw = (e) => (e.startsWith('(') && close(e) === e.length - 1 ? e.slice(1, -1) : e), wrap = (e) => (/ (and|or) |^not /.test(e) && !(e.startsWith('(') && close(e) === e.length - 1) ? `(${e})` : e);
const render = (l, d = 0) => l.map((x) => (typeof x === 'string' ? (x ? '\t'.repeat(d) + x : '') : render(x.length ? x : ['pass'], d + 1))).join('\n');
const mods = new Map(); for (const [f, n] of Object.entries(MODS)) { const m = new Mod(prog.getSourceFile(path.join(ROOT, f)), n); m.prep(); mods.set(f, m); }
fs.mkdirSync(OUT, { recursive: true }); for (const [f, m] of mods) { const s = m.file(); fs.writeFileSync(path.join(OUT, path.basename(f, '.ts') + '.gd'), s); console.log(m.name.padEnd(13), s.split('\n').length, 'lines'); }
if (problems.length) { console.log(`\n${problems.length} things to look at:`); for (const p of problems) console.log('  ' + p); process.exitCode = 1; }
