import { createEngine, buildSystemPrompt, ENGINE_NAME } from "./engine.js";
import { PROGRAMS, createCustom } from "./programs.js";
import { inspect } from "./inspector.js";
import { design, reengineer, PRESETS, REENGINEER_CHIPS } from "./designer.js";
import { PRESETS as AI_PRESETS, streamChat, replay, testConnection } from "./llm.js";
import { sfx, audio, STATIONS } from "./audio.js";

// Offline streams are paced statement by statement so every part's arrival can be seen and heard.
async function* paced(text, gap = 360) {
  for (const line of text.split("\n")) {
    if (!line) continue;
    for (let i = 0; i < line.length; i += 9) { yield line.slice(i, i + 9); await new Promise((r) => setTimeout(r, 12)); }
    yield "\n";
    await new Promise((r) => setTimeout(r, gap));
  }
}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const S = {
  engine: null,          // OpenUI engine holding the current device source
  device: null,          // last rendered device (committed tree)
  el: null,              // .device element
  parts: new Map(),      // ref -> { el, kind, sig, props }
  sockets: new Map(),    // index -> el
  chips: new Map(),      // logic ref -> chip el on the main board
  prog: null, progName: null, powered: false,
  values: {},            // port -> current control value
  switches: {},          // port -> bool
  streaming: false, exploded: false, mode: "new",
  log: [], arrivals: 0,
  rx: -10, ry: 16,
};

// ---------------------------------------------------------------------------------------------
// settings

function loadAI() { try { return JSON.parse(localStorage.getItem("gadget-ai")) || { provider: "openrouter", ...AI_PRESETS.openrouter, apiKey: "" }; } catch { return { provider: "openrouter", ...AI_PRESETS.openrouter, apiKey: "" }; } }
function saveAI(v) { try { localStorage.setItem("gadget-ai", JSON.stringify(v)); } catch {} }
const aiOn = () => { const a = loadAI(); return !!a.baseUrl && (!!a.apiKey || a.provider === "ollama"); };

