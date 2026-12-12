<div align="center">

<img src="assets/icon.png" alt="GADGET logo" width="140" />

# GADGET

### The AI doesn't answer. It builds you a device.

Ask for anything and get a working gadget: it assembles itself part by part in 3D, really works, rebuilds when you ask, and comes apart to show the **OpenUI Lang** behind every piece.

[![OpenUI](https://img.shields.io/badge/built%20with-OpenUI%20lang--core-ff6b2c?style=flat-square)](https://www.openui.com/)
[![Burn The Chat](https://img.shields.io/badge/%23BurnTheChat-Wildcard-c8321e?style=flat-square)](https://www.burnthechat.com/)
[![No key needed](https://img.shields.io/badge/works%20with-no%20API%20key-5f8a5a?style=flat-square)](#run-it)
[![Ollama](https://img.shields.io/badge/runs%20offline-Ollama-3f86e5?style=flat-square)](#choose-your-designer)
[![License: MIT](https://img.shields.io/badge/license-MIT-d9a53a?style=flat-square)](LICENSE)

[How it works](#how-it-works) · [Run it](#run-it) · [Gadgets](#eight-real-gadgets) · [Re-engineer](#re-engineer-it) · [Teardown](#teardown) · [How OpenUI powers it](#how-openui-powers-it)

<img src="docs/tea-timer.jpg" alt="A tea timer built by GADGET, counting down" width="100%" />

### ▶ [Watch a gadget build itself](https://redcode333.github.io/GADGET/?play) · [Open GADGET](https://redcode333.github.io/GADGET/)

</div>

---

## The idea

Chatbots answer with paragraphs. Generative UI answers with screens. **GADGET answers with objects.**

Type *"I need a tea timer"* and a mint-green device assembles itself on your desk: the casing lands, the LCD and a knurled knob snap into dashed sockets, the keys drop in, screws spin home, and the screen flickers on. Twist the knob (*click, click*), press **START**, and it counts down and rings. It isn't a picture of a timer. It is a timer.

## How it works

1. **Ask** for a gadget in plain words, or tap a preset.
2. **Watch it assemble.** The AI streams OpenUI Lang. Each finished line is one part, which flies in and snaps onto the faceplate with a sound.
3. **Use it.** Knobs turn with detents, faders slide, keys press, switches flip, LEDs glow, speakers make real sound.
4. **Re-engineer it.** *"Make it waterproof"* streams a patch: rubber bumpers, an orange body. Only the changed parts swap, and the device keeps running while it changes.
5. **Tear it down.** The gadget explodes into its layers, and every part is labelled with the line of OpenUI Lang that built it.

<div align="center"><img src="docs/assembling.jpg" alt="A gadget mid-assembly, with dashed sockets waiting for parts" width="100%" /></div>

## Eight built-in programs

Every gadget runs on a real program. The AI decides which parts it needs and wires each one to the program's ports.

| Program | What it really does |
|---|---|
| ⏲️ **Timer** | Set minutes on a knob, start/pause, counts down, rings three times, flashes |
| 🍅 **Pomodoro** | Work and break cycles, round counter, phase light, chime between phases |
| ⏱️ **Stopwatch** | Tenths of a second, laps on a second screen |
| 🧾 **Bill splitter** | Bill fader, people and tip knobs, live per-person share in ₹ |
| 🥁 **Metronome** | 40–220 BPM fader, accented first beat, blinking beat light, wood-block click |
| 🎲 **Dice** | Number of dice and sides, a rolling shuffle, sum |
| 📻 **Focus radio** | Rain, ocean, brown noise, lo-fi chords and fireplace, all synthesized live, with volume |
| 🔢 **Tally counter** | +1 / −1 / reset, goal knob, light and chime at the goal |

<div align="center"><img src="docs/gallery.jpg" alt="Bill splitter, rain radio, metronome and stopwatch" width="100%" /></div>

Every sound (detents, key clicks, beeps, bells, part snaps, the radio stations) is synthesized with Web Audio. There are no audio files.

## Any gadget you can describe

The eight programs are just the fast path. When the AI meets something they don't cover, it writes the program itself, in OpenUI Lang, as part of the device:

```
root  = Device("Cricket Scoreboard", "graphite", "custom", [score, overs, four, six, out], "standard", [runs, wkts, balls, fs, fo, a4, a6, aw])
runs  = Var("runs", 0)
wkts  = Var("wickets", 0)
balls = Var("balls", 0)
fs    = Formula("score", "runs + '/' + wickets")
fo    = Formula("overs", "floor(balls / 6) + '.' + balls % 6 + ' OV'")
a4    = Handler("four", "runs = runs + 4; balls = balls + 1; beep(1320)")
a6    = Handler("six", "runs = runs + 6; balls = balls + 1; ding()")
aw    = Handler("wicket", "wickets = min(10, wickets + 1); balls = balls + 1; beep(220)")
score = Screen("score", "big", "SCORE")
...
```

<div align="center"><img src="docs/ai-scoreboard.jpg" alt="A cricket scoreboard invented by a local Ollama model" width="100%" /></div>

| Logic piece | What it does |
|---|---|
| `Var(name, value)` | Memory: a number, text or on/off the device keeps |
| `Formula(name, expr)` | A live value; any Screen or Led with the same name shows it |
| `Handler(name, run)` | What a Button does: `x = expr; beep()` |
| `Every(seconds, run, when?)` | A clock tick, for timers, clocks and countdowns |

Expressions run in a small sandboxed language (no `eval`, no network, no DOM): arithmetic, comparisons, `? :`, text, and functions such as `round`, `clamp`, `mmss`, `inr`, `pct`, `fixed`, `rand`, `pick`, `clock("Europe/London")`, plus sounds `beep`, `ding`, `click`. The Inspector checks every name, function and wire before power-on, and logic shows up as chips on the circuit board in the teardown.

Offline, without any AI, the designer can already build a calculator, BMI meter, temperature and km/mile converters, a world clock and a loan EMI calculator this way.

<div align="center"><img src="docs/calculator.jpg" alt="Calculator" width="49%" /> <img src="docs/emi.jpg" alt="EMI calculator" width="49%" /></div>

## Share a gadget

Click **🔗 Share** and GADGET copies a link like `?make=a tea timer&then=Make it waterproof`. Whoever opens it watches the same gadget assemble and get re-engineered, step by step. `?play` builds a showcase straight away.

## Re-engineer it

Switch the dock to **Re-engineer** and ask for a change: *make it waterproof*, *graphite finish*, *make it slim*, *louder*, *bigger screen*, *add a reset button*. The AI replies with only the statements that change, so a patch can swap a single knob, re-skin the whole body, or add a part, while the device keeps running.

<div align="center"><img src="docs/rugged.jpg" alt="The tea timer re-engineered to be rugged and orange" width="100%" /></div>

### The Inspector

Before any device powers on, the **Inspector** checks that it can actually work:
- every required port of the program is wired to a part of the right kind (a timer needs a minutes dial, a start key and a screen)
- no two parts fight over the same input
- every knob and fader has a valid range

A new design that fails shows **FAULT** on its own screen. A re-engineering patch that would break the device is **rejected**, and the previous device is restored. Try *"remove the screen"* to see it happen.

## Teardown

Press **⤢ Teardown** and the gadget comes apart into its back shell, main board, faceplate and parts. Each part is labelled with the exact OpenUI Lang statement that created it.

<div align="center"><img src="docs/teardown.jpg" alt="Exploded teardown view with OpenUI Lang labels" width="100%" /></div>

---

## Run it

**You need** [Node.js](https://nodejs.org) 18 or newer and a modern browser.

```bash
git clone <your-repo-url> gadget
cd gadget
npm install        # @openuidev/lang-core, zod and esbuild
npm run build      # bundles the site into dist/
npm test           # optional: every preset through lang-core, the Inspector and re-engineering
npx serve dist     # open the printed URL
```

`dist/` is a plain static site, so you can also host it on GitHub Pages, Netlify or Vercel.

> **Tip:** click anywhere first so the browser allows sound, then try **Tea timer** and **Focus radio**.

**Controls:** drag a knob up or down (or scroll on it) to turn it, drag a fader, click keys and switches, drag the background to orbit the device, and double-click the background to reset the view.

## Choose your designer

Click the **AI** pill in the top right. Bring any model: the pill shows what's designing your gadgets, and **Test connection** checks it in one click.

<div align="center"><img src="docs/ai-settings.jpg" alt="Choose your AI" width="80%" /></div>

| Provider | Setup | Notes |
|---|---|---|
| **OpenRouter** (default) | Paste a key from [openrouter.ai/keys](https://openrouter.ai/keys) | One key, hundreds of models. Default `google/gemini-2.5-flash`; free models work too |
| **Ollama** (local, free) | Install Ollama, pull a model, allow the origin (below) | Runs fully on your laptop, no key |
| OpenAI · Gemini · Anthropic · Groq | Paste that provider's key | |
| **Custom** | Any OpenAI-compatible base URL | LM Studio, vLLM, OpenUI Gateway... |
| **Offline designer** | Nothing (leave the key empty or click *Use offline*) | Instant presets and offline custom gadgets |

Your key stays in this browser's local storage and is only sent to the provider you picked.

**Ollama on Windows:**

```powershell
ollama pull qwen2.5:3b        # or qwen2.5:7b / llama3.1:8b if you have the memory
setx OLLAMA_ORIGINS "*"       # let the page talk to Ollama
# quit Ollama from the tray, start it again, then pick "Ollama" in the AI pill
```

On macOS use `launchctl setenv OLLAMA_ORIGINS "*"`, on Linux `OLLAMA_ORIGINS="*" ollama serve`. Bigger models invent better custom gadgets; `qwen2.5:3b` handles presets and simple ones.

---

## How OpenUI powers it

OpenUI is the engine of every step. Everything lives in [`src/engine.js`](src/engine.js).

| Step | OpenUI's role |
|---|---|
| **Parts catalogue** | Each part is a lang-core component: `defineComponent({ name, props: z.object(...), description })` for `Device`, `Screen`, `Knob`, `Slider`, `Button`, `Switch`, `Led`, `Speaker` and `Label`, combined with `createLibrary({ components, root: "Device" })` |
| **The AI's instructions** | Generated by `generateSystemPrompt({ library })` from that catalogue, plus the programs and their ports |
| **Assembly** | `createStreamingParser` turns each finished statement into a part, and the renderer flies it in. Parts that haven't streamed yet are `null`, so their dashed sockets wait on the faceplate |
| **Behaviour** | Each part's `port` wires it to the device's program, so OpenUI decides which controls drive what |
| **Re-engineering** | A patch sends only changed statements. The last definition of a name wins, so the current source plus the patch re-parses into the new device, and changed parts swap in place |
| **Teardown** | Every part keeps its `statementId`, so the exploded view labels it with its own line |

```
root = Device("Tea Timer", "mint", "timer", [lcd, mins, go, rst, led, spk, tag], "standard")
lcd = Screen("display", "big", "TEA TIMER · 3 MIN")
mins = Knob("minutes", "MIN", 1, 10, 3, 1)
go = Button("start", "START", "red")
rst = Button("reset", "RESET", "cream")
led = Led("running", "green")
spk = Speaker("alarm", "loud")
tag = Label("GX-24")
```

| Component | Props |
|---|---|
| `Device` | `title`, `finish: cream \| steel \| graphite \| orange \| mint \| black`, `program`, `parts[]`, `style?: standard \| rugged \| slim` |
| `Screen` | `port`, `size?: big \| small`, `caption?` |
| `Knob` / `Slider` | `port`, `label`, `min`, `max`, `value`, `step?` |
| `Button` | `port`, `label`, `color?` |
| `Switch` | `port`, `label` |
| `Led` | `port`, `color?` |
| `Speaker` | `port`, `volume?: quiet \| loud` |
| `Label` | `text` |

<div align="center"><img src="docs/inspector.jpg" alt="The Inspector panel with the OpenUI stream and wiring" width="100%" /></div>

## Project structure

```
gadget/
├── web/                 index.html, style.css (the 3D device, parts, finishes), icon
├── src/
│   ├── engine.js        OpenUI engine: lang-core parts catalogue, generated prompt, streaming parser, patches
│   ├── app.js           3D renderer, layout, assembly, interactions, re-engineering, teardown, Inspector panel
│   ├── programs.js      The eight programs, their ports, and the custom-program runtime
│   ├── expr.js          Sandboxed expression language for AI-written logic
│   ├── inspector.js     Checks a device can work before it powers on
│   ├── designer.js      Offline designer, presets and offline re-engineering
│   ├── rules.js         Design rules appended to lang-core's generated prompt
│   ├── audio.js         Synthesized sounds and the focus-radio stations
│   └── llm.js           Streaming client for any OpenAI-compatible endpoint (incl. Ollama)
├── tests/engine.test.mjs
├── build.mjs            esbuild: bundles everything into dist/
└── docs/                Screenshots
```

## Built for Burn The Chat

GADGET is an entry in the **Wildcard (Playing with Fire)** track of [Burn The Chat](https://www.burnthechat.com/), the OpenUI buildathon.

- **Originality:** answers become working objects, built, rebuilt and torn down live from OpenUI Lang
- **Real demo:** timers count, the splitter calculates, the metronome keeps time, the radio plays, and there's no key needed to try it
- **Audience reaction:** the self-assembly, the knob you can't stop turning, and the teardown

## License

[MIT](LICENSE)
