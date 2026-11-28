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
