# MCP → VoiceOS compiler (Terminal X26)

Turns any MCP server into an installable VoiceOS integration in seconds — deterministically, no agent guessing.

1. Connects to the server (stdio or Streamable HTTP) and reads `tools/list`.
2. Maps each tool's `inputSchema` to a VoiceOS confirmation card, and a sample result to a result card (list / key-value / stats).
3. Writes an integration folder: `voiceos.integration.json` + a proxy MCP server that adds `_voiceos_glance` cards to every result.

```bash
npm install
node compile.mjs out/everything-demo -- node node_modules/@modelcontextprotocol/server-everything/dist/index.js stdio
# Remote server with a bearer token read from .env.local (never committed):
node compile.mjs out/myapp --url https://example.com/api/mcp MYAPP_API_KEY
node e2e.mjs out/everything-demo   # manifest rule check + calls through the proxy
node preview.mjs                   # writes preview.html with fictional data
```

Install the generated folder in VoiceOS as a custom integration (stdio: `/bin/zsh run.sh`, cwd = the folder).
VoiceOS replaces `run.sh` with its standard launcher, which starts `server.ts`; the compiler emits that entry point.

See [PITCH.md](PITCH.md) for the demo plan.

## Compiler UI

```bash
node studio.mjs   # then open http://localhost:4777
```

Paste an MCP server URL, add its key if needed, and click Compile. Demo mode replaces customer data with fictional values, so the screen is safe to record.

## Cards inside VoiceOS

- **Result cards:** the compiled proxy attaches them to every result. A list result shows a `LIST_JOBS`-style card in the notch.
- **Confirmation cards:** run once after compiling, then fully quit and reopen VoiceOS:

```bash
node confirm-card.mjs "<VoiceOS custom-mcps folder>/<integration>/voiceos.integration.json" get_job
```

The card is generated from the tool's input schema and uses the VoiceOS widget kit (`kit-shell.html`). Say "Get details for Brighthammer job <real job id>" to see it.

## App-styled cards (brand + AI design pass)

`compile.mjs` and the Compiler UI now:

1. **Read the app's brand** from its own website (`brand.mjs`): theme color and logo. Use `--site https://example.com` to override.
2. **Sample read tools** once, chaining ids (`list_jobs` → `get_job` → `get_photo`), and keep only result **shapes**. No values leave the machine.
3. **Run one AI design pass** (`design.mjs`, through the local `claude -p` CLI) that picks a layout per tool: `board`, `detail`, `media`, `alert`, `metrics` or `text`, plus field bindings. The AI never writes HTML; bindings are validated against the real shape.
4. **Render deterministically** (`render.mjs`) with the VoiceOS widget kit, the brand accent and logo. Images from tools (e.g. `get_photo`) are embedded.

Pass `--no-design` to skip the AI step; cards fall back to the rule-based mapper. `node preview-design.mjs out/<name>` renders the designed cards with fictional data.

Timing: protocol compile stays under a second; the design pass takes about 30 s, once per server.

## Interactive cards (tap, navigate, swipe)

Cards work like a small app in the notch, with no extra voice turns:
- tap a job row to open its details
- tap **Photos** to open a gallery and swipe, or use ‹ › and the arrow keys
- open related tools such as the drying log
- **‹ Back** returns to the previous card

How it works:
- **Links:** found at compile time from id chaining (`discoverLinks` in `design.mjs`). Tools are marked `uiCallable`.
- **Navigation:** the card calls its own tools through `window.voiceos.invokeTool`, then swaps the returned card in place.
- **Result size:** large results are trimmed in the proxy to stay under VoiceOS's 131k widget-result limit.
- **Fallback:** if a host doesn't allow tool calls from cards, the static card stays as it was.

Test locally without VoiceOS: `node bridge-harness.mjs out/<name>`, then open http://localhost:4778.
