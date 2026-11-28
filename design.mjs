// AI design pass: one Claude call per server, at compile time. Input is a compact app profile
// (tool purposes + result shapes, no values) plus the brand; output is a per-tool design spec.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LAYOUTS } from "./render.mjs";

// Keys and types only, so no customer values ever leave the machine.
export function shape(value, depth = 0) {
  if (depth > 5) return typeof value;
  if (Array.isArray(value)) return value.length ? [shape(value[0], depth + 1)] : [];
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).slice(0, 25).map(([k, v]) => [k, shape(v, depth + 1)]));
  return value === null ? "null" : typeof value;
}

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["tools"],
  properties: { tools: { type: "array", items: {
    type: "object", additionalProperties: false, required: ["tool", "layout", "label", "bind"],
    properties: {
      tool: { type: "string" },
      layout: { type: "string", enum: LAYOUTS },
      label: { type: "string" },
      empty: { type: "string" },
      alertNoun: { type: "string" },
      bind: { type: "object", additionalProperties: false, properties: {
        items: { type: "string" }, title: { type: "string" }, subtitle: { type: "string" },
        badge: { type: "string" }, time: { type: "string" }, stats: { type: "array", items: { type: "string" } },
      } },
    },
  } } },
};

const PROMPT = (profile) => `You design result cards for a voice assistant's notch (a 388px-wide, glanceable card, read in 2 seconds).
For each tool below, choose ONE layout and map fields from its result shape. Use only keys that exist in the shape (dot paths allowed, e.g. "sourceData.rooms").
Layouts:
- board: a list of records. bind.items = path to the array ("" if the result itself is the array); title, subtitle, badge (a category/status), time (a date).
- detail: one record. title, subtitle, badge, time, stats = keys of counts/arrays/numbers worth showing (max 4).
- media: the tool returns an image. title = caption key if any.
- alert: the useful signal is a list of problems. bind.items = that array; bind.badge = key naming each problem's kind; alertNoun e.g. "documentation gaps".
- metrics: a few numbers. stats = numeric keys.
- text: nothing better fits.
label: a short card title in the app's own words (max 28 chars, Title Case, no tool names like get_job).
empty: friendly text when there is no data.
Prefer what a field worker on the go wants to see first. Return every tool.

App profile:
${JSON.stringify(profile, null, 1)}`;

function runClaude(prompt) {
  const cwd = mkdtempSync(join(tmpdir(), "design-"));
  return new Promise((resolve, reject) => {
    const child = execFile("claude", ["-p", "--model", "sonnet", "--output-format", "json", "--json-schema", JSON.stringify(SCHEMA), "--tools", ""],
      { cwd, timeout: 120_000, maxBuffer: 4_000_000, env: { ...process.env, PATH: `/usr/local/bin:/opt/homebrew/bin:${process.env.PATH}` } },
      (error, stdout) => { rmSync(cwd, { recursive: true, force: true }); error ? reject(error) : resolve(stdout); });
    child.stdin.end(prompt);
  });
}

// Drops bindings to keys the shape doesn't have, so a bad suggestion can't break rendering.
function validKey(shape, path) {
  if (!path) return true;
  let node = Array.isArray(shape) ? shape[0] : shape;
  for (const part of String(path).split(".")) {
    if (Array.isArray(node)) node = node[0];
    if (!node || typeof node !== "object" || !(part in node)) return false;
    node = node[part];
  }
  return true;
}

export async function designCards(profile) {
  const out = JSON.parse(await runClaude(PROMPT(profile)));
  const specs = out.structured_output?.tools;
  if (!Array.isArray(specs)) throw new Error("no design returned");
  const result = {};
  for (const tool of profile.tools) {
    const spec = specs.find((s) => s.tool === tool.name);
    if (!spec || !LAYOUTS.includes(spec.layout)) continue;
    const listLayout = spec.layout === "board" || spec.layout === "alert";
    const scope = listLayout && spec.bind.items ? spec.bind.items : null;
    const inner = scope ? scope.split(".").reduce((n, k) => (n && typeof n === "object" ? n[k] : undefined), tool.result) : tool.result;
    const keysOk = ["title", "subtitle", "badge", "time"].every((k) => validKey(inner ?? tool.result, spec.bind[k]))
      && (spec.bind.stats || []).every((k) => validKey(tool.result, k));
    if (keysOk || tool.result == null) result[tool.name] = spec;
  }
  return result;
}

