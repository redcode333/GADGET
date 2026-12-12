// Offline designer: writes real OpenUI Lang for a gadget from the request, with no API key.
// Its output streams through the same lang-core parser, Inspector and renderer as the AI's.

const q = (s) => JSON.stringify(String(s));
const nums = (t) => (t.match(/\d+(\.\d+)?/g) || []).map(Number);

const MODEL = () => `${["GX", "TK", "OP", "HZ", "MK"][Math.floor(Math.random() * 5)]}-${String(Math.floor(10 + Math.random() * 89))}`;

export const PRESETS = [
  { id: "tea", label: "Tea timer", prompt: "I need a tea timer for green tea" },
  { id: "split", label: "Split a bill", prompt: "Split a ₹2400 dinner bill between 4 friends" },
  { id: "radio", label: "Focus radio", prompt: "Focus radio with rain sounds for studying" },
  { id: "pomo", label: "Pomodoro", prompt: "Pomodoro timer for my assignment" },
  { id: "metro", label: "Metronome", prompt: "Metronome for guitar practice at 90 bpm" },
  { id: "dice", label: "Dice", prompt: "Roll two dice for a board game" },
  { id: "count", label: "Push-up counter", prompt: "Count my push-ups, goal 20" },
  { id: "watch", label: "Stopwatch", prompt: "Stopwatch with laps for my run" },
  { id: "calc", label: "Calculator", prompt: "A pocket calculator" },
  { id: "bmi", label: "BMI meter", prompt: "BMI calculator for 70 kg and 170 cm" },
  { id: "clock", label: "World clock", prompt: "World clock for my friends abroad" },
  { id: "emi", label: "Loan EMI", prompt: "EMI calculator for a ₹15 lakh loan" },
];

function pickProgram(t) {
  const s = t.toLowerCase();
  if (/split|bill|share|dinner|divide|each pay/.test(s)) return "splitter";
  if (/pomodoro|focus timer|study timer|assignment|deep work/.test(s)) return "pomodoro";
  if (/radio|rain|ocean|noise|ambient|music|sound|lofi|fire|calm/.test(s)) return "radio";
  if (/metronome|bpm|tempo|beat|practice/.test(s)) return "metronome";
  if (/dice|die|roll|board game|random number/.test(s)) return "dice";
  if (/count|tally|push.?up|reps|clicker|people in/.test(s)) return "counter";
  if (/stopwatch|lap|run|race|time how long/.test(s)) return "stopwatch";
  return "timer";
}

function titleFrom(t, fallback) {
  const s = t.toLowerCase();
  const map = [[/tea/, "Tea Timer"], [/egg/, "Egg Timer"], [/pasta|noodle/, "Pasta Timer"], [/rice/, "Rice Timer"], [/push.?up/, "Rep Counter"],
    [/guitar/, "Guitar Metronome"], [/piano/, "Piano Metronome"], [/rain/, "Rain Radio"], [/run/, "Run Watch"], [/board game/, "Game Dice"], [/dinner|bill/, "Bill Splitter"]];
  for (const [re, name] of map) if (re.test(s)) return name;
  return fallback;
}

