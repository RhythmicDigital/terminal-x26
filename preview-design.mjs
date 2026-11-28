// Renders the AI-designed cards with fictional data so they can be checked and recorded safely.
// Usage: node preview-design.mjs <compiled folder>   -> writes preview-design.html
import { readFileSync, writeFileSync } from "node:fs";
import { renderCard } from "./render.mjs";

const dir = process.argv[2] || "out/bh-design";
const design = JSON.parse(readFileSync(`${dir}/design.json`, "utf8"));
const brand = JSON.parse(readFileSync(`${dir}/brand.json`, "utf8"));
const day = 86_400_000, now = Date.now();
const jobs = [
  { id: "j1", policyholderName: "Maya Thompson", addressOfLoss: "48 Queen St W, Toronto", typeOfLoss: { name: "Water" }, updatedAt: new Date(now - 2 * day).toISOString(), dateOfLoss: new Date(now - 9 * day).toISOString() },
  { id: "j2", policyholderName: "Arjun Patel", addressOfLoss: "1200 Bay St, Toronto", typeOfLoss: { name: "Fire" }, updatedAt: new Date(now - 5 * day).toISOString() },
  { id: "j3", policyholderName: "Lena Okafor", addressOfLoss: "77 Spadina Ave, Toronto", typeOfLoss: { name: "Mold" }, updatedAt: new Date(now - 11 * day).toISOString() },
];
const fake = {
  list_jobs: jobs,
  get_job: { ...jobs[0], photos: [1, 2, 3, 4, 5, 6], jobNotes: [1, 2], documents: [1], reports: [] },
  get_drying_log: { gaps: [{ type: "missing_reading" }, { type: "missing_visit" }] },
};
const photo = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#2b3a55"/><stop offset="1" stop-color="#7a8aa6"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><text x="320" y="210" font-family="-apple-system" font-size="28" fill="#fff" text-anchor="middle">Sample site photo</text></svg>`).toString("base64")}`;
const cards = Object.entries(design).map(([tool, spec]) => [tool, renderCard(spec, fake[tool] ?? {}, brand, spec.layout === "media" ? photo : null)]).filter(([, c]) => c);
const frames = cards.map(([tool, c]) => `<figure><figcaption>${tool} → ${c.label}</figcaption><iframe sandbox="allow-scripts" style="height:${c.height}px" srcdoc="${c.html.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></iframe></figure>`).join("");
writeFileSync("preview-design.html", `<!doctype html><meta charset="utf-8"><title>AI-designed VoiceOS cards</title><style>body{margin:0;padding:28px;background:#0b0b0f;font:13px -apple-system;color:#9ca3af;display:flex;flex-wrap:wrap;gap:22px;align-items:flex-start}figure{margin:0}figcaption{margin-bottom:8px}iframe{width:388px;border:0;border-radius:26px;background:#000;display:block}</style>${frames}`);
console.log(`wrote preview-design.html with ${cards.length} cards (fictional data)`);
