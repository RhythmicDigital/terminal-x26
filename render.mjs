// Deterministic renderer: design spec + real result data + brand -> a VoiceOS widget card.
// The AI design pass only picks a layout and field bindings; it never writes HTML.
import { readFileSync } from "node:fs";

export const LAYOUTS = ["board", "detail", "media", "alert", "metrics", "text"];
const MAX_HEIGHT = 420;
const MAX_CHARS = 280_000;
const shell = readFileSync(new URL("./kit-shell.html", import.meta.url), "utf8");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clip = (s, n) => { const t = String(s ?? ""); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const pick = (obj, path) => (path ? String(path).split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj) : undefined);

// Objects in a field (e.g. typeOfLoss: { name: "Water" }) show their most readable string.
export function show(value) {
  if (value == null || value === "") return "";
  if (typeof value === "number" && !Number.isInteger(value)) return value > 0 && value < 1 ? `${Math.round(value * 100)}%` : String(+value.toFixed(2));
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value)) return `${value.length}`;
  for (const k of ["name", "label", "title", "type", "value", "status"]) if (typeof value[k] === "string") return value[k];
  return String(Object.values(value).find((v) => typeof v === "string") ?? "");
}

export function relTime(value, now = Date.now()) {
  if (value == null || value === "") return "";
  const num = typeof value === "number" ? value : /^\d{9,13}$/.test(String(value)) ? Number(value) : null;
  const t = num != null ? (num < 1e12 ? num * 1000 : num) : Date.parse(value);
  if (!Number.isFinite(t)) return show(value);
  const days = Math.round((now - t) / 86_400_000);
  if (Math.abs(days) < 1) return "today";
  if (days > 0) return days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : new Date(t).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
  return `in ${-days} days`;
}

const css = `<style>
.c{padding:14px 16px 12px;display:flex;flex-direction:column;gap:10px}
.hd{display:flex;align-items:center;gap:8px}.lg{width:20px;height:20px;border-radius:6px;object-fit:cover}
.dot{width:9px;height:9px;border-radius:50%;background:var(--accent)}
.hl{font:600 11px -apple-system,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3);flex:1}
.ct{font:600 11px -apple-system,system-ui,sans-serif;color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,transparent);padding:2px 8px;border-radius:99px}
.row{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line)}.row:first-child{border-top:0}
.av{width:30px;height:30px;border-radius:9px;object-fit:cover;display:flex;align-items:center;justify-content:center;font:700 12px -apple-system,system-ui,sans-serif;color:#fff;background:var(--accent);flex:none}
.tx{flex:1;min-width:0}.t{font:600 14px -apple-system,system-ui,sans-serif;color:var(--ink-1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.s{font:12px -apple-system,system-ui,sans-serif;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rt{display:flex;flex-direction:column;align-items:flex-end;gap:3px;flex:none}
.bd{font:600 10.5px -apple-system,system-ui,sans-serif;padding:2px 7px;border-radius:99px;color:var(--accent);background:color-mix(in srgb,var(--accent) 16%,transparent)}
.bd.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 16%,transparent)}.bd.good{color:var(--good);background:color-mix(in srgb,var(--good) 16%,transparent)}
.tm{font:11px -apple-system,system-ui,sans-serif;color:var(--ink-4)}
.hero{font:700 19px -apple-system,system-ui,sans-serif;color:var(--ink-1);line-height:1.2}.chips{display:flex;gap:6px;flex-wrap:wrap}
.sts{display:grid;gap:8px}
.st{background:var(--fill-1);border-radius:12px;padding:8px 9px;min-width:0}.sv{font:700 18px -apple-system,system-ui,sans-serif;color:var(--ink-1)}.sl{font:11px -apple-system,system-ui,sans-serif;color:var(--ink-3)}
.img{width:100%;max-height:250px;object-fit:cover;border-radius:14px;display:block}
.em{font:13px -apple-system,system-ui,sans-serif;color:var(--ink-3);padding:6px 0}
.tap{cursor:pointer;border-radius:10px;transition:background .12s}.tap:hover{background:var(--fill-1)}.row.tap{margin:0 -6px;padding:8px 6px}
.cv{color:var(--ink-4);font:600 16px -apple-system,system-ui,sans-serif;margin-left:2px}
.st.tap{outline:1px solid color-mix(in srgb,var(--accent) 45%,transparent)}.st.tap .sl::after{content:" ›";color:var(--accent)}
.lks{display:flex;gap:6px;flex-wrap:wrap}.lk{font:600 12px -apple-system,system-ui,sans-serif;color:var(--accent);background:var(--fill-1);border:1px solid var(--line);border-radius:99px;padding:5px 11px;cursor:pointer}
.nav{margin-bottom:-2px}.bk{font:600 12px -apple-system,system-ui,sans-serif;color:var(--accent);background:none;border:0;padding:2px 0;cursor:pointer}
.gal{position:relative;touch-action:pan-y;user-select:none;-webkit-user-select:none}.gal img{-webkit-user-drag:none;user-select:none;pointer-events:none}.gb{position:absolute;top:50%;transform:translateY(-50%);width:32px;height:32px;border-radius:50%;border:0;background:rgba(0,0,0,.45);color:#fff;font:600 18px -apple-system,system-ui,sans-serif;cursor:pointer}
.gp{left:8px}.gn{right:8px}.gc{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);font:600 11px -apple-system,system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.5);padding:2px 9px;border-radius:99px}
.kvs{display:flex;flex-direction:column;gap:2px}.kvr{display:flex;justify-content:space-between;gap:10px;font:12.5px -apple-system,system-ui,sans-serif;padding:3px 0;border-top:1px solid var(--line)}
.kvr span{color:var(--ink-3)}.kvr b{color:var(--ink-1);font-weight:590;text-align:right}a.lk{text-decoration:none;display:inline-block}
.c.busy{opacity:.55;pointer-events:none}.msg{font:12px -apple-system,system-ui,sans-serif;color:var(--ink-3)}
</style>`;