// Offline custom gadgets: these use the "custom" program, so their behaviour is written in OpenUI
// Lang logic (Var / Formula / Handler / Every), exactly like an AI would write it for any tool.
function customDesign(t) {
  const s = t.toLowerCase();
  const n = nums(t);
  const out = (title, finish, parts, logic, lines, style = "standard") =>
    [`root = Device(${q(title)}, ${q(finish)}, "custom", [${parts.join(", ")}], ${q(style)}, [${logic.join(", ")}])`, ...lines, `tag = Label(${q(MODEL())})`].join("\n") + "\n";
  if (/bmi|body mass/.test(s)) {
    const w = n.find((x) => x >= 30 && x <= 200) || 70, h = n.find((x) => x >= 120 && x <= 230) || 170;
    return out("BMI Meter", "mint", ["lcd", "cat", "w", "h", "tag"], ["wt", "ht", "bmi", "st"], [
      `wt = Var("weight", ${w})`, `ht = Var("height", ${h})`,
      `bmi = Formula("bmi", "round(weight / pow(height / 100, 2), 1)")`,
      `st = Formula("status", "bmi < 18.5 ? 'UNDERWEIGHT' : bmi < 25 ? 'HEALTHY' : bmi < 30 ? 'OVERWEIGHT' : 'HIGH'")`,
      `lcd = Screen("bmi", "big", "BODY MASS INDEX")`, `cat = Screen("status", "small", "CATEGORY")`,
      `w = Slider("weight", "WEIGHT KG", 30, 150, ${w}, 1)`, `h = Slider("height", "HEIGHT CM", 120, 210, ${h}, 1)`]);
  }
  if (/celsius|fahrenheit|temperature|convert.*temp/.test(s)) {
    return out("Temp Converter", "cream", ["lcd", "cs", "c", "led", "tag"], ["vc", "ff", "hot"], [
      `vc = Var("c", ${n[0] ?? 25})`, `ff = Formula("f", "round(c * 9 / 5 + 32, 1)")`, `hot = Formula("hot", "c >= 30")`,
      `lcd = Screen("f", "big", "FAHRENHEIT")`, `cs = Screen("c", "small", "CELSIUS")`,
      `c = Slider("c", "CELSIUS", -20, 50, ${clampN(n[0] ?? 25, -20, 50)}, 1)`, `led = Led("hot", "red")`]);
  }
  if (/km|kilomet|mile/.test(s)) {
    return out("Distance Converter", "steel", ["lcd", "ks", "k", "tag"], ["vk", "mi"], [
      `vk = Var("km", ${n[0] ?? 10})`, `mi = Formula("miles", "fixed(km * 0.621371, 2) + ' MI'")`,
      `lcd = Screen("miles", "big", "MILES")`, `ks = Screen("km", "small", "KILOMETRES")`, `k = Slider("km", "KM", 0, 100, ${clampN(n[0] ?? 10, 0, 100)}, 1)`]);
  }
  if (/world clock|time zone|timezone|what time|clock/.test(s)) {
    return out("World Clock", "black", ["lcd", "city", "mine", "dial", "tag"], ["vcity", "tname", "ttime", "local"], [
      `vcity = Var("city", 0)`,
      `tname = Formula("name", "pick(city, 'LONDON', 'NEW YORK', 'TOKYO', 'DUBAI', 'SYDNEY', 'SAN FRANCISCO')")`,
      `ttime = Formula("time", "pick(city, clock(0), clock(-5), clock(9), clock(4), clock(11), clock(-8))")`,
      `local = Formula("local", "'YOU ' + clock()")`,
      `lcd = Screen("time", "big", "WORLD CLOCK")`, `city = Screen("name", "small", "CITY")`, `mine = Screen("local", "small", "LOCAL")`,
      `dial = Knob("city", "CITY", 0, 5, 0, 1)`], "slim");
  }
  if (/emi|loan|mortgage|interest/.test(s)) {
    const P = n.find((x) => x >= 10000) || 1500000;
    const r = "rate / 1200", m = "years * 12";
    return out("Loan EMI", "orange", ["lcd", "tot", "p", "r", "y", "tag"], ["vp", "vr", "vy", "emi", "pay", "total"], [
      `vp = Var("principal", ${P})`, `vr = Var("rate", 9)`, `vy = Var("years", 15)`,
      `emi = Formula("emi", ${q(`principal * (${r}) * pow(1 + ${r}, ${m}) / (pow(1 + ${r}, ${m}) - 1)`)})`,
      `pay = Formula("pay", "inr(emi) + ' / MO'")`, `total = Formula("total", "inr(emi * years * 12) + ' TOTAL'")`,
      `lcd = Screen("pay", "big", "MONTHLY EMI")`, `tot = Screen("total", "small", "YOU PAY OVERALL")`,
      `p = Slider("principal", "LOAN ₹", 100000, 10000000, ${clampN(P, 100000, 10000000)}, 50000)`, `r = Knob("rate", "RATE %", 5, 16, 9, 0.5)`, `y = Knob("years", "YEARS", 1, 30, 15, 1)`]);
  }
  if (/calculat|\bcalc\b|add up|arithmetic/.test(s)) {
    const keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "C", "0", "=", "+"];
    const id = (k) => ({ "÷": "div", "×": "mul", "−": "sub", "+": "add", "=": "eq", C: "clr" }[k] || `d${k}`);
    const apply = "acc = op == '-' ? acc - cur : op == '*' ? acc * cur : op == '/' ? acc / cur : acc + cur";
    const acts = keys.map((k) => {
      const a = id(k);
      if (/^\d$/.test(k)) return `${a}a = Handler(${q(a)}, ${q(`cur = cur * 10 + ${k}; show = cur; click()`)})`;
      if (k === "C") return `${a}a = Handler("clr", "acc = 0; cur = 0; op = ''; show = 0; beep(880)")`;
      if (k === "=") return `${a}a = Handler("eq", ${q(`${apply}; show = round(acc, 6); cur = 0; op = ''; beep(1320)`)})`;
      const op = { "÷": "/", "×": "*", "−": "-", "+": "+" }[k];
      return `${a}a = Handler(${q(a)}, ${q(`${apply}; cur = 0; op = '${op}'; show = round(acc, 6); click()`)})`;
    });
    const btns = keys.map((k) => `${id(k)}k = Button(${q(id(k))}, ${q(k)}, ${q(/^\d$/.test(k) ? "cream" : k === "=" ? "orange" : k === "C" ? "red" : "black")})`);
    return out("Pocket Calculator", "graphite", ["lcd", ...keys.map((k) => `${id(k)}k`), "tag"],
      ["va", "vc", "vo", "vs", ...keys.map((k) => `${id(k)}a`)],
      [`va = Var("acc", 0)`, `vc = Var("cur", 0)`, `vo = Var("op", "")`, `vs = Var("show", 0)`, ...acts, `lcd = Screen("show", "big", "CALCULATOR")`, ...btns]);
  }
  return null;
}
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));

