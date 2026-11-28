// Adds compiler-generated confirmation cards (VoiceOS widget kit) to a compiled manifest.
// Usage: node confirm-card.mjs <voiceos.integration.json> <tool> [<tool> ...]
import { readFileSync, writeFileSync } from "node:fs";
import { formSpec } from "./mapper.mjs";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const shell = readFileSync(new URL("./kit-shell.html", import.meta.url), "utf8");
const css = `<style>.cc{padding:16px 18px;display:flex;flex-direction:column;gap:10px}.cc-t{font:600 15px -apple-system;color:var(--ink-1)}
.cc-s{font:12px -apple-system;color:var(--ink-3)}.cc-l{font:11px -apple-system;color:var(--ink-3);margin-bottom:4px}
.cc-i{width:100%;padding:9px 11px;border-radius:12px;border:1px solid var(--line);background:var(--fill-1);color:var(--ink-1);font:13px -apple-system;outline:none}
.cc-i:focus{border-color:var(--accent)}</style>`;

function widget(tool) {
  const fields = formSpec(tool.inputSchema).filter((f) => f.kind !== "toggle");
  const inputs = fields.map((f) => `<div><div class="cc-l">${esc(f.label)}${f.required ? " *" : ""}</div>`
    + `<input class="cc-i" data-voiceos-key="${esc(f.key)}" placeholder="${esc(f.label)}"></div>`).join("");
  const title = tool.name.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  const body = `${css}<div class="k-cwrap k-confirm"><div class="cc"><div class="cc-t">${esc(title)}</div>`
    + `<div class="cc-s">Generated from the server's tool schema</div>${inputs}</div></div><div class="k-rim" aria-hidden="true"></div>`;
  return { schemaVersion: 1, root: { type: "widget", html: shell.replace("{{BODY}}", body), height: 110 + fields.length * 56, confirmLabel: "Run" } };
}

const [file, ...names] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(file, "utf8"));
for (const tool of manifest.tools) if (names.includes(tool.name)) tool.confirmation = widget(tool);
writeFileSync(file, JSON.stringify(manifest, null, 2));
console.log("confirmation cards:", manifest.tools.filter((t) => t.confirmation).map((t) => t.name).join(", "));
