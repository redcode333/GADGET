// The behaviour behind each gadget. The AI composes the device from OpenUI parts and wires each
// part to a program port by name; the program supplies the real logic. The Inspector checks the
// wiring before a device is allowed to power on.
import { sfx, STATIONS, radioPlay, radioStop, radioVolume } from "./audio.js";
import { parseExpr, parseStatements, evaluate, run } from "./expr.js";

const pad = (n) => String(Math.floor(n)).padStart(2, "0");
const mmss = (s) => `${pad(s / 60)}:${pad(s % 60)}`;
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

const IN = (kinds, required = false, hint = "") => ({ kinds, required, hint });
const OUT = (kinds, required = false, hint = "") => ({ kinds, required, hint });
const DIAL = ["Knob", "Slider"];

export const PROGRAMS = {
  timer: {
    title: "Countdown timer",
    ports: {
      in: { minutes: IN(DIAL, true, "set minutes"), start: IN(["Button"], true, "start / pause"), reset: IN(["Button"]) },
      out: { display: OUT(["Screen"], true, "mm:ss"), running: OUT(["Led"]), alarm: OUT(["Speaker"]) },
    },
    create(v) {
      let total = (v.minutes ?? 3) * 60, left = total, running = false, ringing = 0;
      return {
        input(p, x) { if (p === "minutes" && !running) { total = Math.round(x) * 60; left = total; } },
        press(p) {
          if (p === "start") { if (left <= 0) left = total; running = !running; sfx.beep(running ? 1760 : 990, 0.06); }
          if (p === "reset") { running = false; left = total; ringing = 0; }
        },
        tick(dt) {
          if (running) { left -= dt; if (left <= 0) { left = 0; running = false; ringing = 3.2; sfx.ding(); setTimeout(() => sfx.ding(), 900); setTimeout(() => sfx.ding(), 1800); } }
          if (ringing > 0) ringing -= dt;
        },
        out: () => ({ display: left <= 0 && ringing > 0 ? "DONE" : mmss(Math.ceil(left)), sub: running ? "RUNNING" : left < total && left > 0 ? "PAUSED" : "READY", running, alarm: ringing > 0, flash: ringing > 0 }),
      };
    },
  },

  pomodoro: {
    title: "Pomodoro focus timer",
    ports: {
      in: { work: IN(DIAL, true, "work minutes"), rest: IN(DIAL, false, "break minutes"), start: IN(["Button"], true) , reset: IN(["Button"]) },
      out: { display: OUT(["Screen"], true), phase: OUT(["Led"], false, "on during work"), alarm: OUT(["Speaker"]) },
    },
    create(v) {
      let work = (v.work ?? 25) * 60, rest = (v.rest ?? 5) * 60, phase = "work", left = work, running = false, rounds = 0, ring = 0;
      return {
        input(p, x) { if (running) return; if (p === "work") { work = Math.round(x) * 60; if (phase === "work") left = work; } if (p === "rest") { rest = Math.round(x) * 60; if (phase === "rest") left = rest; } },
        press(p) { if (p === "start") { running = !running; sfx.beep(running ? 1760 : 990, 0.06); } if (p === "reset") { running = false; phase = "work"; left = work; rounds = 0; } },
        tick(dt) {
          if (ring > 0) ring -= dt;
          if (!running) return;
          left -= dt;
          if (left <= 0) { if (phase === "work") rounds++; phase = phase === "work" ? "rest" : "work"; left = phase === "work" ? work : rest; ring = 1.5; sfx.ding(); }
        },
        out: () => ({ display: mmss(Math.ceil(left)), sub: `${phase === "work" ? "FOCUS" : "BREAK"} · ${rounds} DONE`, phase: phase === "work" && running, running, alarm: ring > 0 }),
      };
    },
  },

  stopwatch: {
    title: "Stopwatch with laps",
    ports: {
      in: { start: IN(["Button"], true), lap: IN(["Button"]), reset: IN(["Button"]) },
      out: { display: OUT(["Screen"], true), laps: OUT(["Screen"]), running: OUT(["Led"]) },
    },
    create() {
      let t = 0, running = false, laps = [];
      const fmt = (s) => `${pad(s / 60)}:${pad(s % 60)}.${String(Math.floor((s * 10) % 10))}`;
      return {
        input() {},
        press(p) {
          if (p === "start") { running = !running; sfx.beep(running ? 1760 : 990, 0.05); }
          if (p === "lap" && running) { laps.unshift(t); laps = laps.slice(0, 3); sfx.beep(1320, 0.04); }
          if (p === "reset") { running = false; t = 0; laps = []; }
        },
        tick(dt) { if (running) t += dt; },
        out: () => ({ display: fmt(t), sub: running ? "TIMING" : t ? "STOPPED" : "READY", laps: laps.length ? laps.map((l, i) => `L${laps.length - i} ${fmt(l)}`).join("  ") : "NO LAPS", running }),
      };
    },
  },

  splitter: {
    title: "Bill splitter",
    ports: {
      in: { amount: IN(DIAL, true, "bill amount"), people: IN(DIAL, true, "people"), tip: IN(DIAL, false, "tip %") },
      out: { display: OUT(["Screen"], true, "each person pays"), total: OUT(["Screen"], false, "bill + tip") },
    },
    create(v) {
      let amount = v.amount ?? 2400, people = v.people ?? 4, tip = v.tip ?? 0;
      return {
        input(p, x) { if (p === "amount") amount = x; if (p === "people") people = Math.max(1, Math.round(x)); if (p === "tip") tip = Math.round(x); },
        press() {}, tick() {},
        out: () => { const tot = amount * (1 + tip / 100); return { display: inr(tot / people), sub: `EACH · ${people} PEOPLE`, total: `${inr(tot)} TOTAL${tip ? ` · ${tip}% TIP` : ""}` }; },
      };
    },
  },

  metronome: {
    title: "Metronome",
    ports: {
      in: { bpm: IN(DIAL, true, "beats per minute"), start: IN(["Button", "Switch"], true), accent: IN(DIAL, false, "beats per bar") },
      out: { display: OUT(["Screen"], true), beat: OUT(["Led"]), click: OUT(["Speaker"]) },
    },
    create(v) {
      let bpm = v.bpm ?? 90, bar = v.accent ?? 4, on = false, acc = 0, n = 0, flash = 0;
      return {
        input(p, x) { if (p === "bpm") bpm = Math.round(x); if (p === "accent") bar = Math.max(1, Math.round(x)); },
        press(p) { if (p === "start") { on = !on; acc = 60 / bpm; n = 0; } },
        toggle(p, x) { if (p === "start") { on = x; acc = 60 / bpm; n = 0; } },
        tick(dt) {
          if (flash > 0) flash -= dt;
          if (!on) return;
          acc += dt;
          if (acc >= 60 / bpm) { acc -= 60 / bpm; sfx.block(n % bar === 0); n++; flash = 0.09; }
        },
        out: () => ({ display: `${bpm}`, sub: on ? `BEAT ${((n - 1 + bar) % bar) + 1}/${bar}` : "BPM", beat: flash > 0, running: on, click: flash > 0 }),
      };
    },
  },

  dice: {
    title: "Dice roller",
    ports: {
      in: { roll: IN(["Button"], true), sides: IN(DIAL, false, "sides per die"), count: IN(DIAL, false, "number of dice") },
      out: { display: OUT(["Screen"], true) , light: OUT(["Led"]) },
    },
    create(v) {
      let sides = v.sides ?? 6, count = v.count ?? 2, faces = [], shuffle = 0, acc = 0;
      const roll = () => Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
      faces = roll();
      return {
        input(p, x) { if (p === "sides") sides = Math.max(2, Math.round(x)); if (p === "count") count = Math.max(1, Math.round(x)); },
        press(p) { if (p === "roll") { shuffle = 0.7; } },
        tick(dt) {
          if (shuffle > 0) { shuffle -= dt; acc += dt; if (acc > 0.06) { acc = 0; faces = roll(); sfx.tick(1.4); } if (shuffle <= 0) { faces = roll(); sfx.beep(1568, 0.09); } }
        },
        out: () => ({ display: faces.join(" · "), sub: shuffle > 0 ? "ROLLING" : `${count}D${sides} · SUM ${faces.reduce((a, b) => a + b, 0)}`, light: shuffle > 0 }),
      };
    },
  },

  radio: {
    title: "Focus radio",
    ports: {
      in: { station: IN(["Knob"], true, `stations: ${STATIONS.join(", ")}`), volume: IN(DIAL), power: IN(["Switch", "Button"], true) },
      out: { display: OUT(["Screen"], true), playing: OUT(["Led"]), sound: OUT(["Speaker"]) },
    },
    create(v) {
      let st = Math.round(v.station ?? 0) % STATIONS.length, vol = (v.volume ?? 6) / 10, on = false;
      const apply = () => { if (on) radioPlay(STATIONS[st], vol * 0.8); else radioStop(); };
      return {
        input(p, x) {
          if (p === "station") { const n = ((Math.round(x) % STATIONS.length) + STATIONS.length) % STATIONS.length; if (n !== st) { st = n; if (on) apply(); } }
          if (p === "volume") { vol = Math.max(0, Math.min(1, x / 10)); radioVolume(vol * 0.8); }
        },
        press(p) { if (p === "power") { on = !on; apply(); } },
        toggle(p, x) { if (p === "power") { on = x; apply(); } },
        tick() {},
        out: () => ({ display: on ? STATIONS[st] : "OFF", sub: on ? `${(88 + st * 4.2).toFixed(1)} FM · VOL ${Math.round(vol * 10)}` : "FOCUS RADIO", playing: on, sound: on }),
        dispose() { radioStop(); },
      };
    },
  },

  counter: {
    title: "Tally counter",
    ports: {
      in: { plus: IN(["Button"], true), minus: IN(["Button"]), reset: IN(["Button"]), goal: IN(DIAL, false, "target") },
      out: { display: OUT(["Screen"], true), reached: OUT(["Led"], false, "on at goal") },
    },
    create(v) {
      let n = 0, goal = v.goal ?? 10;
      return {
        input(p, x) { if (p === "goal") goal = Math.round(x); },
        press(p) {
          if (p === "plus") { n++; if (n === goal) sfx.ding(0.25); }
          if (p === "minus") n = Math.max(0, n - 1);
          if (p === "reset") n = 0;
        },
        tick() {},
        out: () => ({ display: String(n).padStart(3, "0"), sub: `GOAL ${goal}`, reached: n >= goal }),
      };
    },
  },
};