// Runs inside the card. Taps call this integration's own tools through the VoiceOS widget bridge
// (window.voiceos.invokeTool) and swap the returned card in place, so the user can navigate without speaking.
// Any failure leaves the static card as it was.
const RUNTIME = `<script>(function(){try{
var root=document.querySelector('.c');if(!root)return;
var stack=[],busy=false,gal=null,cache={};
function can(){return !!(window.voiceos&&window.voiceos.canInvokeTools&&window.voiceos.invokeTool)}
function note(t){var n=root.querySelector('.msg');if(!n){n=document.createElement('div');n.className='msg';root.appendChild(n)}n.textContent=t}
function findHtml(v,d){if(v==null||d>14)return null;
 if(typeof v==='string'){if(v.indexOf('class="c"')>-1)return v;var s=v.trim();if(s[0]==='{'||s[0]==='['){try{return findHtml(JSON.parse(s),d+1)}catch(e){}}return null}
 if(typeof v==='object'){for(var k in v){var h=findHtml(v[k],d+1);if(h)return h}}return null}
function view(res){var html=findHtml(res&&res.result,0);if(!html)return null;var c=new DOMParser().parseFromString(html,'text/html').querySelector('.c');return c?c.innerHTML:null}
function bar(){return '<div class="nav"><button class="bk" data-back>\u2039 Back</button></div>'}
function call(name,args){if(busy)return Promise.resolve(null);if(!can()){note('Ask VoiceOS to open this');return Promise.resolve(null)}
 busy=true;root.classList.add('busy');var done=function(){busy=false;root.classList.remove('busy')};
 var a2={};for(var k in args)a2[k]=args[k];a2.__view=1;return window.voiceos.invokeTool(name,a2).then(function(r){done();
  if(!r||r.status!=='completed'){note(r&&r.status==='cancelled'?'Cancelled':(r&&r.error)||'Could not load');return null}
  if(r.resultOmitted){note('Too large to show here');return null}
  var v=view(r);if(!v)note('Could not read the result');return v},function(){done();note('Could not load');return null})}
function photoHtml(inner){var t=document.createElement('div');t.innerHTML=inner||'';var img=t.querySelector('img.img'),hd=t.querySelector('.hd');
 return bar()+(hd?hd.outerHTML:'')+'<div class="gal">'+(img?img.outerHTML:'<div class="em">No image</div>')
  +(gal.ids.length>1?'<button class="gb gp" data-gnav="-1">\u2039</button><button class="gb gn" data-gnav="1">\u203a</button>':'')
  +'<div class="gc">'+(gal.i+1)+' / '+gal.ids.length+'</div></div>'}
function load(i){if(!gal)return;var id=gal.ids[i];gal.i=i;
 if(cache[id]){root.innerHTML=photoHtml(cache[id]);return}
 var a={};a[gal.arg]=id;call(gal.tool,a).then(function(v){if(v){cache[id]=v;if(gal&&gal.ids[gal.i]===id)root.innerHTML=photoHtml(v)}})}
function step(d){if(!gal||busy||gal.ids.length<2)return;load((gal.i+d+gal.ids.length)%gal.ids.length)}
document.addEventListener('click',function(e){var el=e.target;
 for(;el&&el!==document.body;el=el.parentNode){if(!el.hasAttribute)continue;
  if(el.hasAttribute('data-back')){e.preventDefault();var p=stack.pop();if(p){root.innerHTML=p.html;gal=p.gal}return}
  if(el.hasAttribute('data-local')){e.preventDefault();var tp=el.querySelector('template.dt');if(tp){stack.push({html:root.innerHTML,gal:gal});gal=null;root.innerHTML=bar()+tp.innerHTML}return}
  if(el.hasAttribute('data-gnav')){e.preventDefault();step(+el.getAttribute('data-gnav'));return}
  if(el.hasAttribute('data-gallery')){e.preventDefault();if(!can()){note('Ask VoiceOS to open this');return}
   var g=JSON.parse(el.getAttribute('data-gallery'));stack.push({html:root.innerHTML,gal:gal});gal={tool:g.tool,arg:g.arg,ids:g.ids,i:0};
   root.innerHTML=bar()+'<div class="em">Loading photo\u2026</div>';load(0);return}
  if(el.hasAttribute('data-tool')){e.preventDefault();var args=JSON.parse(el.getAttribute('data-args')||'{}');
   call(el.getAttribute('data-tool'),args).then(function(v){if(v){stack.push({html:root.innerHTML,gal:gal});gal=null;root.innerHTML=bar()+v}});return}}});
var sx=null;document.addEventListener('pointerdown',function(e){if(gal)sx=e.clientX});
document.addEventListener('pointerup',function(e){if(gal&&sx!=null){var dx=e.clientX-sx;sx=null;if(Math.abs(dx)>40)step(dx<0?1:-1)}});document.addEventListener('pointercancel',function(){sx=null});document.addEventListener('dragstart',function(e){e.preventDefault()});
var wl=0;document.addEventListener('wheel',function(e){if(!gal||Math.abs(e.deltaX)<=Math.abs(e.deltaY)||Math.abs(e.deltaX)<25)return;var t=Date.now();if(t-wl<450)return;wl=t;step(e.deltaX>0?1:-1)},{passive:true});
document.addEventListener('keydown',function(e){if(gal&&e.key==='ArrowRight')step(1);if(gal&&e.key==='ArrowLeft')step(-1)});
}catch(e){}})();<\/script>`;
const attr = (v) => esc(JSON.stringify(v));

