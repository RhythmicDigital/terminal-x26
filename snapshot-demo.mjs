// Builds docs/index.html: a static, side-by-side page of compiled cards captured from live public MCP servers.
// Board → detail → back and "Open in <app>" work inside each card, so the page needs no server (GitHub Pages).
// Usage: node snapshot-demo.mjs   (after compiling out/kiwi, out/cloudflare, out/firecrawl)
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const DEMOS = [
  { dir: "out/kiwi", app: "Kiwi.com", ask: "“Find me a flight from Toronto to New York on Dec 15”", tool: "search-flight", args: { flyFrom: "Toronto", flyTo: "New York", departureDate: "15/12/2026" } },
  { dir: "out/cloudflare", app: "Cloudflare Docs", ask: "“Search Cloudflare docs for Workers KV”", tool: "search_cloudflare_documentation", args: { query: "workers kv" } },
  { dir: "out/firecrawl", app: "Firecrawl", ask: "“Search the web for the best coffee shops in Toronto”", tool: "firecrawl_search", args: { query: "best coffee shops in Toronto", objective: "find cafes" } },
];

async function capture({ dir, tool, args }) {
  const client = new Client({ name: "snapshot", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve(dir, "server.mjs")], env: { ...process.env } }));
  let card;
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await client.callTool({ name: tool, arguments: args });
    card = JSON.parse(r.content[0].text)._voiceos_glance?.blocks?.[0];
    if (card && /class="row/.test(card.html)) break;
  }
  await client.close();
  if (!card || !/class="row/.test(card.html)) throw new Error(`${dir}: no data`);
  return card;
}

const cards = [];
for (const d of DEMOS) { cards.push({ ...d, card: await capture(d) }); console.log("captured", d.app); }

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MCP → VoiceOS compiler · live cards</title>
<style>
body{margin:0;background:#0b0b0f;color:#e8e8ee;font:15px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
header{text-align:center;padding:36px 20px 8px}h1{margin:0 0 8px;font-size:30px}header p{margin:0;color:#9a9aa6}
main{display:flex;flex-wrap:wrap;justify-content:center;gap:28px;padding:28px 20px 40px}
section{width:388px}h2{font-size:17px;margin:0 0 4px}.ask{color:#9a9aa6;font-size:13px;margin:0 0 12px;min-height:34px}
iframe{width:388px;border:0;border-radius:26px;background:#000;display:block}
footer{text-align:center;color:#6c6c78;font-size:12px;padding:0 20px 36px}
</style>
<header><h1>One compiler. Every app looks like itself.</h1>
<p>Each card was generated automatically from a public MCP server, styled with the app's own brand. Tap a row to open it, then go back.</p></header>
<main>
${cards.map((c, i) => `<section><h2>${esc(c.app)}</h2><p class="ask">${esc(c.ask)}</p><iframe id="f${i}" sandbox="allow-scripts" style="height:${c.card.height}px"></iframe></section>`).join("\n")}
</main>
<footer>Real results captured ${new Date().toISOString().slice(0, 10)} from the public Kiwi.com, Cloudflare Docs and Firecrawl MCP servers.</footer>
<script>
const cards=${JSON.stringify(cards.map((c) => c.card.html)).replace(/<\//g, "<\\/")};
const frames=cards.map((html,i)=>{const f=document.getElementById('f'+i);f.srcdoc=html;
  f.onload=()=>f.contentWindow.postMessage({type:'voiceos:init',capabilities:{invokeTool:false},theme:{mode:'dark'},args:{}},'*');return f});
addEventListener('message',(e)=>{const m=e.data||{};const f=frames.find(x=>x.contentWindow===e.source);if(!f)return;
  if(m.type==='voiceos:resize')f.style.height=Math.min(420,m.height)+'px';
  if(m.type==='voiceos:openUrl'&&String(m.url).startsWith('https://'))window.open(m.url,'_blank','noopener');
  if(m.type==='voiceos:invokeTool')f.contentWindow.postMessage({type:'voiceos:toolResult',requestId:m.requestId,status:'failed',error:'Static demo'},'*');
});
</script></html>`;
mkdirSync("docs", { recursive: true });
writeFileSync("docs/index.html", page);
console.log("wrote docs/index.html", page.length, "chars");