function openSettings() {
  const a = loadAI(), sel = $("f-provider");
  sel.innerHTML = Object.entries(AI_PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("");
  sel.value = a.provider; $("f-base").value = a.baseUrl; $("f-model").value = a.model; $("f-key").value = a.apiKey || "";
  sel.onchange = () => { const p = AI_PRESETS[sel.value]; if (p.baseUrl) $("f-base").value = p.baseUrl; if (p.model) $("f-model").value = p.model; };
  $("test-result").textContent = ""; $("test-result").className = "fine";
  const cfg = () => ({ provider: sel.value, baseUrl: $("f-base").value.trim(), model: $("f-model").value.trim(), apiKey: $("f-key").value.trim() });
  $("f-test").onclick = async () => {
    const r = $("test-result"); r.className = "fine"; r.textContent = "Testing…";
    try { const t = await testConnection(cfg()); r.className = t.ok ? "fine ok" : "fine bad"; r.textContent = t.ok ? `Connected in ${t.ms} ms · ${cfg().model} replied "${t.text}"` : "Connected, but the model sent nothing back."; }
    catch (e) { r.className = "fine bad"; r.textContent = e.message; }
  };
  $("f-offline").onclick = () => { saveAI({ ...cfg(), apiKey: "", provider: sel.value === "ollama" ? "openrouter" : sel.value }); $("settings").close("cancel"); fine(); toast("Using the offline designer."); };
  $("settings").showModal();
  $("settings").onclose = () => {
    if ($("settings").returnValue !== "save") return;
    saveAI({ provider: sel.value, baseUrl: $("f-base").value.trim(), model: $("f-model").value.trim(), apiKey: $("f-key").value.trim() });
    fine(); toast("Designer updated.");
  };
}
function fine() {
  const a = loadAI();
  $("ai-label").textContent = aiOn() ? `AI: ${(AI_PRESETS[a.provider]?.label || "custom").split(" (")[0]} · ${a.model}` : "AI: offline · add your own";
  $("btn-ai").classList.toggle("live", aiOn());
  $("fine").textContent = aiOn() ? `Designer: ${AI_PRESETS[a.provider]?.label || "custom"} · ${a.model} · parts catalogue, prompt and parsing by ${ENGINE_NAME}`
    : `Offline designer (no key needed) · add an AI from the AI pill for any gadget you can imagine · parsing by ${ENGINE_NAME}`;
}

// ---------------------------------------------------------------------------------------------
// layout: where each part sits on the faceplate

const KIND_CELL = { Knob: [1, 150], Button: [1, 112], Switch: [1, 112], Slider: [2, 96] };

function layout(dev) {
  const W = dev.style === "slim" ? 520 : 590, P = 34, gap = 14, inner = W - 2 * P;
  const parts = Array.isArray(dev.parts) ? dev.parts : [];
  const out = [];
  let y = 62;
  // LEDs live in the header strip, right-aligned
  let lx = W - P - 26;
  parts.forEach((p, i) => { if (p.__c === "Led") { out.push({ i, p, x: lx - 4, y: 14, w: 30, h: 30 }); lx -= 40; } });
  const progX = lx; // program silk sits left of the LEDs
  for (const [i, p] of parts.entries()) {
    if (p.__c !== "Screen") continue;
    const h = p.size === "small" ? 64 : 132;
    out.push({ i, p, x: P, y, w: inner, h }); y += h + 30;
  }
  const cellW = (inner - gap * 3) / 4;
  let col = 0, rowH = 0;
  const flush = () => { if (col) { y += rowH + gap; col = 0; rowH = 0; } };
  for (const [i, p] of parts.entries()) {
    const kind = p.pending ? "pending" : p.__c;
    if (["Screen", "Led", "Speaker", "Label"].includes(kind)) continue;
    const [span, h] = KIND_CELL[kind] || [1, 112];
    if (col + span > 4) flush();
    out.push({ i, p, x: P + col * (cellW + gap), y, w: cellW * span + gap * (span - 1), h });
    col += span; rowH = Math.max(rowH, h);
  }
  flush();
  const speakers = parts.map((p, i) => [i, p]).filter(([, p]) => p.__c === "Speaker");
  const labels = parts.map((p, i) => [i, p]).filter(([, p]) => p.__c === "Label");
  if (speakers.length || labels.length) {
    const h = speakers.length ? 70 : 34;
    const labW = labels.length ? 170 : 0;
    labels.forEach(([i, p], k) => out.push({ i, p, x: P, y: y + k * 22, w: labW, h: 22 }));
    const sw = (inner - labW - (labW ? gap : 0) - gap * (speakers.length - 1)) / Math.max(1, speakers.length);
    speakers.forEach(([i, p], k) => out.push({ i, p, x: P + labW + (labW ? gap : 0) + k * (sw + gap), y, w: sw, h }));
    y += h + 8;
  }
  return { W, H: Math.max(260, y + P - 4), items: out, progX };
}

// ---------------------------------------------------------------------------------------------
// parts

const sigOf = (p) => JSON.stringify(p, (k, v) => (k.startsWith("__") ? undefined : v));

function knobAngle(p, v) { const t = (v - p.min) / Math.max(1e-9, p.max - p.min); return -135 + 270 * clamp(t, 0, 1); }
function fmtVal(p, v) {
  if (p.port === "station") return STATIONS[((Math.round(v) % STATIONS.length) + STATIONS.length) % STATIONS.length];
  const step = p.step || 1;
  return step < 1 ? v.toFixed(1) : String(Math.round(v));
}

function partHTML(p) {
  const v = S.values[p.port] ?? p.value;
  switch (p.__c) {
    case "Screen": return `<div class="lcd ${p.size === "small" ? "small" : ""} ${S.powered ? "" : "off"}"><div class="glass"><div class="main" data-out="${esc(p.port)}">--:--</div><div class="sub" data-sub="${esc(p.port)}"></div></div><div class="ghost">${esc(p.port).toUpperCase()}</div></div>${p.caption ? `<div class="caption">${esc(p.caption)}</div>` : ""}`;
    case "Knob": return `<div class="knob" data-ctl="knob"><div class="ticks"></div><div class="base"></div><div class="cap" style="--a:${knobAngle(p, v)}deg"></div></div><div class="plabel"><span>${esc(p.label)}</span> · <span class="kv">${esc(fmtVal(p, v))}</span></div>`;
    case "Slider": {
      const t = clamp((v - p.min) / Math.max(1e-9, p.max - p.min), 0, 1) * 100;
      return `<div class="slider-lbl">${esc(p.label)}</div><div class="slider-val">${esc(fmtVal(p, v))}</div><div class="slider" data-ctl="slider"><div class="groove"></div><div class="fill" style="width:${t}%"></div><div class="marks"></div><div class="cap" style="left:${t}%"></div></div>`;
    }
    case "Button": return `<button class="key k-${esc(p.color || "red")}" data-ctl="button">${esc(p.label)}</button>`;
    case "Switch": return `<div class="switch ${S.switches[p.port] ? "on" : ""}" data-ctl="switch"><div class="lever"></div><div class="onoff"><span>ON</span><span>OFF</span></div></div><div class="plabel">${esc(p.label)}</div>`;
    case "Led": return `<div class="led l-${esc(p.color || "green")}" data-out="${esc(p.port)}"></div>`;
    case "Speaker": return `<div class="speaker ${p.volume === "loud" ? "loud" : ""}" data-out="${esc(p.port)}"></div>`;
    case "Label": return `<div class="label-part">${esc(p.text)}</div>`;
    default: return `<div class="label-part">?</div>`;
  }
}

// ---------------------------------------------------------------------------------------------
// device rendering (called on every streamed statement)

function ensureDevice(dev) {
  if (S.el) return;
  const el = document.createElement("div");
  el.className = "device boot-in";
  el.innerHTML = `<div class="back"></div><div class="side t"></div><div class="side b"></div><div class="side l"></div><div class="side r"></div>
    <div class="pcb"><i style="left:22%;top:30%"></i><i style="left:58%;top:52%"></i><i style="left:40%;top:18%;width:80px;height:36px"></i></div>
    <div class="face"><div class="silk title"></div><div class="silk prog"></div>
      <span class="screw" style="left:12px;top:12px"></span><span class="screw" style="right:12px;top:12px"></span>
      <span class="screw" style="left:12px;bottom:12px"></span><span class="screw" style="right:12px;bottom:12px"></span>
      <span class="bump tl"></span><span class="bump tr"></span><span class="bump bl"></span><span class="bump br"></span></div>`;
  $("device-host").appendChild(el);
  S.el = el;
  sfx.whoosh(true);
  $("shadow").classList.add("on");
}

function renderDevice(dev) {
  if (!dev || dev.__c !== "Device") return;
  ensureDevice(dev);
  const el = S.el, face = el.querySelector(".face");
  el.classList.remove("fin-cream", "fin-steel", "fin-graphite", "fin-orange", "fin-mint", "fin-black", "rugged", "slim");
  el.classList.add(`fin-${dev.finish || "cream"}`);
  if (dev.style === "rugged" || dev.style === "slim") el.classList.add(dev.style);
  const L = layout(dev);
  Object.assign(el.style, { width: L.W + "px", height: L.H + "px", left: -L.W / 2 + "px", top: -L.H / 2 + "px" });
  el.querySelector(".silk.title").textContent = dev.title || "";
  const prog = el.querySelector(".silk.prog");
  prog.textContent = dev.program ? `PRG · ${dev.program}` : "";
  prog.style.right = L.W - L.progX + 6 + "px";
  // fit the device to the window (leave room for the header and the dock)
  S.fit = Math.min(1, (window.innerHeight - 350) / L.H, (window.innerWidth - 80) / L.W);
  if (!S.exploded) applyRig(S.fit);
  document.documentElement.style.setProperty("--sh-y", (L.H / 2) * S.fit + 30 + "px");
  document.documentElement.style.setProperty("--sh-s", L.W / 600);

  const seen = new Set(), seenSock = new Set();
  L.items.forEach((it, order) => {
    const p = it.p;
    if (p.pending || !p.__ref) {
      seenSock.add(it.i);
      let s = S.sockets.get(it.i);
      if (!s) { s = document.createElement("div"); s.className = "socket"; face.appendChild(s); S.sockets.set(it.i, s); }
      Object.assign(s.style, { left: it.x + "px", top: it.y + "px", width: it.w + "px", height: it.h + "px" });
      return;
    }
    seen.add(p.__ref);
    let rec = S.parts.get(p.__ref);
    const sig = sigOf(p);
    if (rec && rec.kind !== p.__c) { rec.el.remove(); S.parts.delete(p.__ref); rec = null; }
    if (!rec) {
      if (p.value !== undefined && S.values[p.port] === undefined) S.values[p.port] = clamp(p.value, p.min ?? -Infinity, p.max ?? Infinity);
      const pe = document.createElement("div");
      pe.className = "part arrive";
      pe.dataset.ref = p.__ref;
      pe.innerHTML = `<div class="in">${partHTML(p)}</div>`;
      face.appendChild(pe);
      rec = { el: pe, kind: p.__c, sig, props: p };
      S.parts.set(p.__ref, rec);
      const n = S.arrivals++;
      setTimeout(() => sfx.snap(n), 430);
      setTimeout(() => pe.classList.remove("arrive"), 700);
    } else if (rec.sig !== sig) {
      // re-engineered part: swap it in place
      if (p.value !== undefined && rec.props.value !== p.value) S.values[p.port] = p.value;
      rec.el.querySelector(".in").innerHTML = partHTML(p);
      rec.el.classList.remove("swap"); void rec.el.offsetWidth; rec.el.classList.add("swap");
      setTimeout(() => sfx.snap(3), 260);
      rec.sig = sig; rec.props = p;
    }
    rec.el.style.setProperty("--i", order);
    Object.assign(rec.el.style, { left: it.x + "px", top: it.y + "px", width: it.w + "px", height: it.h + "px" });
  });
  renderChips(dev);
  for (const [ref, rec] of S.parts) if (!seen.has(ref)) {
    rec.el.classList.add("depart"); S.parts.delete(ref);
    setTimeout(() => rec.el.remove(), 560);
  }
  for (const [i, s] of S.sockets) if (!seenSock.has(i)) { s.remove(); S.sockets.delete(i); }
  S.device = dev;
}

// Custom logic lives on the main board as chips; they show in the teardown, labelled with their code.
function renderChips(dev) {
  const pcb = S.el.querySelector(".pcb");
  const logic = (Array.isArray(dev.logic) ? dev.logic : []).filter((l) => l && l.__ref);
  const keep = new Set(logic.map((l) => l.__ref));
  for (const [ref, el] of S.chips) if (!keep.has(ref)) { el.remove(); S.chips.delete(ref); }
  const W = parseFloat(S.el.style.width) || 590, H = parseFloat(S.el.style.height) || 400;
  const cols = Math.max(2, Math.min(5, Math.ceil(Math.sqrt(logic.length * 1.6))));
  const cw = (W - 80) / cols, rows = Math.ceil(logic.length / cols), ch = Math.min(64, (H - 80) / Math.max(1, rows));
  pcb.classList.toggle("has-logic", logic.length > 0);
  logic.forEach((l, i) => {
    let el = S.chips.get(l.__ref);
    if (!el) { el = document.createElement("div"); el.className = "chip-ic"; pcb.appendChild(el); S.chips.set(l.__ref, el); }
    el.dataset.kind = l.__c;
    el.innerHTML = `<b>${esc(l.__c.toUpperCase())}</b><span>${esc(l.name || `${l.seconds}s`)}</span>`;
    Object.assign(el.style, { left: 40 + (i % cols) * cw + 6 + "px", top: 40 + Math.floor(i / cols) * (ch + 8) + "px", width: cw - 12 + "px", height: ch - 8 + "px" });
  });
}

function clearDevice() {
  if (S.prog?.dispose) S.prog.dispose();
  S.prog = null; S.progName = null; S.powered = false;
  if (S.el) { const old = S.el; old.style.transition = "opacity .4s, transform .4s"; old.style.opacity = "0"; setTimeout(() => old.remove(), 420); }
  S.el = null; S.parts.clear(); S.sockets.clear(); S.chips.clear(); S.values = {}; S.switches = {}; S.device = null; S.arrivals = 0;
}

// ---------------------------------------------------------------------------------------------
// power: the Inspector decides whether the device may run

function powerOn(dev, keepState) {
  const report = inspect(dev);
  if (!report.ok) return report;
  if (dev.program === "custom") {
    // re-engineering keeps what the gadget remembers (scores, totals, timers)
    const kept = keepState && S.prog?.snapshot ? S.prog.snapshot() : {};
    if (S.prog?.dispose) S.prog.dispose();
    S.prog = createCustom((dev.logic || []).filter((l) => l && !l.pending), { ...S.values, ...S.switches, ...kept });
    S.progName = "custom";
  } else if (!keepState || S.progName !== dev.program) {
    if (S.prog?.dispose) S.prog.dispose();
    S.prog = PROGRAMS[dev.program].create({ ...S.values });
    S.progName = dev.program;
  } else {
    for (const [port, v] of Object.entries(S.values)) S.prog.input(port, v);
  }
  const wasOff = !S.powered;
  S.powered = true;
  S.el.querySelectorAll(".lcd").forEach((l) => { l.classList.remove("off", "fault"); if (wasOff) { l.classList.add("booting"); setTimeout(() => l.classList.remove("booting"), 750); } });
  if (wasOff) {
    S.el.querySelectorAll(".screw").forEach((s, i) => { s.classList.remove("spin"); void s.offsetWidth; s.style.animationDelay = i * 90 + "ms"; s.classList.add("spin"); });
    setTimeout(() => sfx.boot(), 120);
    S.el.querySelectorAll(".led").forEach((l) => { l.classList.add("on"); setTimeout(() => l.classList.remove("on"), 420); });
  }
  return report;
}

function showFault(report) {
  S.powered = false;
  S.el?.querySelectorAll(".lcd").forEach((l) => { l.classList.remove("off"); l.classList.add("fault"); const m = l.querySelector(".main"); if (m) m.textContent = "FAULT"; const s = l.querySelector(".sub"); if (s) s.textContent = report.errors[0]?.slice(0, 48).toUpperCase() || ""; });
  sfx.error();
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.prog && S.powered) {
    S.prog.tick(dt);
    const o = S.prog.out();
    for (const rec of S.parts.values()) {
      const p = rec.props;
      if (p.__c === "Screen") {
        const m = rec.el.querySelector(".main"), s = rec.el.querySelector(".sub");
        const raw = o[p.port];
        const val = typeof raw === "number" ? (Number.isInteger(raw) ? String(raw) : String(Math.round(raw * 100) / 100)) : typeof raw === "boolean" ? (raw ? "ON" : "OFF") : raw ?? "";
        if (m && m.textContent !== String(val)) m.textContent = val;
        if (s) { const sub = p.port === "display" ? o.sub ?? "" : ""; if (s.textContent !== sub) s.textContent = sub; }
        rec.el.querySelector(".lcd")?.classList.toggle("flash", !!o.flash && p.port === "display");
      } else if (p.__c === "Led") rec.el.querySelector(".led")?.classList.toggle("on", !!o[p.port]);
      else if (p.__c === "Speaker") rec.el.querySelector(".speaker")?.classList.toggle("pulse", !!o[p.port] && Math.floor(now / 180) % 2 === 0);
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------------------------------------
// interactions: knobs turn, faders slide, keys press, switches flip

let drag = null;
function setControl(rec, v) {
  const p = rec.props, step = p.step || 1;
  v = clamp(Math.round((v - p.min) / step) * step + p.min, p.min, p.max);
  if (v === S.values[p.port]) return;
  S.values[p.port] = v;
  if (p.__c === "Knob") {
    rec.el.querySelector(".cap").style.setProperty("--a", knobAngle(p, v) + "deg");
    rec.el.querySelector(".kv").textContent = fmtVal(p, v);
  } else {
    const t = clamp((v - p.min) / (p.max - p.min), 0, 1) * 100;
    rec.el.querySelector(".fill").style.width = t + "%";
    rec.el.querySelector(".slider .cap").style.left = t + "%";
    rec.el.querySelector(".slider-val").textContent = fmtVal(p, v);
  }
  sfx.tick(p.__c === "Knob" ? 1 : 1.3);
  if (S.prog && S.powered) S.prog.input(p.port, v);
}

$("stage").addEventListener("pointerdown", (e) => {
  audio();
  if (S.streaming) return;
  const partEl = e.target.closest(".part");
  const ctl = e.target.closest("[data-ctl]");
  if (ctl && partEl && !S.exploded) {
    const rec = S.parts.get(partEl.dataset.ref);
    if (!rec) return;
    e.preventDefault();
    const p = rec.props, kind = ctl.dataset.ctl;
    if (kind === "button") {
      ctl.classList.add("down"); sfx.click();
      if (S.prog && S.powered) S.prog.press(p.port);
      const up = () => { ctl.classList.remove("down"); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointerup", up);
    } else if (kind === "switch") {
      const on = !S.switches[p.port]; S.switches[p.port] = on;
      ctl.classList.toggle("on", on); sfx.click();
      if (S.prog && S.powered) (S.prog.toggle ? S.prog.toggle(p.port, on) : S.prog.press(p.port));
    } else if (kind === "knob") {
      const range = (p.max - p.min) / (p.step || 1);
      drag = { type: "knob", rec, y: e.clientY, x: e.clientX, v: S.values[p.port] ?? p.value, px: clamp(220 / range, 6, 36) };
      ctl.setPointerCapture?.(e.pointerId); ctl.style.cursor = "grabbing";
    } else if (kind === "slider") {
      drag = { type: "slider", rec, ctl };
      const r = ctl.getBoundingClientRect();
      setControl(rec, p.min + clamp((e.clientX - r.left) / r.width, 0, 1) * (p.max - p.min));
    }
    return;
  }
  // otherwise: orbit the device
  drag = { type: "orbit", x: e.clientX, y: e.clientY, rx: S.rx, ry: S.ry };
  $("rig").classList.add("dragging");
});
window.addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (drag.type === "knob") {
    const d = (drag.y - e.clientY) + (e.clientX - drag.x) * 0.6;
    setControl(drag.rec, drag.v + (d / drag.px) * (drag.rec.props.step || 1));
  } else if (drag.type === "slider") {
    const r = drag.ctl.getBoundingClientRect(), p = drag.rec.props;
    setControl(drag.rec, p.min + clamp((e.clientX - r.left) / r.width, 0, 1) * (p.max - p.min));
  } else if (drag.type === "orbit") {
    S.ry = clamp(drag.ry + (e.clientX - drag.x) * 0.25, -60, 60);
    S.rx = clamp(drag.rx - (e.clientY - drag.y) * 0.2, -45, 60);
    applyRig();
  }
});
window.addEventListener("pointerup", () => {
  if (drag?.type === "orbit") $("rig").classList.remove("dragging");
  if (drag?.type === "knob") drag.rec.el.querySelector(".knob").style.cursor = "";
  drag = null;
});
$("stage").addEventListener("wheel", (e) => {
  const partEl = e.target.closest(".part"); if (!partEl || S.exploded) return;
  const rec = S.parts.get(partEl.dataset.ref); if (!rec || !["Knob", "Slider"].includes(rec.props.__c)) return;
  e.preventDefault();
  setControl(rec, (S.values[rec.props.port] ?? rec.props.value) + (e.deltaY < 0 ? 1 : -1) * (rec.props.step || 1));
}, { passive: false });
$("stage").addEventListener("dblclick", (e) => { if (!e.target.closest(".part")) { S.rx = -10; S.ry = 16; applyRig(); } });

function applyRig(zoom) {
  const r = $("rig").style;
  r.setProperty("--rx", S.rx + "deg"); r.setProperty("--ry", S.ry + "deg");
  if (zoom !== undefined) r.setProperty("--zoom", zoom);
}

// ---------------------------------------------------------------------------------------------
// streaming: build a new gadget, or re-engineer the current one

function status(html) { $("status").innerHTML = html; }

async function run(text, kind) {
  if (S.streaming || !text.trim()) return;
  audio();
  if (S.exploded) toggleTeardown();
  $("hero").classList.add("gone");
  const ai = aiOn(), a = loadAI();
  const prevEngine = S.engine, prevDevice = S.device;
  const editing = kind === "edit" && S.engine && S.device;
  if (!editing) clearDevice();
  S.recipe = editing ? [...(S.recipe || []), text.trim()] : [text.trim()];
  S.engine = createEngine(editing ? prevEngine.program : "");
  S.streaming = true;
  $("go").disabled = true;
  logCheck("info", editing ? `Re-engineering: "${text}"` : `Designing: "${text}" · ${ai ? AI_PRESETS[a.provider]?.label : "offline designer"}`);

  let stream;
  if (ai) {
    const user = editing ? `Current device source:\n${prevEngine.program}\n\nChange request: ${text}\nReply ONLY with the statements that change or are new.` : `Design a working gadget for: ${text}`;
    stream = streamChat({ ...a, system: buildSystemPrompt(), user });
  } else if (editing) {
    const r = reengineer(text, prevDevice, prevEngine.raw);
    if (!r.patch) { toast(r.note); S.engine = prevEngine; S.streaming = false; $("go").disabled = false; return; }
    stream = paced(r.patch, 420);
  } else {
    stream = paced(design(text), 340);
  }

  let frame = 0;
  const draw = () => {
    const { committed } = S.engine.roots();
    if (committed) renderDevice(committed);
    const total = Array.isArray(committed?.parts) ? committed.parts.length : 0;
    const done = Array.isArray(committed?.parts) ? committed.parts.filter((p) => p && !p.pending).length : 0;
    status(`${editing ? "Re-engineering" : "Assembling"} · <b>${done}/${total || "?"}</b> parts · OpenUI stream ${(new Blob([S.engine.source]).size / 1024).toFixed(1)} KB`);
    renderInspector(true);
  };
  try {
    for await (const chunk of stream) {
      S.engine.feed(chunk);
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
    }
  } catch (e) {
    if (ai) {
      toast(`${e.message} Using the offline designer instead.`, true);
      S.engine = createEngine(editing ? prevEngine.program : "");
      const fallback = editing ? reengineer(text, prevDevice, prevEngine.raw).patch : design(text);
      for await (const chunk of replay(fallback || "", { speed: 0.8 })) { S.engine.feed(chunk); draw(); }
    }
  }
  S.engine.end();
  draw();
  const { committed } = S.engine.roots();
  const report = committed ? powerOn(committed, editing) : { ok: false, errors: ["No device was produced."], warnings: [] };
  if (!report.ok) {
    if (editing) {
      logCheck("err", `Patch rejected: ${report.errors.join(" ")}`);
      toast(`The Inspector rejected that change: ${report.errors[0]} The previous device is restored.`, true);
      sfx.error();
      S.engine = prevEngine;
      renderDevice(prevDevice);
      powerOn(prevDevice, true);
    } else {
      showFault(report);
      logCheck("err", `Won't power on: ${report.errors.join(" ")}`);
      toast(`The Inspector found a fault: ${report.errors[0]}`, true);
    }
  } else {
    report.warnings.forEach((w) => logCheck("warn", w));
    logCheck("ok", `${editing ? "Patch applied" : "Powered on"} · ${S.device.program} · ${report.wiring.length} parts wired`);
    setMode("edit");
  }
  S.engine.errors.forEach((e) => logCheck("warn", e));
  status(S.powered ? `Ready · <b>${S.device.program}</b> program · Inspector ✓ · drag to orbit · ${S.parts.size} parts` : `Fault · see the Inspector`);
  renderInspector(false);
  S.streaming = false;
  $("go").disabled = false;
  $("btn-teardown").disabled = !S.device;
}

// ---------------------------------------------------------------------------------------------
// teardown: explode the device and label every part with the OpenUI that built it

function highlight(src) {
  return esc(src)
    .replace(/^(\w+)(\s*=)/gm, '<span class="id">$1</span>$2')
    .replace(/\b([A-Z][A-Za-z]+)\(/g, '<span class="comp">$1</span>(')
    .replace(/(&quot;.*?&quot;)/g, '<span class="str">$1</span>')
    .replace(/([(,\s])(-?\d+(\.\d+)?)(?=[,)\s\]])/g, '$1<span class="num">$2</span>');
}

function toggleTeardown() {
  if (!S.el) return;
  S.exploded = !S.exploded;
  S.el.classList.toggle("exploded", S.exploded);
  $("btn-teardown").classList.toggle("on", S.exploded);
  $("btn-teardown").textContent = S.exploded ? "⤡ Reassemble" : "⤢ Teardown";
  $("callouts").innerHTML = ""; $("callout-lines").innerHTML = "";
  if (S.exploded) {
    S.saved = { rx: S.rx, ry: S.ry };
    S.rx = 46; S.ry = -24; applyRig(0.82 * (S.fit || 1));
    sfx.whoosh(true);
    status(`Teardown · <b>${S.parts.size + S.chips.size + 1}</b> pieces · each one built by a line of OpenUI Lang`);
    setTimeout(drawCallouts, 1050);
  } else {
    S.rx = S.saved?.rx ?? -10; S.ry = S.saved?.ry ?? 16; applyRig(S.fit || 1);
    sfx.whoosh(false);
    setTimeout(() => sfx.snap(1), 700);
    status(`Ready · <b>${S.device?.program}</b> program · Inspector ✓`);
  }
}

function drawCallouts() {
  if (!S.exploded) return;
  const stage = $("stage").getBoundingClientRect();
  const devR = S.el.querySelector(".face").getBoundingClientRect();
  const cx = devR.left + devR.width / 2;
  const items = [];
  for (const [ref, rec] of S.parts) {
    const r = rec.el.getBoundingClientRect();
    items.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, line: S.engine.raw.get(ref) || ref });
  }
  for (const [ref, el] of S.chips) {
    const r = el.getBoundingClientRect();
    items.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, line: S.engine.raw.get(ref) || ref });
  }
  const rootLine = S.engine.raw.get("root");
  if (rootLine) { const r = S.el.querySelector(".back").getBoundingClientRect(); items.push({ x: r.left + r.width * 0.2, y: r.bottom - r.height * 0.15, line: rootLine }); }
  // keep the view readable: root and parts first, then logic, up to 18 labels
  const MAX = 18;
  let hidden = 0;
  if (items.length > MAX) { hidden = items.length - MAX; const rootItem = items.pop(); items.length = MAX - 1; items.push(rootItem); }
  if (hidden) status(`Teardown · <b>${S.parts.size + S.chips.size + 1}</b> pieces · ${hidden} more lines in the Inspector`);
  const left = items.filter((i) => i.x < cx).sort((a, b) => a.y - b.y);
  const right = items.filter((i) => i.x >= cx).sort((a, b) => a.y - b.y);
  const top = 96, bottom = stage.height - 190;
  const svg = [], html = [];
  const place = (list, side) => {
    const n = list.length; if (!n) return;
    list.forEach((it, k) => {
      const y = n === 1 ? (top + bottom) / 2 : top + ((bottom - top) * k) / (n - 1);
      const x = side === "l" ? 24 : stage.width - 24;
      html.push(`<div class="callout" style="top:${y - 14}px;${side === "l" ? `left:${x}px` : `right:${24}px`};animation-delay:${k * 60}ms">${highlight(it.line)}</div>`);
      const lx = side === "l" ? Math.min(404, devR.left - 30) : Math.max(stage.width - 404, devR.right + 30);
      svg.push(`<line x1="${lx}" y1="${y}" x2="${it.x}" y2="${it.y}" /><circle cx="${it.x}" cy="${it.y}" r="3.5" />`);
    });
  };
  place(left, "l"); place(right, "r");
  $("callouts").innerHTML = html.join("");
  $("callout-lines").innerHTML = svg.join("");
}