// Flattens a record to readable label/value pairs for an in-card detail view (no extra tool call needed).
function facts(row, skip) {
  const out = [];
  const walk = (obj, prefix, depth) => {
    for (const [k, v] of Object.entries(obj || {})) {
      if (out.length >= 8 || skip.has(k) || /^(id|.*Id|imageId)$/.test(k)) continue;
      const key = prefix ? `${prefix} ${label(k).toLowerCase()}` : label(k);
      if (v && typeof v === "object" && !Array.isArray(v) && depth < 1) walk(v, label(k), depth + 1);
      else if (typeof v === "string" && /^https?:\/\//.test(v)) continue;
      else if (v != null && typeof v !== "object" && String(v).length) out.push([key, /time|date|At$/i.test(k) && Date.parse(v) ? new Date(v).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : /Seconds$/.test(k) && typeof v === "number" ? `${Math.floor(v / 3600)}h ${Math.round((v % 3600) / 60)}m` : show(v)]);
    }
  };
  walk(row, "", 0);
  return out;
}
const firstUrl = (row) => Object.values(row || {}).find((v) => typeof v === "string" && /^https:\/\//.test(v));
function localDetail(row, t, siteName) {
  const kv = facts(row, new Set()).map(([k, v]) => `<div class="kvr"><span>${esc(clip(k, 28))}</span><b>${esc(clip(v, 34))}</b></div>`).join("");
  const url = firstUrl(row);
  return `<div class="hero">${esc(clip(t, 44))}</div><div class="kvs">${kv}</div>`
    + (url ? `<div class="lks"><a class="lk" href="${esc(url)}">Open in ${esc(siteName || "app")} ›</a></div>` : "");
}

const initials = (s) => (String(s).match(/\b\w/g) || ["•"]).slice(0, 2).join("").toUpperCase();
const label = (k) => String(k).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const tone = (v) => (/fail|error|overdue|gap|missing|bad|late|open/i.test(v) ? "bad" : /done|complete|ok|paid|closed|dry/i.test(v) ? "good" : "");

function header(spec, brand, count) {
  const mark = brand?.logoDataUri ? `<img class="lg" src="${brand.logoDataUri}" alt="">` : `<span class="dot"></span>`;
  return { html: `<div class="hd">${mark}<span class="hl">${esc(clip(spec.label, 40))}</span>${count != null ? `<span class="ct">${count}</span>` : ""}</div>`, h: 28 };
}

function items(spec, data) {
  if (Array.isArray(data)) return data;
  const at = pick(data, spec.bind?.items);
  if (Array.isArray(at)) return at;
  const first = data && typeof data === "object" && Object.values(data).find((v) => Array.isArray(v) && v.some((x) => x && typeof x === "object"));
  return first || [];
}

function body(spec, data, image) {
  const b = spec.bind || {};
  if (spec.layout === "media") {
    if (!image) return { html: `<div class="em">${esc(spec.empty || "No image")}</div>`, h: 30 };
    const cap = show(pick(data, b.title));
    return { html: `<img class="img" src="${image}" alt="">${cap ? `<div class="s">${esc(clip(cap, 60))}</div>` : ""}`, h: 236 };
  }
  if (spec.layout === "board") {
    const rows = items(spec, data);
    if (!rows.length) return { html: `<div class="em">${esc(spec.empty || "Nothing here yet")}</div>`, h: 30, count: 0 };
    const shown = rows.slice(0, 5);
    const html = shown.map((r) => {
      const t = show(pick(r, b.title)) || show(r);
      const badge = show(pick(r, b.badge)); const time = relTime(pick(r, b.time));
      const local = !spec.rowLink && r && typeof r === "object" && facts(r, new Set()).length >= 3;
      const link = spec.rowLink && r && r[spec.rowLink.from] != null
        ? ` data-tool="${esc(spec.rowLink.tool)}" data-args="${attr({ [spec.rowLink.arg]: r[spec.rowLink.from] })}"`
        : local ? ` data-local` : "";
      const avatar = /^[\d$€£¥]/.test(t) && spec.logo ? `<img class="av" src="${spec.logo}" alt="">` : `<div class="av">${esc(initials(t))}</div>`;
      return `<div class="row${link ? " tap" : ""}"${link}>${avatar}<div class="tx"><div class="t">${esc(clip(t, 48))}</div>`
        + `${b.subtitle ? `<div class="s">${esc(clip(show(pick(r, b.subtitle)), 56))}</div>` : ""}</div>`
        + `<div class="rt">${badge ? `<span class="bd ${tone(badge)}">${esc(clip(badge, 18))}</span>` : ""}${time ? `<span class="tm">${esc(time)}</span>` : ""}</div>${link ? `<span class="cv">›</span>` : ""}`
        + `${local ? `<template class="dt">${localDetail(r, t, spec.siteName)}</template>` : ""}</div>`;
    }).join("");
    return { html: `<div>${html}</div>`, h: shown.length * 47, count: rows.length };
  }
  if (spec.layout === "detail") {
    const t = show(pick(data, b.title)); const sub = show(pick(data, b.subtitle));
    const chips = [show(pick(data, b.badge)), relTime(pick(data, b.time))].filter(Boolean);
    const g = spec.gallery;
    const galIds = g && Array.isArray(pick(data, g.items)) ? pick(data, g.items).map((x) => x && x[g.from]).filter((x) => x != null).slice(0, 500) : [];
    const galAttr = galIds.length ? ` data-gallery="${attr({ tool: g.tool, arg: g.arg, ids: galIds })}"` : "";
    const statKeys = (b.stats || []).filter((k) => pick(data, k) != null).slice(0, 4);
    if (galAttr && !statKeys.includes(g.items)) statKeys.splice(Math.min(statKeys.length, 3), statKeys.length >= 4 ? 1 : 0, g.items);
    const stats = statKeys.map((k) => [k, pick(data, k)])
      .map(([k, v]) => { const tap = galAttr && k === g.items;
        return `<div class="st${tap ? " tap" : ""}"${tap ? galAttr : ""}><div class="sv">${esc(clip(Array.isArray(v) ? v.length : show(v), 10))}</div><div class="sl">${esc(clip(label(k), 16))}</div></div>`; }).join("");
    const n = statKeys.length;
    const links = (spec.links || []).filter((l) => pick(data, l.from) != null).slice(0, 3)
      .map((l) => `<button class="lk" data-tool="${esc(l.tool)}" data-args="${attr({ [l.arg]: pick(data, l.from) })}">${esc(clip(l.label, 24))} ›</button>`).join("");
    return { html: `<div class="hero">${esc(clip(t || spec.label, 44))}</div>${sub ? `<div class="s">${esc(clip(sub, 60))}</div>` : ""}`
      + `${chips.length ? `<div class="chips">${chips.map((c) => `<span class="bd ${tone(c)}">${esc(clip(c, 24))}</span>`).join("")}</div>` : ""}`
      + `${stats ? `<div class="sts" style="grid-template-columns:repeat(${n},1fr)">${stats}</div>` : ""}`
      + `${links ? `<div class="lks">${links}</div>` : ""}`, h: 34 + (sub ? 18 : 0) + (chips.length ? 26 : 0) + (stats ? 62 : 0) + (links ? 38 : 0) };
  }
  if (spec.layout === "alert") {
    const list = pick(data, b.items);
    const arr = Array.isArray(list) ? list : [];
    const kinds = [...new Set(arr.map((x) => label(show(pick(x, b.badge) ?? x))))].slice(0, 3);
    const ok = arr.length === 0;
    return { html: `<div class="hero">${ok ? "All clear" : `${arr.length} ${esc(clip(spec.alertNoun || "issues", 20))}`}</div>`
      + `<div class="chips">${ok ? `<span class="bd good">No gaps</span>` : kinds.map((k) => `<span class="bd bad">${esc(clip(k, 24))}</span>`).join("")}</div>`, h: 70 };
  }
  if (spec.layout === "metrics") {
    const stats = (b.stats || []).map((k) => [k, pick(data, k)]).filter(([, v]) => v != null).slice(0, 4)
      .map(([k, v]) => `<div class="st"><div class="sv">${esc(clip(Array.isArray(v) ? v.length : show(v), 10))}</div><div class="sl">${esc(clip(label(k), 16))}</div></div>`).join("");
    return { html: stats ? `<div class="sts" style="grid-template-columns:repeat(${Math.min(4, (b.stats || []).length)},1fr)">${stats}</div>` : `<div class="em">${esc(spec.empty || "No numbers yet")}</div>`, h: stats ? 64 : 30 };
  }
  const text = typeof data === "string" ? data : show(pick(data, b.title)) || JSON.stringify(data);
  return { html: `<div class="s" style="white-space:normal">${esc(clip(text, 220))}</div>`, h: 60 };
}

// Returns a VoiceOS `widget` glance block, or null if the spec can't be rendered (caller falls back).
export function renderCard(spec, data, brand, image = null) {
  if (!spec || !LAYOUTS.includes(spec.layout)) return null;
  spec = { ...spec, siteName: clip(brand?.siteName || "", 20), logo: brand?.logoDataUri || null };
  const main = body(spec, data, image);
  const head = header(spec, brand, spec.layout === "board" ? main.count : null);
  let html = shell.replace("{{BODY}}", `${css}<div class="k-cwrap"><div class="c">${head.html}${main.html}</div></div><div class="k-rim" aria-hidden="true"></div>${RUNTIME}`);
  if (brand?.accent) html = html.replace(/--accent:#[0-9a-fA-F]{6};--accent-light:#[0-9a-fA-F]{6}/, `--accent:${brand.accent};--accent-light:${brand.accent}`);
  if (html.length > MAX_CHARS) return image ? renderCard(spec, data, brand, null) : null;
  return { type: "widget", html, height: Math.min(MAX_HEIGHT, Math.max(80, 24 + head.h + main.h)), label: spec.label };
}
