// GADGET's OpenUI engine. @openuidev/lang-core defines the parts catalogue, generates the system
// prompt from it, and parses the model's streamed OpenUI Lang into an element tree.
import { defineComponent, createLibrary, createParser, createStreamingParser, generateSystemPrompt } from "@openuidev/lang-core";
import { z } from "zod";
import { PROGRAM_NAMES } from "./programs.js";
import { gadgetRules } from "./rules.js";

export const ENGINE_NAME = "@openuidev/lang-core";

const COLORS = ["red", "orange", "yellow", "green", "blue", "cream", "black", "white"];

const Screen = defineComponent({
  name: "Screen",
  description: "An LCD. port = a program output to show (usually \"display\"). size big or small. caption = tiny printed label under it.",
  props: z.object({ port: z.string(), size: z.enum(["big", "small"]).optional(), caption: z.string().optional() }),
  component: null,
});
const Knob = defineComponent({
  name: "Knob",
  description: "A rotary knob with detents. port = program input. label printed under it. min, max, value (start), step.",
  props: z.object({ port: z.string(), label: z.string(), min: z.number(), max: z.number(), value: z.number(), step: z.number().optional() }),
  component: null,
});
const Slider = defineComponent({
  name: "Slider",
  description: "A linear fader. port = program input. label printed beside it. min, max, value, step.",
  props: z.object({ port: z.string(), label: z.string(), min: z.number(), max: z.number(), value: z.number(), step: z.number().optional() }),
  component: null,
});
const Button = defineComponent({
  name: "Button",
  description: "A chunky push button. port = program input that receives a press. label printed on the key. color.",
  props: z.object({ port: z.string(), label: z.string(), color: z.enum(COLORS).optional() }),
  component: null,
});
const Switch = defineComponent({
  name: "Switch",
  description: "A toggle switch. port = program input that receives on/off. label printed beside it.",
  props: z.object({ port: z.string(), label: z.string() }),
  component: null,
});
const Led = defineComponent({
  name: "Led",
  description: "An indicator light. port = program output that turns it on. color.",
  props: z.object({ port: z.string(), color: z.enum(COLORS).optional() }),
  component: null,
});
const Speaker = defineComponent({
  name: "Speaker",
  description: "A speaker grille. port = program output that makes sound (alarm, click, sound). volume quiet or loud.",
  props: z.object({ port: z.string(), volume: z.enum(["quiet", "loud"]).optional() }),
  component: null,
});
const Label = defineComponent({
  name: "Label",
  description: "Printed text on the faceplate: a model number, a slogan, or an instruction.",
  props: z.object({ text: z.string() }),
  component: null,
});
// Custom logic: lets the AI build any tool, not just the built-in programs.
const Var = defineComponent({
  name: "Var",
  description: "A variable the gadget remembers. Knobs, sliders and switches whose port is this name set it; screens and LEDs can show it.",
  props: z.object({ name: z.string(), value: z.union([z.number(), z.string(), z.boolean()]) }),
  component: null,
});
const Formula = defineComponent({
  name: "Formula",
  description: "A value computed from variables with an expression, recalculated continuously. Screens show it by name.",
  props: z.object({ name: z.string(), expr: z.string() }),
  component: null,
});
const Handler = defineComponent({
  name: "Handler",
  description: "What a button does: statements like \"count = count + 1; beep()\". A Button whose port is this name runs it.",
  props: z.object({ name: z.string(), run: z.string() }),
  component: null,
});
const Every = defineComponent({
  name: "Every",
  description: "Runs statements on a timer, every N seconds, optionally only when a condition is true.",
  props: z.object({ seconds: z.number(), run: z.string(), when: z.string().optional() }),
  component: null,
});
const LOGIC = z.union([Var.ref, Formula.ref, Handler.ref, Every.ref]);
const PART = z.union([Screen.ref, Knob.ref, Slider.ref, Button.ref, Switch.ref, Led.ref, Speaker.ref, Label.ref]);
const Device = defineComponent({
  name: "Device",
  description: "Root. A physical gadget: title printed on it, a body finish, the program that drives it, its parts in layout order, and a build style.",
  props: z.object({
    title: z.string(),
    finish: z.enum(["cream", "steel", "graphite", "orange", "mint", "black"]),
    program: z.enum([...PROGRAM_NAMES, "custom"]),
    parts: z.array(PART),
    style: z.enum(["standard", "rugged", "slim"]).optional(),
    logic: z.array(LOGIC).optional(),
  }),
  component: null,
});

export const library = createLibrary({ components: [Device, Screen, Knob, Slider, Button, Switch, Led, Speaker, Label, Var, Formula, Handler, Every], root: "Device" });
const schema = library.toJSONSchema();

