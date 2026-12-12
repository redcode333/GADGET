// Every preset streams through @openuidev/lang-core, passes the Inspector, re-engineers, and a
// breaking patch is rejected.  npm install && npm test
import assert from "node:assert";
import { createEngine, buildSystemPrompt, ENGINE_NAME } from "../src/engine.js";
import { inspect } from "../src/inspector.js";
import { design, reengineer, PRESETS } from "../src/designer.js";

console.log("engine:", ENGINE_NAME);
assert.ok(buildSystemPrompt().includes("Device"), "system prompt should describe the parts library");

for (const p of PRESETS) {
  const e = createEngine(); const src = design(p.prompt);
  let i = 0; while (i < src.length) { const n = 1 + Math.floor(Math.random() * 13); e.feed(src.slice(i, i + n)); e.roots(); i += n; }
  e.end();
  const dev = e.roots().committed;
  assert.strictEqual(dev.__c, "Device", `${p.id}: root`);
  const r = inspect(dev);
  assert.ok(r.ok, `${p.id}: ${r.errors.join("; ")}`);
  const rr = reengineer("make it waterproof and louder", dev, e.raw);
  const e2 = createEngine(e.program); e2.feed(rr.patch); e2.end();
  const d2 = e2.roots().committed;
  assert.strictEqual(d2.style, "rugged", `${p.id}: re-engineered style`);
  assert.ok(inspect(d2).ok, `${p.id}: re-engineered device should still work`);
  console.log("ok", p.id.padEnd(6), dev.program, `${dev.parts.length} parts`);
}

// mid-stream: parts not yet streamed are pending
const mid = createEngine(); mid.feed('root = Device("T", "cream", "timer", [lcd, k], "standard")\nlcd = Screen("display", "big", "X")\n');
const md = mid.roots().committed;
assert.ok(md.parts[1].pending, "unstreamed part should be pending");

// a patch that removes the required screen must be rejected
const e = createEngine(); e.feed(design("tea timer")); e.end();
const bad = reengineer("remove the screen", e.roots().committed, e.raw);
const e3 = createEngine(e.program); e3.feed(bad.patch); e3.end();
assert.ok(!inspect(e3.roots().committed).ok, "breaking patch should be rejected");
console.log("ALL GADGET TESTS PASSED");
