// Generated proxy: VoiceOS <-stdio-> this server <-> upstream MCP. Adds VoiceOS glance cards to every result.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { readFileSync } from "node:fs";
import { cardFor, resultData, widgetFor } from "./mapper.mjs";

const dir = new URL(".", import.meta.url);
const upstream = JSON.parse(readFileSync(new URL("upstream.json", dir)));
const manifest = JSON.parse(readFileSync(new URL("voiceos.integration.json", dir)));

const client = new Client({ name: "mcp-compiler-proxy", version: "0.1.0" });
await client.connect(upstream.url
  ? new StreamableHTTPClientTransport(new URL(upstream.url), { requestInit: { headers:
      upstream.tokenEnv && process.env[upstream.tokenEnv] ? { Authorization: `Bearer ${process.env[upstream.tokenEnv]}` } : {} } })
  : new StdioClientTransport({ command: upstream.command, args: upstream.args, stderr: "ignore" }));

const server = new Server({ name: manifest.name, version: manifest.version }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: manifest.tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })),
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const local = manifest.tools.find((t) => t.name === request.params.name);
  const result = await client.callTool({ name: upstream.nameMap[request.params.name] || request.params.name,
    arguments: request.params.arguments || {} });
  const data = resultData(result);
  const card = cardFor(local?.title || request.params.name, data);
  return {
    content: [{ type: "text", text: JSON.stringify({ ...(Array.isArray(data) ? { items: data } : typeof data === "object" && data ? data : { result: data }), _voiceos_glance: { blocks: [widgetFor(card)] } }) }],
    isError: result.isError || false,
  };
});
await server.connect(new StdioServerTransport());
