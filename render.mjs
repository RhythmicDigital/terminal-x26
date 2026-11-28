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
.av{width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font:700 12px -apple-system,system-ui,sans-serif;color:#fff;background:var(--accent);flex:none}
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
</style>`;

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
      return `<div class="row"><div class="av">${esc(initials(t))}</div><div class="tx"><div class="t">${esc(clip(t, 48))}</div>`
        + `${b.subtitle ? `<div class="s">${esc(clip(show(pick(r, b.subtitle)), 56))}</div>` : ""}</div>`
        + `<div class="rt">${badge ? `<span class="bd ${tone(badge)}">${esc(clip(badge, 18))}</span>` : ""}${time ? `<span class="tm">${esc(time)}</span>` : ""}</div></div>`;
    }).join("");
    return { html: `<div>${html}</div>`, h: shown.length * 47, count: rows.length };
  }
  if (spec.layout === "detail") {
    const t = show(pick(data, b.title)); const sub = show(pick(data, b.subtitle));
    const chips = [show(pick(data, b.badge)), relTime(pick(data, b.time))].filter(Boolean);
    const stats = (b.stats || []).map((k) => [k, pick(data, k)]).filter(([, v]) => v != null).slice(0, 4)
      .map(([k, v]) => `<div class="st"><div class="sv">${esc(clip(Array.isArray(v) ? v.length : show(v), 10))}</div><div class="sl">${esc(clip(label(k), 16))}</div></div>`).join("");
    const n = Math.min(4, (b.stats || []).filter((k) => pick(data, k) != null).length);
    return { html: `<div class="hero">${esc(clip(t || spec.label, 44))}</div>${sub ? `<div class="s">${esc(clip(sub, 60))}</div>` : ""}`
      + `${chips.length ? `<div class="chips">${chips.map((c) => `<span class="bd ${tone(c)}">${esc(clip(c, 24))}</span>`).join("")}</div>` : ""}`
      + `${stats ? `<div class="sts" style="grid-template-columns:repeat(${n},1fr)">${stats}</div>` : ""}`, h: 34 + (sub ? 18 : 0) + (chips.length ? 26 : 0) + (stats ? 62 : 0) };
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
  const main = body(spec, data, image);
  const head = header(spec, brand, spec.layout === "board" ? main.count : null);
  let html = shell.replace("{{BODY}}", `${css}<div class="k-cwrap"><div class="c">${head.html}${main.html}</div></div><div class="k-rim" aria-hidden="true"></div>`);
  if (brand?.accent) html = html.replace(/--accent:#[0-9a-fA-F]{6};--accent-light:#[0-9a-fA-F]{6}/, `--accent:${brand.accent};--accent-light:${brand.accent}`);
  if (html.length > MAX_CHARS) return image ? renderCard(spec, data, brand, null) : null;
  return { type: "widget", html, height: Math.min(MAX_HEIGHT, Math.max(80, 24 + head.h + main.h)), label: spec.label };
}