export const PROGRAM_NAMES = Object.keys(PROGRAMS);

// The custom program: behaviour written by the AI in OpenUI Lang (Var / Formula / Handler / Every),
// evaluated by the sandboxed expression language in expr.js.
export function createCustom(logic, values) {
  const env = {};
  const formulas = [], actions = {}, timers = [];
  for (const l of logic) {
    if (l.__c === "Var") env[l.name] = l.value;
    else if (l.__c === "Formula") formulas.push({ name: l.name, e: parseExpr(l.expr) });
    else if (l.__c === "Handler") actions[l.name] = parseStatements(l.run);
    else if (l.__c === "Every") timers.push({ s: Math.max(0.05, Number(l.seconds) || 1), run: parseStatements(l.run), when: l.when ? parseExpr(l.when) : null, acc: 0 });
  }
  for (const [k, v] of Object.entries(values || {})) if (k in env) env[k] = v;
  const safe = (fn) => { try { fn(); } catch (e) { /* a bad statement must never crash the device */ } };
  const computed = () => { const o = { ...env }; for (const f of formulas) { try { o[f.name] = evaluate(f.e, o); } catch { o[f.name] = "ERR"; } } return o; };
  let last = computed();
  return {
    input(p, x) { if (p in env) env[p] = x; },
    toggle(p, x) { if (p in env) env[p] = x; else if (actions[p]) safe(() => run(actions[p], env)); },
    press(p) { if (actions[p]) safe(() => run(actions[p], env)); else if (typeof env[p] === "boolean") env[p] = !env[p]; },
    tick(dt) {
      for (const t of timers) {
        t.acc += dt;
        while (t.acc >= t.s) { t.acc -= t.s; safe(() => { if (!t.when || evaluate(t.when, computed())) run(t.run, env); }); }
      }
      last = computed();
    },
    out: () => last,
    snapshot: () => ({ ...env }),
  };
}

// One-line summary of every program's ports, for the AI's instructions.
export function programsDoc() {
  return Object.entries(PROGRAMS).map(([name, p]) => {
    const ins = Object.entries(p.ports.in).map(([k, v]) => `${k}${v.required ? "*" : ""} (${v.kinds.join("/")}${v.hint ? `: ${v.hint}` : ""})`).join(", ");
    const outs = Object.entries(p.ports.out).map(([k, v]) => `${k}${v.required ? "*" : ""} (${v.kinds.join("/")}${v.hint ? `: ${v.hint}` : ""})`).join(", ");
    return `- "${name}" (${p.title}). Inputs: ${ins}. Outputs: ${outs}.`;
  }).join("\n");
}
