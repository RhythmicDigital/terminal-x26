// Generated proxy: VoiceOS <-stdio-> this server <-> upstream MCP. Adds VoiceOS glance cards to every result.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { readFileSync } from "node:fs";
import { cardFor, resultData, widgetFor } from "./mapper.mjs";
import { renderCard } from "./render.mjs";

const dir = new URL(".", import.meta.url);
const upstream = JSON.parse(readFileSync(new URL("upstream.json", dir)));
const manifest = JSON.parse(readFileSync(new URL("voiceos.integration.json", dir)));
const optional = (file, fallback) => { try { return JSON.parse(readFileSync(new URL(file, dir))); } catch { return fallback; } };
const design = optional("design.json", {});
const brand = optional("brand.json", null);

const client = new Client({ name: "mcp-compiler-proxy", version: "0.1.0" });
await client.connect(upstream.url
  ? new StreamableHTTPClientTransport(new URL(upstream.url), { requestInit: { headers:
      upstream.tokenEnv && process.env[upstream.tokenEnv] ? { Authorization: `Bearer ${process.env[upstream.tokenEnv]}` } : {} } })
  : new StdioClientTransport({ command: upstream.command, args: upstream.args, stderr: "ignore" }));

// VoiceOS caps results returned to a card at 131k characters. Long lists and signed URLs (useless inside
// the sandboxed card) are trimmed from the model-facing payload; the card is rendered from the full data first.
function compact(value, depth = 0) {
  if (depth > 8) return value;
  if (Array.isArray(value)) {
    const kept = value.slice(0, 25).map((v) => compact(v, depth + 1));
    return value.length > 25 ? [...kept, { _more: value.length - 25 }] : kept;
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "string" && v.length > 200 && /^https?:\/\//.test(v)) continue;
      out[k] = typeof v === "string" && v.length > 2000 ? `${v.slice(0, 2000)}…` : compact(v, depth + 1);
    }
    return out;
  }
  return value;
}

const server = new Server({ name: manifest.name, version: manifest.version }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: manifest.tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })),
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const local = manifest.tools.find((t) => t.name === request.params.name);
  // Calls from a card (marked __view) only need the next card. VoiceOS strips _voiceos_glance from results
  // it hands to widgets, so the card HTML goes in its own field and the bulky data stays out.
  const args = { ...(request.params.arguments || {}) };
  const fromCard = Boolean(args.__view);
  delete args.__view;
  const result = await client.callTool({ name: upstream.nameMap[request.params.name] || request.params.name,
    arguments: args });
  const upstreamName = upstream.nameMap[request.params.name] || request.params.name;
  const data = resultData(result);
  const img = (result.content || []).find((c) => c.type === "image" && c.data);
  const image = img ? `data:${img.mimeType || "image/jpeg"};base64,${img.data}` : null;
  const block = renderCard(design[upstreamName], data, brand, image) || widgetFor(cardFor(local?.title || request.params.name, data));
  if (fromCard) return { content: [{ type: "text", text: JSON.stringify({ view_html: block.html }) }], isError: result.isError || false };
  const payload = compact(Array.isArray(data) ? { items: data } : typeof data === "object" && data ? data : { result: data });
  return {
    // The image already lives inside the card; sending it twice would push widget results past VoiceOS's 131k cap.
    content: [{ type: "text", text: JSON.stringify({ ...payload, _voiceos_glance: { blocks: [block] } }) }, ...(img && !block.html.includes(image) ? [img] : [])],
    isError: result.isError || false,
  };
});
await server.connect(new StdioServerTransport());