// Samples read tools once (chaining ids from earlier results into tools that need them) to learn result shapes.
export async function sampleServer(client, tools, { isAction, resultData, timeoutMs = 6000, examples = {} }) {
  const timed = (p) => Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs))]);
  const known = {};
  const noteIds = (data) => {
    const rows = Array.isArray(data) ? data : data && typeof data === "object" ? [data] : [];
    const row = rows.find((r) => r && typeof r === "object");
    if (row?.id != null) known.id = row.id;
    for (const [k, v] of Object.entries(row || {})) if (Array.isArray(v) && v[0]?.id != null) known[k] = v[0].id;
  };
  const argsFor = (tool) => {
    if (examples[tool.name]) return examples[tool.name];
    const args = {};
    for (const key of tool.inputSchema?.required || []) {
      const plural = `${key.replace(/Id$/, "")}s`;
      const hit = known[plural] ?? (!(plural in known) ? known.id : undefined);
      if (hit == null) return null;
      args[key] = hit;
    }
    return args;
  };
  const raw = {};
  for (const tool of [...tools].sort((a, b) => (a.inputSchema?.required || []).length - (b.inputSchema?.required || []).length)) {
    if (isAction(tool)) continue;
    const args = argsFor(tool);
    if (!args) continue;
    try {
      const result = await timed(client.callTool({ name: tool.name, arguments: args }));
      if (result.isError) continue;
      const img = (result.content || []).find((c) => c.type === "image" && c.data);
      raw[tool.name] = { data: resultData(result), image: img ? `data:${img.mimeType || "image/jpeg"};base64,${img.data}` : null };
      noteIds(raw[tool.name].data);
    } catch { /* unknown shape */ }
  }
  const profile = { tools: tools.filter((t) => !isAction(t)).map((t) => ({ name: t.name, purpose: (t.description || "").slice(0, 200),
    result: raw[t.name] ? shape(raw[t.name].data) : t.outputSchema?.properties ? shape(t.outputSchema.properties) : null,
    returnsImage: Boolean(raw[t.name]?.image) })) };
  return { profile, raw };
}

// Navigation between cards, found from the same id chaining (no AI): a list row opens its record,
// a record opens related tools, and a record's photo list becomes a swipeable gallery.
export function discoverLinks(tools, raw, design) {
  for (const target of tools) {
    const req = target.inputSchema?.required || [];
    if (req.length !== 1 || !/Id$/.test(req[0])) continue;
    const arg = req[0]; const base = arg.slice(0, -2).toLowerCase();
    for (const src of tools) {
      const spec = design[src.name]; const data = raw[src.name]?.data;
      if (!spec || src.name === target.name || data == null) continue;
      const plural = !Array.isArray(data) && typeof data === "object" && Array.isArray(data[`${base}s`]) ? `${base}s` : null;
      if (plural && raw[target.name]?.image && data[plural].some((x) => x?.id != null)) {
        spec.gallery = { items: plural, tool: target.name, arg, from: "id" };
        continue;
      }
      if (!src.name.toLowerCase().includes(base)) continue;
      if (Array.isArray(data) && spec.layout === "board" && data.some((r) => r?.id != null) && !spec.rowLink
        && design[target.name]?.layout === "detail") spec.rowLink = { tool: target.name, arg, from: "id" };
      else if (!Array.isArray(data) && typeof data === "object" && data.id != null && spec.layout === "detail")
        (spec.links ||= []).push({ label: design[target.name]?.label || target.name, tool: target.name, arg, from: "id" });
    }
  }
  return design;
}