// ---------------------------------------------------------------------------------------------
// inspector panel

function renderInspector(live) {
  if (!S.engine) return;
  const src = S.engine.program + (live && S.engine.buffer.trim() ? "\n" + S.engine.buffer : "");
  const pre = $("insp-source");
  pre.innerHTML = highlight(src) + (live ? '<span class="num">▌</span>' : "");
  pre.scrollTop = pre.scrollHeight;
  $("insp-engine").textContent = `· ${ENGINE_NAME}`;
  const dev = S.device;
  if (dev && dev.program === "custom") {
    const parts = (dev.parts || []).filter((p) => p && !p.pending);
    const rows = (dev.logic || []).filter((l) => l && !l.pending).map((l) => {
      const users = parts.filter((p) => p.port === l.name).map((p) => p.__c).join(", ");
      const what = l.__c === "Var" ? `= ${JSON.stringify(l.value)}` : l.__c === "Every" ? `every ${l.seconds}s` : "";
      return `<div class="wire"><span>${esc(l.__c)} ${esc(l.name || "")} ${esc(what)}</span><b>${esc(users || (l.__c === "Every" ? "timer" : "—"))}</b></div>`;
    });
    $("insp-wiring").innerHTML = `<div class="wire"><span>program</span><b>custom · logic written in OpenUI Lang</b></div>` + rows.join("");
    return;
  }
  if (!dev || !PROGRAMS[dev.program]) { $("insp-wiring").innerHTML = ""; return; }
  const prog = PROGRAMS[dev.program], parts = (dev.parts || []).filter((p) => p && !p.pending);
  const rows = [];
  for (const dir of ["in", "out"]) for (const [port, spec] of Object.entries(prog.ports[dir])) {
    const p = parts.find((x) => x.port === port);
    rows.push(`<div class="wire ${!p && spec.required ? "missing" : ""}"><span>${dir === "in" ? "→" : "←"} ${esc(port)}${spec.required ? "*" : ""}</span><b>${p ? `${p.__c}${p.label ? ` "${esc(p.label)}"` : ""}` : spec.required ? "missing" : "—"}</b></div>`);
  }
  $("insp-wiring").innerHTML = `<div class="wire"><span>program</span><b>${esc(dev.program)} · ${esc(prog.title)}</b></div>` + rows.join("");
}
function logCheck(level, text) {
  const li = document.createElement("li"); li.className = level; li.textContent = text;
  $("insp-checks").appendChild(li); $("insp-checks").scrollTop = 1e6;
}

