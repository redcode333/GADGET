// The Inspector: a deterministic check that a device can actually work before it powers on.
// A re-engineering patch that would break the device is rejected and the previous device stays.
import { PROGRAMS } from "./programs.js";
import { parseExpr, parseStatements, namesIn } from "./expr.js";

const PART_KINDS = ["Screen", "Knob", "Slider", "Button", "Switch", "Led", "Speaker", "Label"];

export function inspect(device) {
  const report = { ok: true, errors: [], warnings: [], wiring: [] };
  const fail = (m) => { report.ok = false; report.errors.push(m); };
  if (!device || device.__c !== "Device") { fail("No Device at the root."); return report; }
  if (device.program === "custom") return inspectCustom(device, report, fail);
  const prog = PROGRAMS[device.program];
  if (!prog) { fail(`Unknown program "${device.program}".`); return report; }
  const parts = (Array.isArray(device.parts) ? device.parts : []).filter((p) => p && !p.pending);
  const used = new Map();
  for (const p of parts) {
    if (!PART_KINDS.includes(p.__c)) { report.warnings.push(`Unknown part ${p.__c} ignored.`); continue; }
    if (p.__c === "Label") continue;
    const dir = ["Screen", "Led", "Speaker"].includes(p.__c) ? "out" : "in";
    const port = prog.ports[dir][p.port];
    if (!port) { report.warnings.push(`${p.__c} "${p.label || p.port}" is wired to "${p.port}", which ${device.program} doesn't have. It will sit idle.`); continue; }
    if (!port.kinds.includes(p.__c)) { fail(`${p.__c} can't drive "${p.port}" (needs ${port.kinds.join(" or ")}).`); continue; }
    if (dir === "in" && used.has(p.port)) { fail(`Two parts fight over "${p.port}".`); continue; }
    if (["Knob", "Slider"].includes(p.__c)) {
      if (!(p.max > p.min)) fail(`${p.__c} "${p.label}" has an empty range (${p.min}–${p.max}).`);
      else if (p.value < p.min || p.value > p.max) report.warnings.push(`${p.__c} "${p.label}" starts outside its range; clamped.`);
    }
    used.set(p.port, p);
    report.wiring.push({ port: p.port, part: p.__c, ref: p.__ref, dir });
  }
  for (const [dir, ports] of Object.entries(prog.ports)) {
    for (const [name, spec] of Object.entries(ports)) {
      if (spec.required && !parts.some((p) => p.port === name && spec.kinds.includes(p.__c))) fail(`Missing a ${spec.kinds.join("/")} for required ${dir === "in" ? "input" : "output"} "${name}".`);
    }
  }
  if (parts.length > 12) report.warnings.push("More than 12 parts; the faceplate gets crowded.");
  return report;
}

// Custom logic: every name must exist, every expression must parse, and every control must do something.
function inspectCustom(device, report, fail) {
  const logic = (Array.isArray(device.logic) ? device.logic : []).filter((l) => l && !l.pending);
  const parts = (Array.isArray(device.parts) ? device.parts : []).filter((p) => p && !p.pending);
  if (!logic.length) { fail("A custom gadget needs logic: at least one Var, Formula or Handler."); return report; }
  const vars = new Map(), formulas = new Map(), actions = new Map();
  for (const l of logic) {
    const bucket = { Var: vars, Formula: formulas, Handler: actions }[l.__c];
    if (!bucket) continue;
    if (vars.has(l.name) || formulas.has(l.name) || actions.has(l.name)) fail(`"${l.name}" is defined twice.`);
    bucket.set(l.name, l);
  }
  const known = new Set([...vars.keys(), ...formulas.keys()]);
  const check = (label, src, parse) => {
    try {
      const nodes = parse(src);
      for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
        for (const n of namesIn(node.e || node)) {
          if (n.endsWith("()")) fail(`${label} calls an unknown function ${n}.`);
          else if (!known.has(n)) fail(`${label} uses "${n}", which isn't a Var or Formula.`);
        }
        if (node.k === "set" && !vars.has(node.n)) fail(`${label} assigns to "${node.n}", which isn't a Var.`);
      }
    } catch (e) { fail(`${label} doesn't parse: ${e.message}.`); }
  };
  for (const [n, f] of formulas) check(`Formula "${n}"`, f.expr, parseExpr);
  for (const [n, a] of actions) check(`Handler "${n}"`, a.run, parseStatements);
  for (const l of logic) if (l.__c === "Every") {
    if (!(Number(l.seconds) > 0)) fail("An Every timer needs seconds above 0.");
    check("Every timer", l.run, parseStatements);
    if (l.when) check("Every condition", l.when, parseExpr);
  }
  let screens = 0;
  for (const p of parts) {
    if (p.__c === "Label") continue;
    const name = p.port;
    if (p.__c === "Screen" || p.__c === "Led" || p.__c === "Speaker") {
      if (p.__c === "Screen") screens++;
      if (!known.has(name)) fail(`${p.__c} shows "${name}", which isn't a Var or Formula.`);
      else report.wiring.push({ port: name, part: p.__c, ref: p.__ref, dir: "out" });
    } else if (p.__c === "Button") {
      if (!actions.has(name) && !(vars.has(name) && typeof vars.get(name).value === "boolean")) fail(`Button "${p.label}" does nothing: no Handler named "${name}".`);
      else report.wiring.push({ port: name, part: p.__c, ref: p.__ref, dir: "in" });
    } else if (["Knob", "Slider", "Switch"].includes(p.__c)) {
      if (!vars.has(name) && !(p.__c === "Switch" && actions.has(name))) fail(`${p.__c} "${p.label}" controls "${name}", which isn't a Var.`);
      else report.wiring.push({ port: name, part: p.__c, ref: p.__ref, dir: "in" });
      if (p.__c !== "Switch" && !(p.max > p.min)) fail(`${p.__c} "${p.label}" has an empty range.`);
    }
  }
  if (!screens) fail("A custom gadget needs at least one Screen.");
  return report;
}
