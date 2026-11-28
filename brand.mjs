// Reads an app's brand from its own website once, at compile time: accent color, logo, name.
const TIMEOUT = 6000;

async function get(url, as = "text") {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(TIMEOUT), headers: { "User-Agent": "mcp-voiceos-compiler" } });
  if (!res.ok) throw new Error(`${res.status}`);
  return { url: res.url, body: as === "bytes" ? Buffer.from(await res.arrayBuffer()) : await res.text(), type: res.headers.get("content-type") || "" };
}

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Saturated, mid-brightness colors read as brand colors; near-gray, black and white don't.
function isBrandish(hex) {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const light = (max + min) / 510;
  return max - min > 70 && light > 0.25 && light < 0.8;
}

export function pickAccent(html) {
  const meta = html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{6})/i)?.[1];
  if (meta && isBrandish(meta)) return meta.toUpperCase();
  const counts = {};
  for (const m of html.matchAll(/#[0-9a-fA-F]{6}\b/g)) counts[m[0].toUpperCase()] = (counts[m[0].toUpperCase()] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([c]) => c).find(isBrandish) || null;
}

export function rootSite(mcpUrl) {
  const host = new URL(mcpUrl).hostname.split(".");
  return `https://${host.slice(-2).join(".")}`;
}

export async function readBrand(site) {
  const brand = { site, accent: "#5B7CFA", logoDataUri: null, siteName: null };
  try {
    const page = await get(site);
    brand.site = page.url;
    brand.accent = pickAccent(page.body) || brand.accent;
    brand.siteName = (page.body.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{1,40})/i)?.[1]
      || page.body.match(/<title>([^<|–:-]{1,40})/i)?.[1] || "").trim() || null;
    const icon = page.body.match(/<link[^>]+rel=["']apple-touch-icon["'][^>]+href=["']([^"']+)/i)?.[1]
      || page.body.match(/<link[^>]+rel=["']icon["'][^>]+href=["']([^"']+\.png[^"']*)/i)?.[1];
    if (icon) {
      const img = await get(new URL(icon, page.url).href, "bytes");
      if (img.body.length < 60_000) brand.logoDataUri = `data:${img.type.split(";")[0] || "image/png"};base64,${img.body.toString("base64")}`;
    }
  } catch { /* keep defaults: the compile must never fail because a website is down */ }
  return brand;
}