// ---------------------------------------------------------------------------------------------
// dock

function setMode(m) {
  S.mode = m;
  document.querySelectorAll("#mode button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  document.querySelector('#mode [data-mode="edit"]').disabled = !S.device;
  $("go").textContent = m === "edit" ? "Re-engineer" : "Build";
  $("prompt").placeholder = m === "edit" ? "Make it waterproof" : "I need a tea timer for green tea";
  const chips = m === "edit" ? REENGINEER_CHIPS.map((c) => ({ label: c, prompt: c })) : PRESETS;
  $("chips").innerHTML = chips.map((c) => `<button class="chip" data-prompt="${esc(c.prompt)}">${esc(c.label)}</button>`).join("");
}
$("chips").addEventListener("click", (e) => { const b = e.target.closest("[data-prompt]"); if (b) { $("prompt").value = b.dataset.prompt; run(b.dataset.prompt, S.mode); } });
$("mode").addEventListener("click", (e) => { const b = e.target.closest("button[data-mode]"); if (b && !b.disabled) setMode(b.dataset.mode); });
$("ask").addEventListener("submit", (e) => { e.preventDefault(); run($("prompt").value, S.mode); });
$("btn-teardown").onclick = toggleTeardown;
$("btn-inspector").onclick = () => ($("inspector").hidden = !$("inspector").hidden);
$("insp-close").onclick = () => ($("inspector").hidden = true);
$("btn-ai").onclick = openSettings;
window.addEventListener("resize", () => { if (S.device && !S.exploded) renderDevice(S.device); if (S.exploded) drawCallouts(); });

let toastT;
function toast(msg, bad) { const t = $("toast"); t.textContent = msg; t.className = "toast" + (bad ? " bad" : ""); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 4200); }

