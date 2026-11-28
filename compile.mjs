// Usage: node compile.mjs <outDir> -- <upstream command...>   (stdio MCP)
//        node compile.mjs <outDir> --url https://host/mcp       (Streamable HTTP MCP)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdirSync, writeFileSync, copyFileSync, existsSync, readFileSync, chmodSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { formSpec, confirmationView, cardFor, resultData, isAction } from "./mapper.mjs";
import { readBrand, rootSite } from "./brand.mjs";
import { designCards, discoverLinks, sampleServer } from "./design.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const noDesign = argv.includes("--no-design") && argv.splice(argv.indexOf("--no-design"), 1);
const siteAt = argv.indexOf("--site");
const siteArg = siteAt >= 0 ? argv.splice(siteAt, 2)[1] : null;
// --sample 'tool={"arg":"value"}' gives a search tool example inputs so its result shape can be learned.
const examples = {};
for (let i = argv.indexOf("--sample"); i >= 0; i = argv.indexOf("--sample")) {
  const [tool, ...json] = argv.splice(i, 2)[1].split("=");
  examples[tool] = JSON.parse(json.join("="));
}
const [outArg, flag, ...rest] = argv;
const outDir = resolve(outArg);
const upstream = flag === "--url" ? { url: rest[0], tokenEnv: rest[1] } : { command: rest[0], args: rest.slice(1) };
// Token comes from the environment or .env.local, never from argv or the generated folder.
for (const line of (existsSync(`${here}/.env.local`) ? readFileSync(`${here}/.env.local`, "utf8") : "").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
}
const authHeaders = upstream.tokenEnv && process.env[upstream.tokenEnv]
  ? { Authorization: `Bearer ${process.env[upstream.tokenEnv]}` } : {};
const started = performance.now();

const transport = upstream.url
  ? new StreamableHTTPClientTransport(new URL(upstream.url), { requestInit: { headers: authHeaders } })
  : new StdioClientTransport({ command: upstream.command, args: upstream.args, stderr: "ignore" });
const client = new Client({ name: "mcp-compiler", version: "0.1.0" });
await client.connect(transport);
const { tools } = await client.listTools();
console.log(`(a) tools/list OK: ${tools.length} tools`);

const report = [];
const manifestTools = [];
const { profile: sampled, raw } = await sampleServer(client, tools, { isAction, resultData, examples, timeoutMs: 20000 });
for (const tool of tools) {
  const fields = formSpec(tool.inputSchema);
  const action = isAction(tool);
  let card = null;
  const noRequired = !(tool.inputSchema?.required || []).length;
  if (!action && noRequired) {
    try {
      const sample = await Promise.race([client.callTool({ name: tool.name, arguments: {} }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000))]);
      card = cardFor(tool.title || tool.name, resultData(sample)).kind;
    } catch { card = "unknown (sample call failed)"; }
  }
  report.push({ tool: tool.name, action, fields: fields.map((f) => `${f.key}:${f.kind}${f.required ? "*" : ""}`), card });
  const description = (tool.description || tool.title || tool.name).slice(0, 500);
  manifestTools.push({
    name: tool.name.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^[^a-zA-Z]+/, "t_").toLowerCase(),
    title: tool.title || undefined,
    description,
    inputSchema: tool.inputSchema?.type === "object" ? tool.inputSchema : { type: "object", properties: {} },
    ...(action ? { confirmation: confirmationView(tool, fields) } : { uiCallable: true }),
  });
}
const profile = { app: upstream.url ? new URL(upstream.url).hostname : upstream.command, ...sampled };
await client.close();
const brand = upstream.url || siteArg ? await readBrand(siteArg || rootSite(upstream.url)) : { accent: "#5B7CFA", logoDataUri: null };
let design = {};
const designStart = performance.now();
if (!noDesign && profile.tools.length) {
  try { design = discoverLinks(tools, raw, await designCards(profile)); } catch (error) { console.log(`design pass skipped (${String(error.message).slice(0, 80)}); using rule-based cards`); }
}
const designMs = Math.round(performance.now() - designStart);
for (const r of report) r.card = design[r.tool]?.layout ? `${design[r.tool].layout}: ${design[r.tool].label}` : r.card;
console.log(`brand: ${brand.accent}${brand.logoDataUri ? " + logo" : ""} from ${brand.site || "default"}; design pass: ${Object.keys(design).length} cards in ${(designMs / 1000).toFixed(1)}s`);
console.table(report.map((r) => ({ ...r, fields: r.fields.join(", ") })));

mkdirSync(outDir, { recursive: true });
const slug = outDir.split("/").pop().toLowerCase().replace(/[^a-z0-9-]/g, "-");
writeFileSync(`${outDir}/voiceos.integration.json`, JSON.stringify({
  schemaVersion: 1, id: `com.mcpcompiler.${slug}`, version: "0.1.0",
  name: `${slug} (compiled)`, summary: "Auto-compiled from an MCP server with native VoiceOS cards.",
  publisher: { id: "pub_mcp_compiler", name: "MCP Compiler" },
  runtime: { kind: "local-mcp", command: "/bin/zsh", args: ["run.sh"] },
  ...(upstream.tokenEnv ? { auth: { kind: "apiKey", fields: [{ key: upstream.tokenEnv, label: "API key", secret: true, required: true }] } } : {}),
  ...(upstream.url ? { permissions: [{ kind: "network", domains: [new URL(upstream.url).hostname] }] } : {}),
  tools: manifestTools,
}, null, 2));
writeFileSync(`${outDir}/upstream.json`, JSON.stringify({ ...upstream, nameMap: Object.fromEntries(tools.map((t, i) => [manifestTools[i].name, t.name])) }, null, 2));
copyFileSync(`${here}/mapper.mjs`, `${outDir}/mapper.mjs`);
copyFileSync(`${here}/render.mjs`, `${outDir}/render.mjs`);
copyFileSync(`${here}/kit-shell.html`, `${outDir}/kit-shell.html`);
writeFileSync(`${outDir}/design.json`, JSON.stringify(design, null, 2));
writeFileSync(`${outDir}/brand.json`, JSON.stringify(brand));
copyFileSync(`${here}/proxy.mjs`, `${outDir}/server.mjs`);
// VoiceOS rewrites run.sh to its standard launcher, which always starts server.ts.
writeFileSync(`${outDir}/server.ts`, 'import "./server.mjs";\n');
writeFileSync(`${outDir}/package.json`, JSON.stringify({ name: slug, private: true, type: "module",
  dependencies: { "@modelcontextprotocol/sdk": "^1.28.0" } }, null, 2));
writeFileSync(`${outDir}/run.sh`, `#!/bin/zsh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
[[ -d "$DIR/node_modules" ]] || (cd "$DIR" && npm install --silent --no-audit --no-fund) >&2
if [[ -n "\${VOICEOS_BUN:-}" && -x "\${VOICEOS_BUN}" ]]; then exec "$VOICEOS_BUN" "$DIR/server.mjs"; fi
exec node "$DIR/server.mjs"
`);
chmodSync(`${outDir}/run.sh`, 0o755);
console.log(`(b) mapper specs for ${tools.length} tools; folder written to ${outDir}`);
console.log(`compile time: ${((performance.now() - started) / 1000).toFixed(1)}s`);
