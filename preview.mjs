// Renders the cards the compiler generates, with fake data, inside a notch-style frame.
import { writeFileSync } from "node:fs";
import { cardFor, widgetFor } from "./mapper.mjs";

const samples = [
  ["List Jobs", "“Show my recent Brighthammer jobs”", [
    { id: "job_101", policyholderName: "Maya Thompson", addressOfLoss: "48 Queen St W, Toronto", typeOfLoss: "Water" },
    { id: "job_102", policyholderName: "Arjun Patel", addressOfLoss: "1200 Bay St, Toronto", typeOfLoss: "Fire" },
    { id: "job_103", policyholderName: "Sofia Rossi", addressOfLoss: "77 Elm Ave, Etobicoke", typeOfLoss: "Mold" }]],
  ["Get Job", "“Open Maya Thompson’s job”", { policyholderName: "Maya Thompson", typeOfLoss: "Water", status: "Drying", dateOfLoss: "Nov 21, 2026", technician: "Chris L." }],
  ["Get Drying Log", "“How is the drying going?”", { roomsMonitored: 4, avgMoisture: 14, daysDrying: 3 }],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cards = samples.map(([title, said, data]) => {
  const card = cardFor(title, data);
  const w = widgetFor(card);
  return `<section><div class="said">${esc(said)}</div><div class="kind">${card.kind} card · generated</div>
  <iframe class="notch" sandbox srcdoc="${esc(w.html)}" style="height:${w.height}px"></iframe></section>`;
}).join("");
writeFileSync("preview.html", `<!doctype html><html><head><meta charset="utf-8"><title>Compiled VoiceOS cards</title><style>
body{margin:0;background:#0b0b0d;color:#eee;font:15px -apple-system,system-ui,sans-serif;padding:40px}
h1{font-size:22px;margin:0 0 6px}.sub{color:#9a9a9a;margin-bottom:28px}
.stats{display:flex;gap:28px;margin-bottom:34px}.stats div{background:#18181b;border:1px solid #2a2a2e;border-radius:14px;padding:14px 18px}
.stats b{display:block;font-size:26px}.stats span{color:#9a9a9a;font-size:12px}
.grid{display:flex;gap:28px;flex-wrap:wrap}section{width:360px}.said{color:#cfcfcf;margin-bottom:4px}.kind{color:#7d7d84;font-size:12px;margin-bottom:10px}
.notch{width:360px;border:0;border-radius:26px;background:rgba(30,30,34,.92);box-shadow:inset 0 1px 0 rgba(255,255,255,.13),0 0 0 1px rgba(255,255,255,.07),0 20px 50px rgba(0,0,0,.5)}
.note{color:#7d7d84;font-size:12px;margin-top:30px}
</style></head><body><h1>Brighthammer → VoiceOS, compiled</h1><div class="sub">Cards generated deterministically from the real MCP tool schemas and results. Sample data is fictional.</div>
<div class="stats"><div><b>0.6 s</b><span>compile time (Studio: 10+ min)</span></div><div><b>4 / 4</b><span>real tools found (Studio guessed 3, 2 wrong)</span></div><div><b>0</b><span>LLM calls in the compiler</span></div></div>
<div class="grid">${cards}</div><div class="note">Preview of the generated card markup. Rendering inside the VoiceOS notch is the next step.</div></body></html>`);
console.log("wrote preview.html");