setMode("new"); fine(); applyRig(1);
logCheck("info", `Engine: ${ENGINE_NAME}. Parts catalogue: Device, Screen, Knob, Slider, Button, Switch, Led, Speaker, Label.`);
// Share links: ?make=<idea>&then=<change>&then=<change>. ?play builds a showcase gadget.
$("btn-share").onclick = async () => {
  if (!S.recipe?.length) { toast("Build a gadget first, then share it."); return; }
  const q = new URLSearchParams();
  q.set("make", S.recipe[0]);
  S.recipe.slice(1).forEach((t) => q.append("then", t));
  const url = `${location.origin}${location.pathname}?${q}`;
  try { await navigator.clipboard.writeText(url); toast("Link copied. Whoever opens it watches this gadget build itself."); }
  catch { prompt("Copy this link", url); }
};
(async () => {
  const q = new URLSearchParams(location.search);
  const make = q.get("make") || (q.has("play") ? "I need a tea timer for green tea" : "");
  if (!make) return;
  const steps = [make, ...q.getAll("then")];
  if (q.has("play") && !q.get("make")) steps.push("Make it waterproof");
  history.replaceState(null, "", location.pathname);
  const idle = () => new Promise((r) => { const t = setInterval(() => { if (!S.streaming) { clearInterval(t); r(); } }, 120); });
  await new Promise((r) => setTimeout(r, 600));
  for (const [i, t] of steps.entries()) {
    $("prompt").value = t;
    await run(t, i ? "edit" : "new"); await idle();
    if (i === 0) setMode("edit");
    await new Promise((r) => setTimeout(r, 1400));
  }
})();

// for automated demos
window.__gadget = { run, toggleTeardown, state: S, setMode };
