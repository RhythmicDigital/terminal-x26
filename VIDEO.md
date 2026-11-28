# 1-minute video — for the editor

## Footage (Daniel records, 10–15 s each, Cmd+Shift+5)
1. **Compiler UI**: open `http://localhost:4777` (run `node studio.mjs`), paste the Brighthammer MCP URL, click Compile. Shows timer, real tools, generated cards. Demo mode replaces customer data with fake names.
   Fallback: terminal `node compile.mjs out/bh-demo --url https://capture.brighthammerapp.com/api/mcp BRIGHTHAMMER_API_KEY` (shows "compile time: 0.6s").
2. **Voice call**: say "Show my recent Brighthammer jobs" to VoiceOS. **Blur any real customer names.**
3. **Cards**: `preview.html` (fictional data).

## Script
| Time | Picture | Voiceover |
|---|---|---|
| 0:00–0:10 | Studio spinning / failing Brighthammer | "Our friend's startup tried to bring its app to VoiceOS. Studio took ten minutes and still guessed the API wrong." |
| 0:10–0:25 | Compiler UI: paste URL → Compile → 0.6 s | "We compile it instead. We read the server's real tools — no guessing, under a second." |
| 0:25–0:40 | VoiceOS voice call | "Now VoiceOS calls the real tools by voice." |
| 0:40–0:52 | Generated cards | "Every tool also gets a native card, generated from its schema." |
| 0:52–1:00 | Logo / architecture | "Any MCP server, a VoiceOS app in one second." |

## Rules
- Never show the API key, `.env.local`, or real customer data.
- Record by 3:00, submit by 3:50 (deadline 4:00).
