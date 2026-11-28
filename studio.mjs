// Local web UI for the compiler: paste an MCP URL, see real tools + generated cards, write a VoiceOS integration.
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { formSpec, cardFor, resultData, isAction, widgetFor } from "./mapper.mjs";
import { readBrand, rootSite } from "./brand.mjs";
import { designCards, discoverLinks, sampleServer } from "./design.mjs";
import { renderCard } from "./render.mjs";

// One AI design pass per server; later compiles of the same server reuse it.
const designCache = new Map();
const PLACEHOLDER = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#2b3a55"/><stop offset="1" stop-color="#7a8aa6"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><text x="320" y="210" font-family="-apple-system,sans-serif" font-size="28" fill="#fff" text-anchor="middle">Sample site photo</text></svg>').toString("base64")}`;

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 4777;
const envFile = Object.fromEntries((existsSync(`${here}/.env.local`) ? readFileSync(`${here}/.env.local`, "utf8") : "")
  .split("\n").map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));

const FAKE = { name: ["Maya Thompson", "Arjun Patel", "Sofia Rossi", "Liam Chen", "Noah Garcia", "Ava Brooks"],
  address: ["48 Queen St W, Toronto", "1200 Bay St, Toronto", "77 Elm Ave, Etobicoke", "9 King St E, Toronto", "310 Front St, Toronto", "5 Spadina Ave, Toronto"] };