export function design(prompt) {
  const t = prompt || "";
  const custom = customDesign(t);
  if (custom) return custom;
  const program = pickProgram(t);
  const n = nums(t);
  const title = titleFrom(t, { timer: "Kitchen Timer", pomodoro: "Focus Timer", radio: "Focus Radio", metronome: "Metronome", dice: "Dice Box", counter: "Tally Counter", stopwatch: "Stopwatch", splitter: "Bill Splitter" }[program]);
  const L = [];
  const parts = [];
  const add = (name, expr) => { parts.push(name); L.push(`${name} = ${expr}`); };
  let finish = "cream", style = "standard";

  if (program === "timer") {
    const mins = Math.min(60, n.find((x) => x >= 1 && x <= 60) || (/tea/i.test(t) ? 3 : /egg/i.test(t) ? 7 : /pasta/i.test(t) ? 9 : 5));
    finish = /tea/i.test(t) ? "mint" : "cream";
    add("lcd", `Screen("display", "big", ${q(`${title.toUpperCase()} · ${mins} MIN`)})`);
    add("mins", `Knob("minutes", "MIN", 1, ${Math.max(10, mins + 5)}, ${mins}, 1)`);
    add("go", `Button("start", "START", "red")`);
    add("rst", `Button("reset", "RESET", "cream")`);
    add("led", `Led("running", "green")`);
    add("spk", `Speaker("alarm", "loud")`);
  } else if (program === "pomodoro") {
    finish = "orange";
    const work = n.find((x) => x >= 10 && x <= 90) || 25;
    add("lcd", `Screen("display", "big", ${q(`WORK ${work} · BREAK 5`)})`);
    add("work", `Knob("work", "WORK", 5, 60, ${work}, 5)`);
    add("rest", `Knob("rest", "BREAK", 1, 20, 5, 1)`);
    add("go", `Button("start", "FOCUS", "black")`);
    add("rst", `Button("reset", "RESET", "cream")`);
    add("led", `Led("phase", "red")`);
    add("spk", `Speaker("alarm", "loud")`);
  } else if (program === "radio") {
    finish = "graphite";
    const st = /ocean|sea|wave/i.test(t) ? 1 : /brown|noise/i.test(t) ? 2 : /lofi|music|chill/i.test(t) ? 3 : /fire|cozy/i.test(t) ? 4 : 0;
    add("lcd", `Screen("display", "big", "TUNE · RAIN OCEAN BROWN LOFI FIRE")`);
    add("tune", `Knob("station", "TUNE", 0, 4, ${st}, 1)`);
    add("vol", `Knob("volume", "VOL", 0, 10, 6, 1)`);
    add("pwr", `Switch("power", "POWER")`);
    add("led", `Led("playing", "orange")`);
    add("spk", `Speaker("sound", "loud")`);
  } else if (program === "metronome") {
    finish = "black";
    const bpm = n.find((x) => x >= 30 && x <= 240) || 90;
    add("lcd", `Screen("display", "big", "BEATS PER MINUTE")`);
    add("bpm", `Slider("bpm", "TEMPO", 40, 220, ${bpm}, 1)`);
    add("bar", `Knob("accent", "BAR", 1, 7, 4, 1)`);
    add("go", `Button("start", "PLAY", "orange")`);
    add("led", `Led("beat", "red")`);
    add("spk", `Speaker("click", "loud")`);
  } else if (program === "dice") {
    finish = "steel";
    const count = /two|2/i.test(t) ? 2 : /three|3/i.test(t) ? 3 : /one|single/i.test(t) ? 1 : 2;
    add("lcd", `Screen("display", "big", ${q(`${count}D6 · PRESS ROLL`)})`);
    add("cnt", `Knob("count", "DICE", 1, 5, ${count}, 1)`);
    add("sides", `Knob("sides", "SIDES", 4, 20, 6, 2)`);
    add("roll", `Button("roll", "ROLL", "red")`);
    add("led", `Led("light", "yellow")`);
  } else if (program === "counter") {
    finish = /push|rep|gym/i.test(t) ? "orange" : "cream";
    style = /push|rep|gym/i.test(t) ? "rugged" : "standard";
    const goal = n.find((x) => x >= 1 && x <= 999) || 10;
    add("lcd", `Screen("display", "big", ${q(`GOAL ${goal}`)})`);
    add("plus", `Button("plus", "+1", "red")`);
    add("minus", `Button("minus", "−1", "cream")`);
    add("rst", `Button("reset", "RESET", "black")`);
    add("goal", `Knob("goal", "GOAL", 5, 100, ${Math.min(100, goal)}, 5)`);
    add("led", `Led("reached", "green")`);
  } else if (program === "stopwatch") {
    finish = "steel"; style = /run|race/i.test(t) ? "rugged" : "standard";
    add("lcd", `Screen("display", "big", "STOPWATCH")`);
    add("laps", `Screen("laps", "small", "LAST LAPS")`);
    add("go", `Button("start", "START", "green")`);
    add("lap", `Button("lap", "LAP", "cream")`);
    add("rst", `Button("reset", "RESET", "black")`);
    add("led", `Led("running", "green")`);
  } else if (program === "splitter") {
    finish = "cream";
    const amount = n.find((x) => x >= 50) || 2400;
    const people = n.find((x) => x >= 2 && x <= 20 && x !== amount) || 4;
    add("lcd", `Screen("display", "big", "EACH PERSON PAYS")`);
    add("tot", `Screen("total", "small", "BILL + TIP")`);
    add("amt", `Slider("amount", "BILL ₹", 100, ${Math.max(5000, Math.ceil(amount / 1000) * 1000 + 2000)}, ${amount}, 50)`);
    add("ppl", `Knob("people", "PEOPLE", 1, 12, ${people}, 1)`);
    add("tip", `Knob("tip", "TIP %", 0, 20, 0, 5)`);
  }
  add("tag", `Label(${q(MODEL())})`);
  const root = `root = Device(${q(title)}, ${q(finish)}, ${q(program)}, [${parts.join(", ")}], ${q(style)})`;
  return [root, ...L].join("\n") + "\n";
}

