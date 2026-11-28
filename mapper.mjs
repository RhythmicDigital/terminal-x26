// Deterministic MCP -> VoiceOS card mapping. No LLM, no network.
const ACTION_WORDS = /^(send|create|add|delete|remove|update|set|post|write|submit|book|pay|move|archive|cancel|trigger|toggle|start|stop|run|enable|disable|gzip)/i;
const clip = (value, max) => {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
};
const title = (name) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export function isAction(tool) {
  return ACTION_WORDS.test(tool.name) || tool.annotations?.destructiveHint === true;
}

// inputSchema -> form spec (what the user approves before an action runs)
export function formSpec(schema = {}) {
  const required = new Set(schema.required || []);
  return Object.entries(schema.properties || {}).map(([key, prop]) => {
    const field = { key, label: clip(prop.title || title(key), 40), required: required.has(key) };
    if (Array.isArray(prop.enum)) return { ...field, kind: "select", options: prop.enum.map(String) };
    if (prop.type === "boolean") return { ...field, kind: "toggle" };
    if (prop.type === "array") return { ...field, kind: "chips" };
    if (prop.type === "number" || prop.type === "integer") return { ...field, kind: "text", numeric: true };
    if (/password|secret|token/i.test(key)) return { ...field, kind: "password" };
    const long = prop.type === "string" && /message|body|text|content|description|note/i.test(key);
    return { ...field, kind: "text", multiline: long };
  });
}

// form spec -> VoiceOS confirmation UiView
export function confirmationView(tool, fields) {
  const kinds = { text: "textField", select: "select", toggle: "toggle", chips: "chips", password: "passwordField" };
  const inputs = fields.map((f) => ({
    type: kinds[f.kind], bind: `{{${f.key}}}`, label: f.label, required: f.required || undefined,
    ...(f.kind === "select" ? { options: f.options.map((o) => ({ label: clip(o, 40), value: o })) } : {}),
    ...(f.multiline ? { multiline: true } : {}),
  }));
  return {
    schemaVersion: 1,
    root: {
      type: "card", title: clip(tool.title || title(tool.name), 60),
      children: inputs.length ? inputs : [{ type: "text", text: "Run this action?" }],
      footer: [{ type: "actions", items: [{ label: "Cancel", role: "cancel" }, { label: "Run", role: "confirm", color: "accent" }] }],
    },
  };
}

function pickTitle(row) {
  const keys = Object.keys(row);
  const named = keys.find((k) => /^(title|name|subject|label)$/i.test(k)) || keys.find((k) => /name$/i.test(k) && typeof row[k] === "string");
  if (named) return [named, String(row[named])];
  const first = keys.find((k) => typeof row[k] === "string" && !/id$/i.test(k));
  return first ? [first, String(row[first])] : ["id", String(row.id ?? JSON.stringify(row))];
}

function pickSubtitle(row, used) {
  const key = Object.keys(row).find((k) => k !== used && typeof row[k] === "string" && !/(^id|Id)$/.test(k)
    && !/^\d{4}-\d{2}-\d{2}T/.test(row[k]));
  return key ? String(row[key]) : null;
}

// sample result -> card type + glance blocks (1-3 blocks, caps from the docs)
export function cardFor(toolTitle, data) {
  const header = { type: "header", title: clip(toolTitle, 60) };
  if (Array.isArray(data) && data.length && data.every((r) => r && typeof r === "object")) {
    const rows = data.slice(0, 6).map((r) => {
      const [key, value] = pickTitle(r);
      const sub = pickSubtitle(r, key);
      return { title: clip(value, 60), ...(sub ? { subtitle: clip(sub, 72) } : {}) };
    });
    return { kind: "list", blocks: [header, { type: "list", rows }] };
  }
  if (Array.isArray(data) && data.length) {
    return { kind: "list", blocks: [header, { type: "list", rows: data.slice(0, 6).map((v) => ({ title: clip(v, 60) })) }] };
  }
  if (typeof data === "number") {
    return { kind: "stat", blocks: [header, { type: "stats", items: [{ label: clip(toolTitle, 48), value: clip(data.toLocaleString(), 20) }] }] };
  }
  if (data && typeof data === "object") {
    const nums = Object.entries(data).filter(([, v]) => typeof v === "number");
    if (nums.length && nums.length === Object.keys(data).length && nums.length <= 3) {
      return { kind: "stat", blocks: [header, { type: "stats", items: nums.map(([k, v]) => ({ label: clip(title(k), 48), value: clip(v.toLocaleString(), 20) })) }] };
    }
    const pairs = Object.entries(data).filter(([, v]) => v != null && typeof v !== "object").slice(0, 5)
      .map(([k, v]) => [clip(title(k), 32), clip(v, 64)]);
    if (pairs.length) return { kind: "keyValue", blocks: [header, { type: "keyValue", pairs }] };
  }
  return { kind: "text", blocks: [header, { type: "keyValue", pairs: [["Result", clip(typeof data === "string" ? data : JSON.stringify(data), 64) || "Done"]] }] };
}

// MCP CallToolResult -> plain data the mapper understands
export function resultData(result) {
  const texts = (result?.content || []).filter((c) => c.type === "text").map((c) => c.text);
  if (result?.structuredContent) return result.structuredContent;
  if (texts.length === 1) {
    try { return JSON.parse(texts[0]); } catch { return texts[0]; }
  }
  return texts.length ? texts : result;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Same card, rendered as a sandboxed widget (the form Studio-built integrations use).
export function widgetFor(card) {
  const [header, body] = card.blocks;
  let inner = "";
  if (body.type === "list") inner = body.rows.map((r) => `<div class="r"><div class="t">${esc(r.title)}</div>${r.subtitle ? `<div class="s">${esc(r.subtitle)}</div>` : ""}</div>`).join("");
  else if (body.type === "keyValue") inner = body.pairs.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");
  else if (body.type === "stats") inner = `<div class="st">${body.items.map((i) => `<div><div class="v">${esc(i.value)}</div><div class="s">${esc(i.label)}</div></div>`).join("")}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{font:13px/1.4 -apple-system,system-ui,sans-serif;color:rgba(255,255,255,.95);background:transparent;padding:13px 15px}
.h{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.5);margin-bottom:8px}
.r{padding:7px 0;border-top:1px solid rgba(255,255,255,.08)}.r:first-of-type{border-top:0}.t{font-size:14px;font-weight:590}
.s{font-size:11.5px;color:rgba(255,255,255,.5)}.kv{display:flex;justify-content:space-between;padding:3px 0;font-size:12.5px}
.kv span{color:rgba(255,255,255,.5)}.st{display:flex;gap:18px}.v{font-size:24px;font-weight:600}
</style></head><body><div class="h">${esc(header.title)}</div>${inner}</body></html>`;
  const height = body.type === "list" ? 44 + body.rows.length * (body.rows.some((r) => r.subtitle) ? 52 : 34)
    : body.type === "keyValue" ? 50 + body.pairs.length * 25 : 104;
  return { type: "widget", html, height: Math.min(420, Math.max(90, height)), label: header.title };
}