function anonymize(value, index = 0, key = "") {
  if (Array.isArray(value)) return value.map((v, i) => anonymize(v, i, key));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, anonymize(v, index, k)]));
  if (typeof value !== "string") return value;
  if (/name|holder|customer|contact|owner/i.test(key)) return FAKE.name[index % 6];
  if (/address|street|location/i.test(key)) return FAKE.address[index % 6];
  if (/email/i.test(key)) return `person${index + 1}@example.com`;
  if (/phone/i.test(key)) return `+1 416 555 01${String(index).padStart(2, "0")}`;
  return value;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function formHtml(tool, fields) {
  const inputs = fields.map((f) => `<label><span>${esc(f.label)}${f.required ? " *" : ""}</span>${
    f.kind === "select" ? `<select>${f.options.map((o) => `<option>${esc(o)}</option>`).join("")}</select>`
    : f.kind === "toggle" ? `<input type="checkbox">` : `<input placeholder="${esc(f.kind === "text" && f.numeric ? "0" : "")}">`}</label>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{font:13px -apple-system,system-ui;color:#eee;padding:13px 15px}
.h{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#888;margin-bottom:10px}label{display:block;margin-bottom:8px}
span{display:block;font-size:11px;color:#999;margin-bottom:4px}input,select{width:100%;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#eee;padding:7px 9px;font:13px inherit}
.b{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}.b div{padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.08);font-size:12px}.b .p{background:#3987e5}</style></head>
<body><div class="h">${esc(tool.title || tool.name)}</div>${inputs || "<span>No inputs</span>"}<div class="b"><div>Cancel</div><div class="p">Run</div></div></body></html>`;
}

async function inspect({ url, key, demo }) {
  const started = performance.now();
  const headers = key ? { Authorization: `Bearer ${key}` } : {};
  const client = new Client({ name: "mcp-compiler-studio", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  const listed = performance.now();
  const { tools } = await client.listTools();
  const out = [];
  for (const tool of tools) {
    const fields = formSpec(tool.inputSchema);
    const action = isAction(tool);
    const entry = { name: tool.name, description: (tool.description || "").slice(0, 160), action,
      fields: fields.map((f) => ({ key: f.key, kind: f.numeric ? "number" : f.kind, required: f.required })) };
    if (!action && !(tool.inputSchema?.required || []).length) {
      try {
        const result = await Promise.race([client.callTool({ name: tool.name, arguments: {} }),
          new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 5000))]);
        let data = resultData(result);
        if (demo) data = anonymize(data);
        const card = cardFor(tool.title || tool.name, data);
        const widget = widgetFor(card);
        Object.assign(entry, { card: card.kind, html: widget.html, height: widget.height, surface: "result" });
      } catch { entry.card = "unknown"; }
    }
    if (!entry.html) Object.assign(entry, { card: action ? "confirmation" : "input form", html: formHtml(tool, fields),
      height: Math.min(420, 70 + fields.length * 54), surface: action ? "confirmation" : "input" });
    out.push(entry);
  }
  const compileMs = Math.round(performance.now() - started);
  const { profile, raw } = await sampleServer(client, tools, { isAction, resultData });
  await client.close();
  const designStart = performance.now();
  let cached = designCache.get(url);
  if (!cached) {
    const brand = await readBrand(rootSite(url));
    let design = {};
    try { design = discoverLinks(tools, raw, await designCards({ app: new URL(url).hostname, ...profile })); } catch { /* fall back to rule-based cards */ }
    cached = { brand, design, ms: Math.round(performance.now() - designStart) };
    designCache.set(url, cached);
  }
  const { brand, design } = cached;
  for (const entry of out) {
    const spec = design[entry.name]; const sample = raw[entry.name];
    if (!spec || !sample) continue;
    const data = demo ? anonymize(sample.data) : sample.data;
    const card = renderCard(spec, data, brand, sample.image ? (demo ? PLACEHOLDER : sample.image) : null);
    if (card) Object.assign(entry, { card: `${spec.layout} · ${spec.label}`, html: card.html, height: card.height, surface: "result", designed: true });
  }
  return { tools: out, connectMs: Math.round(listed - started), compileMs, totalMs: compileMs,
    designMs: cached.ms, designCached: designCache.get(url) === cached && cached.ms > 0 && performance.now() - designStart < 50,
    designed: out.filter((t) => t.designed).length, brand: { accent: brand.accent, logo: brand.logoDataUri, site: brand.site } };
}

function generate({ url, key, slug }) {
  return new Promise((resolve) => {
    const safe = (slug || "integration").toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40);
    const started = performance.now();
    const child = spawn(process.execPath, [`${here}/compile.mjs`, `out/${safe}`, "--url", url, "MCP_API_KEY"],
      { cwd: here, env: { ...process.env, MCP_API_KEY: key || "" } });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    child.on("close", (code) => resolve({ ok: code === 0, folder: `${here}/out/${safe}`, ms: Math.round(performance.now() - started),
      files: ["voiceos.integration.json", "server.ts", "server.mjs", "mapper.mjs", "upstream.json", "run.sh", "package.json"],
      log: log.replace(/Bearer\s+\S+/g, "Bearer ***").slice(-1500) }));
  });
}

const page = readFileSync(`${here}/studio.html`);
http.createServer(async (req, res) => {
  const send = (code, body, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
  if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return send(403, "{}");
  if (req.method === "GET" && req.url === "/") return send(200, page, "text/html; charset=utf-8");
  if (req.method === "POST" && ["/api/inspect", "/api/generate"].includes(req.url) && req.headers["x-studio"] === "1") {
    let body = ""; for await (const chunk of req) body += chunk;
    let input; try { input = JSON.parse(body); } catch { return send(400, "{}"); }
    if (!/^https:\/\//.test(input.url || "")) return send(400, JSON.stringify({ error: "Enter an https MCP URL" }));
    // Use the key from .env.local when the field is left blank, so it never has to appear on screen.
    const key = input.key || (/brighthammer/.test(input.url) ? envFile.BRIGHTHAMMER_API_KEY : "");
    try {
      const result = req.url === "/api/inspect" ? await inspect({ ...input, key }) : await generate({ ...input, key });
      return send(200, JSON.stringify(result));
    } catch (error) {
      return send(502, JSON.stringify({ error: String(error.message || error).replace(/Bearer\s+\S+/g, "Bearer ***").slice(0, 300) }));
    }
  }
  send(404, "{}");
}).listen(PORT, "127.0.0.1", () => console.log(`MCP Compiler UI: http://localhost:${PORT}`));