// Offline re-engineering: understands finish, ruggedness, size, volume and a few add/remove requests.
export const REENGINEER_CHIPS = ["Make it waterproof", "Graphite finish", "Make it slim", "Make it louder", "Add a reset button", "Bigger screen"];

export function reengineer(request, device, raw) {
  const s = (request || "").toLowerCase();
  if (!device) return { patch: "", note: "Build a gadget first." };
  const out = [];
  let finish = device.finish, style = device.style || "standard";
  const parts = (device.parts || []).filter((p) => p && !p.pending).map((p) => p.__ref).filter(Boolean);
  let rootChanged = false;
  const fin = ["cream", "steel", "graphite", "orange", "mint", "black"].find((f) => s.includes(f)) || (s.includes("metal") ? "steel" : s.includes("dark") ? "graphite" : s.includes("green") ? "mint" : null);
  if (fin && fin !== finish) { finish = fin; rootChanged = true; }
  if (/waterproof|rugged|tough|outdoor|gym|drop/.test(s)) { style = "rugged"; if (!fin) finish = "orange"; rootChanged = true; }
  if (/slim|thin|pocket|small/.test(s)) { style = "slim"; rootChanged = true; }
  if (/standard|normal/.test(s)) { style = "standard"; rootChanged = true; }
  if (/loud|volume up|louder/.test(s)) {
    for (const p of device.parts || []) if (p.__c === "Speaker" && p.__ref) out.push(`${p.__ref} = Speaker(${q(p.port)}, "loud")`);
    if (!(device.parts || []).some((p) => p.__c === "Speaker")) {
      const outPort = { timer: "alarm", pomodoro: "alarm", metronome: "click", radio: "sound" }[device.program];
      if (outPort) { out.push(`spk = Speaker(${q(outPort)}, "loud")`); parts.splice(parts.length - 1, 0, "spk"); rootChanged = true; }
    }
  }
  if (/bigger screen|big screen|larger screen/.test(s)) {
    for (const p of device.parts || []) if (p.__c === "Screen" && p.__ref) out.push(`${p.__ref} = Screen(${q(p.port)}, "big", ${q(p.caption || "")})`);
  }
  if (/reset/.test(s) && !(device.parts || []).some((p) => p.port === "reset")) {
    if (["timer", "pomodoro", "stopwatch", "counter"].includes(device.program)) { out.push(`rst = Button("reset", "RESET", "cream")`); parts.splice(Math.max(1, parts.length - 1), 0, "rst"); rootChanged = true; }
  }
  if (/lap/.test(s) && device.program === "stopwatch" && !(device.parts || []).some((p) => p.port === "lap")) { out.push(`lap = Button("lap", "LAP", "cream")`); parts.splice(parts.length - 1, 0, "lap"); rootChanged = true; }
  if (/tip/.test(s) && device.program === "splitter" && !(device.parts || []).some((p) => p.port === "tip")) { out.push(`tip = Knob("tip", "TIP %", 0, 20, 10, 5)`); parts.splice(parts.length - 1, 0, "tip"); rootChanged = true; }
  if (/remove (the )?(led|light)/.test(s)) { const led = (device.parts || []).find((p) => p.__c === "Led"); if (led) { parts.splice(parts.indexOf(led.__ref), 1); rootChanged = true; } }
  if (/break|broken|no screen|remove (the )?screen/.test(s)) { // lets you watch the Inspector reject a patch
    const scr = (device.parts || []).find((p) => p.__c === "Screen"); if (scr) { parts.splice(parts.indexOf(scr.__ref), 1); rootChanged = true; }
  }
  const logicRefs = (device.logic || []).filter((l) => l && l.__ref).map((l) => l.__ref);
  if (rootChanged) out.unshift(`root = Device(${q(device.title)}, ${q(finish)}, ${q(device.program)}, [${parts.join(", ")}], ${q(style)}${logicRefs.length ? `, [${logicRefs.join(", ")}]` : ""})`);
  if (!out.length) return { patch: "", note: "The offline engineer can change the finish, make it rugged or slim, louder, give it a bigger screen, or add a reset/lap/tip control. Pick an AI from the AI pill for anything else." };
  return { patch: out.join("\n") + "\n", note: "" };
}
