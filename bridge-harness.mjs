// Local stand-in for the VoiceOS notch: shows a compiled card in an iframe and answers
// voiceos:invokeTool by calling the compiled proxy, so taps, navigation and swipes can be tested.
// Usage: node bridge-harness.mjs out/<name> [startTool] [jsonArgs]   -> http://localhost:4778
import http from "node:http";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [dir = "out/bh-nav", start = "list_jobs", startArgs = "{}"] = process.argv.slice(2);
for (const line of (await import("node:fs")).readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const client = new Client({ name: "harness", version: "0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve(dir, "server.mjs")], env: { ...process.env } }));
const call = (name, args) => client.callTool({ name, arguments: args });
// Each page load runs the first tool again (retrying flaky empty results), so a refresh shows fresh data.
async function firstCard() {
  let card;
  for (let attempt = 0; attempt < 3; attempt++) {
    const first = await call(start, JSON.parse(startArgs));
    card = JSON.parse(first.content[0].text)._voiceos_glance.blocks[0];
    if (!/class="em"/.test(card.html)) break;
  }
  return card;
}

const pageFor = (card) => `<!doctype html><meta charset="utf-8"><title>Notch harness</title>
<style>body{margin:0;background:#0b0b0f;display:flex;justify-content:center;padding:30px}iframe{width:388px;border:0;border-radius:26px;background:#000}</style>
<iframe id="f" sandbox="allow-scripts" style="height:${card.height}px"></iframe>
<script>
const f=document.getElementById('f'); f.srcdoc=${JSON.stringify(card.html).replace(/<\//g, "<\\/")};
f.onload=()=>f.contentWindow.postMessage({type:'voiceos:init',capabilities:{invokeTool:true},theme:{mode:'dark'},args:{}},'*');
addEventListener('message',async(e)=>{const m=e.data||{};
 if(m.type==='voiceos:resize')f.style.height=Math.min(420,m.height)+'px';
 if(m.type==='voiceos:openUrl'&&String(m.url).startsWith('https://'))window.open(m.url,'_blank','noopener');
 if(m.type!=='voiceos:invokeTool')return;
 const r=await fetch('/call',{method:'POST',body:JSON.stringify({name:m.name,args:m.args})}).then(x=>x.json());
 const size=JSON.stringify(r.result||'').length; window.__last={name:m.name,size,status:r.status};
 f.contentWindow.postMessage({type:'voiceos:toolResult',requestId:m.requestId,status:r.status,result:size>131072?undefined:r.result,resultOmitted:size>131072,error:r.error},'*');
});
</script>`;
http.createServer(async (req, res) => {
  if (req.url === "/call") {
    let body = ""; for await (const c of req) body += c;
    const { name, args } = JSON.parse(body);
    try { res.end(JSON.stringify({ status: "completed", result: await call(name, args) })); }
    catch (e) { res.end(JSON.stringify({ status: "failed", error: String(e.message || e).slice(0, 200) })); }
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(pageFor(await firstCard()));
}).listen(4778, "127.0.0.1", () => console.log("Notch harness: http://localhost:4778"));