export function buildSystemPrompt() {
  let official = "";
  try { official = generateSystemPrompt({ library, promptOptions: { preamble: "" } }); }
  catch { try { official = library.prompt(); } catch { official = ""; } }
  return `${official}\n\n${gadgetRules()}`;
}

// lang-core ElementNode { type: "element", statementId, typeName, props, partial } -> plain objects.
// References that have not streamed yet arrive as null.
function toProps(node) {
  if (Array.isArray(node)) return node.map(toProps);
  if (node === null || node === undefined) return { pending: true };
  if (typeof node !== "object") return node;
  if (node.type === "element") {
    const out = { __c: node.typeName };
    if (node.statementId) out.__ref = node.statementId;
    if (node.partial) out.__partial = true;
    for (const [k, v] of Object.entries(node.props || {})) out[k] = toProps(v);
    return out;
  }
  return node;
}

// lang-core drops references that have not streamed yet from an array. The root line still names every
// part in order (Device(title, finish, program, [parts], style, [logic])), so each unresolved name
// becomes a pending placeholder, as the UI expects while a gadget is being built.
function padParts(dev, rootLine) {
  const decl = /^root\s*=\s*Device\([^[]*\[([^\]]*)\]/m.exec(rootLine || "");
  if (!dev || !decl) return dev;
  const refs = decl[1].split(",").map((s) => s.trim()).filter(Boolean);
  const have = Array.isArray(dev.parts) ? dev.parts : [];
  dev.parts = refs.map((r) => have.find((p) => p && p.__ref === r) || { pending: true });
  return dev;
}

// Only OpenUI Lang statements reach the parser: fences and chatty lines are dropped, and a statement a
// model wraps across lines is held until its brackets balance outside strings.
const isStatement = (line) => /^[A-Za-z_$][\w$]*\s*=/.test(line.trim());
function depth(text) {
  let d = 0, q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") d--;
  }
  return { d, open: q !== null };
}

// base: source of the current device. A patch stream only sends changed statements; the last
// definition of a name wins, so base + patch re-parses into the re-engineered device.
export function createEngine(base = "") {
  const streaming = createStreamingParser(schema, "Device");
  const oneShot = createParser(schema, "Device");
  let source = "", buffer = "", clean = base ? base.trimEnd() + "\n" : "", held = "";
  let meta = { errors: [] };
  const raw = new Map();
  const dropped = [];
  const patched = [];
  for (const line of clean.split("\n")) { const m = /^([A-Za-z_$][\w$]*)\s*=/.exec(line); if (m) raw.set(m[1], line); }

  const commit = (stmt) => {
    clean += stmt + "\n";
    const name = /^([A-Za-z_$][\w$]*)/.exec(stmt)[1];
    raw.set(name, stmt);
    patched.push(name);
  };
  const commitLines = () => {
    let i;
    while ((i = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (!line) continue;
      if (held) { held += " " + line; const b = depth(held); if (b.d <= 0 && !b.open) { commit(held); held = ""; } continue; }
      if (!isStatement(line)) { if (!line.startsWith("```")) dropped.push(line); continue; }
      const b = depth(line);
      if (b.d > 0 || b.open) held = line; else commit(line);
    }
  };
  const partialLine = () => { const tail = (held ? held + " " : "") + buffer.trim(); return isStatement(tail) ? tail : ""; };
  streaming.set(clean, false);

  return {
    feed(chunk) { source += chunk; buffer += chunk; commitLines(); streaming.set(clean + partialLine(), false); },
    end() { if (buffer.trim()) { buffer += "\n"; commitLines(); } if (held) { commit(held); held = ""; } streaming.set(clean, true); },
    get source() { return source; },
    get program() { return [...raw.values()].join("\n"); }, // the full, current device source
    get buffer() { return buffer; },
    get patched() { return patched; },
    get errors() {
      return [...dropped.map((l) => `Not OpenUI Lang, ignored: ${l}`),
        ...(meta.errors || []).map((e) => `${e.code} in ${e.component}${e.path ? ` (${e.path})` : ""}: ${e.message}`)];
    },
    get count() { return raw.size; },
    get raw() { return raw; },
    roots() {
      const shown = streaming.getResult();
      const committed = clean ? oneShot.parse(clean) : { root: null, meta: {} };
      meta = committed.meta || meta;
      const rootLine = raw.get("root");
      return { committed: padParts(committed.root ? toProps(committed.root) : null, rootLine), shown: padParts(shown.root ? toProps(shown.root) : null, rootLine) };
    },
  };
}
