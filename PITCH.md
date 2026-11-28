# Pitch plan — MCP → VoiceOS Compiler (Terminal X26)

## One line
Studio takes 10+ minutes because an agent re-reads every MCP server and guesses. We compile it: any MCP server becomes a VoiceOS integration in under a second, built from its real tool definitions.

## The problem (real, from today)
- Our friend's startup, Brighthammer, has an MCP server. Integrating it with VoiceOS through Studio took 10+ minutes and still failed.
- Why: Studio's agent guessed the API. It generated 3 tools; only 1 matched the server. The real server has 4 tools (`list_jobs`, `get_job`, `get_drying_log`, `get_photo`) and uses Bearer auth.

## What we built
1. Connect to any MCP server (local stdio or remote HTTP, with an API key).
2. Read `tools/list` — the server's own definitions, no guessing.
3. Deterministic mapping, no LLM: input schema → confirmation card (text/select/toggle fields, required marks); result shape → result card (list / key-value / stats).
4. Emit an installable VoiceOS integration folder: manifest + proxy server that attaches cards to every result.

## Numbers we can show
| | Studio (agent) | Compiler |
|---|---|---|
| Time | 10+ min | 0.6 s (Brighthammer), 0.3–4.7 s (16-tool demo server) |
| Brighthammer tools | 3 guessed, 2 wrong | 4 / 4 real |
| LLM calls | many | 0 |

## 2-minute video
| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Studio spinning, then the failing Brighthammer integration | "Our friend's startup tried to put its app on VoiceOS. Studio took over ten minutes and still got the API wrong." |
| 0:20–0:50 | Terminal: `node compile.mjs out/brighthammer --url … BRIGHTHAMMER_API_KEY` → table of 4 tools, "compile time: 0.6s" | "We read the server's real tool definitions and compile them. No guessing, under a second." |
| 0:50–1:20 | VoiceOS: "Show my recent Brighthammer jobs" → real tool call | "VoiceOS now calls the real tools by voice." (Blur any real customer data.) |
| 1:20–1:45 | `preview.html` cards (fictional data) | "Every tool also gets a native card — list, details, stats — generated from the schema." |
| 1:45–2:00 | Architecture: MCP server → compiler → VoiceOS integration | "VoiceOS is the App Store for voice. We make every MCP server an app in one second." |

## Be honest on camera
- Result cards are shown as a preview. In our build, custom-integration result cards did not render in the notch yet; confirmation cards do. Say "rendering in the notch is next", don't fake it.
- Use fictional data on screen. Never show the API key or `.env.local`.

## Rubric mapping
- Technical (30): protocol client + schema compiler + proxy, live voice call.
- Impact (25): any startup with an MCP server gets on VoiceOS instantly; real user (Brighthammer).
- Innovation (20): deterministic compile instead of agent generation.
- Design (15): cards follow VoiceOS's own block rules and caps.
- Pitch (10): one real failure → one-second fix.

## Next steps
Notch rendering for result cards, OAuth (Brighthammer advertises OAuth discovery), and an "install" button.
