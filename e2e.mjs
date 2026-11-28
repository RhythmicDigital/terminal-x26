import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readFileSync } from "node:fs";
const dir = process.argv[2];
const m = JSON.parse(readFileSync(`${dir}/voiceos.integration.json`));
const bad = [];
if (!/^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(m.id)) bad.push("id");
if (!(m.summary.length >= 1 && m.summary.length <= 140)) bad.push("summary");
for (const t of m.tools) if (!/^[a-z][a-z0-9_]*$/.test(t.name)) bad.push(`tool name ${t.name}`);
console.log("manifest rule check:", bad.length ? "FAIL " + bad.join(", ") : "PASS", `(${m.tools.length} tools, ${m.tools.filter(t => t.confirmation).length} with confirmation cards)`);
const c = new Client({ name: "e2e", version: "0" });
await c.connect(new StdioClientTransport({ command: "/bin/zsh", args: [`${dir}/run.sh`], stderr: "ignore" }));
const { tools } = await c.listTools();
console.log("proxy tools/list:", tools.length);
for (const [name, args] of [["get_sum", { a: 2, b: 3 }], ["get_structured_content", { location: "New York" }]]) {
  const r = await c.callTool({ name, arguments: args });
  const payload = JSON.parse(r.content[0].text);
  console.log(name, "->", JSON.stringify(payload._voiceos_glance).slice(0, 230));
}
await c.close();
