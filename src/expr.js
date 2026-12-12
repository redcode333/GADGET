// A tiny, safe expression language for custom gadget logic. The AI writes formulas and actions in
// it; they are parsed and evaluated here (never with eval), against the gadget's own variables
// and a whitelist of functions. No property access, no globals, no loops.
import { sfx } from "./audio.js";

const OPS = ["==", "!=", "<=", ">=", "&&", "||", "+", "-", "*", "/", "%", "^", "<", ">", "!", "?", ":", "(", ")", ",", "=", ";"];

export function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new Error(`bad number at ${i}`);
      out.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== c) { if (src[j] === "\\") j++; s += src[j++]; }
      if (j >= src.length) throw new Error("unterminated string");
      out.push({ t: "str", v: s }); i = j + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(src.slice(i));
      const w = m[0];
      out.push(w === "true" || w === "false" ? { t: "bool", v: w === "true" } : { t: "id", v: w });
      i += w.length; continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new Error(`unexpected "${c}"`);
    out.push({ t: "op", v: op }); i += op.length;
  }
  return out;
}

const BIN = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6, "^": 7 };

function parser(tokens) {
  let p = 0;
  const peek = () => tokens[p], next = () => tokens[p++];
  const isOp = (v) => peek()?.t === "op" && peek().v === v;
  const expect = (v) => { if (!isOp(v)) throw new Error(`expected "${v}"`); p++; };
  function primary() {
    const tk = next();
    if (!tk) throw new Error("unexpected end");
    if (tk.t === "num" || tk.t === "str" || tk.t === "bool") return { k: "lit", v: tk.v };
    if (tk.t === "op" && tk.v === "(") { const e = expr(); expect(")"); return e; }
    if (tk.t === "op" && (tk.v === "-" || tk.v === "!")) return { k: "un", op: tk.v, a: unary() };
    if (tk.t === "id") {
      if (isOp("(")) {
        p++; const args = [];
        if (!isOp(")")) { do { args.push(expr()); } while (isOp(",") && ++p); }
        expect(")");
        return { k: "call", f: tk.v, args };
      }
      return { k: "var", n: tk.v };
    }
    throw new Error(`unexpected "${tk.v}"`);
  }
  function unary() { return primary(); }
  function binary(minPrec) {
    let left = unary();
    for (;;) {
      const tk = peek();
      if (!tk || tk.t !== "op" || !(tk.v in BIN) || BIN[tk.v] < minPrec) break;
      p++;
      const right = binary(tk.v === "^" ? BIN[tk.v] : BIN[tk.v] + 1);
      left = { k: "bin", op: tk.v, a: left, b: right };
    }
    return left;
  }
  function expr() {
    const c = binary(1);
    if (isOp("?")) { p++; const a = expr(); expect(":"); const b = expr(); return { k: "tern", c, a, b }; }
    return c;
  }
  function statement() {
    if (peek()?.t === "id" && tokens[p + 1]?.t === "op" && tokens[p + 1].v === "=") {
      const n = next().v; p++; return { k: "set", n, e: expr() };
    }
    return { k: "do", e: expr() };
  }
  return { expr, statement, done: () => p >= tokens.length, isOp, skip: () => p++ };
}

export function parseExpr(src) {
  const ps = parser(tokenize(String(src)));
  const e = ps.expr();
  if (!ps.done()) throw new Error("unexpected trailing input");
  return e;
}

export function parseStatements(src) {
  const ps = parser(tokenize(String(src)));
  const list = [];
  while (!ps.done()) { list.push(ps.statement()); if (ps.isOp(";")) ps.skip(); else if (!ps.done()) throw new Error('expected ";" between statements'); }
  return list;
}

const pad = (n, w = 2) => String(Math.trunc(Math.abs(n))).padStart(w, "0");
export const FUNCS = {
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor, ceil: Math.ceil, abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow, log: Math.log10,
  min: Math.min, max: Math.max, clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  rand: (a = 1, b = 6) => a + Math.floor(Math.random() * (b - a + 1)),
  mmss: (s) => `${pad(Math.floor(Math.max(0, s) / 60))}:${pad(Math.max(0, s) % 60)}`,
  hms: (s) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`,
  pad: (x, w = 2) => pad(x, w),
  fixed: (x, d = 2) => Number(x).toFixed(d),
  inr: (x) => "₹" + Math.round(x).toLocaleString("en-IN"),
  money: (x, sym = "$") => sym + Number(x).toFixed(2),
  pct: (x) => `${Math.round(x)}%`,
  upper: (s) => String(s).toUpperCase(), lower: (s) => String(s).toLowerCase(), len: (s) => String(s).length,
  str: (x) => String(x), num: (x) => Number(x) || 0,
  pick: (i, ...opts) => opts[((Math.round(i) % opts.length) + opts.length) % opts.length],
  if: (c, a, b) => (c ? a : b),
  now: () => Date.now() / 1000,
  hours: () => new Date().getHours(), minutes: () => new Date().getMinutes(), seconds: () => new Date().getSeconds(),
  // local time, or another time zone given as hours from UTC (e.g. clock(9) for Tokyo)
  clock: (tz) => { const d = new Date(); const t = tz === undefined ? d : new Date(d.getTime() + d.getTimezoneOffset() * 60e3 + tz * 3600e3); return `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`; },
  // sounds (side effects; return 0)
  beep: (f = 1760) => (sfx.beep(f, 0.08), 0), ding: () => (sfx.ding(), 0), click: () => (sfx.click(), 0), block: (a = 0) => (sfx.block(!!a), 0),
};
const SOUND = new Set(["beep", "ding", "click", "block"]);

export function evaluate(node, env) {
  switch (node.k) {
    case "lit": return node.v;
    case "var": if (!(node.n in env)) throw new Error(`unknown name "${node.n}"`); return env[node.n];
    case "un": { const a = evaluate(node.a, env); return node.op === "-" ? -a : !a; }
    case "tern": return evaluate(node.c, env) ? evaluate(node.a, env) : evaluate(node.b, env);
    case "call": {
      const f = FUNCS[node.f];
      if (!f) throw new Error(`unknown function "${node.f}"`);
      return f(...node.args.map((a) => evaluate(a, env)));
    }
    case "bin": {
      if (node.op === "&&") return evaluate(node.a, env) && evaluate(node.b, env);
      if (node.op === "||") return evaluate(node.a, env) || evaluate(node.b, env);
      const a = evaluate(node.a, env), b = evaluate(node.b, env);
      switch (node.op) {
        case "+": return a + b; case "-": return a - b; case "*": return a * b;
        case "/": return b === 0 ? 0 : a / b; case "%": return b === 0 ? 0 : a % b; case "^": return a ** b;
        case "==": return a == b; case "!=": return a != b; case "<": return a < b; case ">": return a > b; case "<=": return a <= b; case ">=": return a >= b;
      }
    }
  }
  throw new Error("bad expression");
}

export function run(statements, env) {
  for (const s of statements) {
    if (s.k === "set") env[s.n] = evaluate(s.e, env);
    else evaluate(s.e, env);
  }
}

// names an expression reads (for the Inspector)
export function namesIn(node, out = new Set()) {
  if (!node) return out;
  if (node.k === "var") out.add(node.n);
  if (node.k === "call") { if (!FUNCS[node.f]) out.add(`${node.f}()`); node.args.forEach((a) => namesIn(a, out)); }
  ["a", "b", "c", "e"].forEach((k) => node[k] && namesIn(node[k], out));
  return out;
}
export { SOUND };
