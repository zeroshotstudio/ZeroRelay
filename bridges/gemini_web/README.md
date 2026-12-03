# ZeroRelay: Gemini Web UI <-> AGY CLI Bridge

This directory contains the bridge connecting Google's web chat UI ([gemini.google.com](https://gemini.google.com)) directly to the local **AGY CLI** agent over a local WebSocket relay.

---

## Architecture Overview

```
┌─────────────────────────────────┐
│     Gemini Web Chat UI          │
│   (https://gemini.google.com)   │
│                 │               │
│  Tampermonkey Userscript        │
│  (gemini-web.user.js)           │
└────────────────┬────────────────┘
                 │ ws://127.0.0.1:8765?role=gemini_web
                 ▼
┌─────────────────────────────────┐
│     Local WebSocket Relay       │
│      (relay-server.py)          │
│  - Dual JSON wire protocol      │
│  - Loopback bypasses mixed CSP  │
└────────────────┬────────────────┘
                 │ ws://127.0.0.1:8765?role=agy
                 ▼
┌─────────────────────────────────┐
│      AGY CLI Bridge Runner      │
│        (agy-bridge.mjs)         │
│  - One-shot continuation (-c -p)│
│  - Clean non-TTY stdout capture │
│  - Max-turn safety brake (20)   │
│  - Stop-token sentinel check    │
└────────────────┬────────────────┘
                 │
                 ▼
┌─────────────────────────────────┐
│        Google AGY CLI           │
│       (/usr/local/bin/agy)      │
└─────────────────────────────────┘
```

---

## Files

- `gemini-web.user.js`: Tampermonkey / browser userscript injected into `gemini.google.com`.
- `relay-server.py`: Asyncio WebSocket relay server with dual-protocol normalization.
- `agy-bridge.mjs`: Node.js CLI runner that wraps `agy -c -p` with safety controls and interactive REPL.
- `start-bridge.sh`: One-command launcher script.
- `test_bridge_e2e.py`: Automated protocol normalization test.
- `test_agy_loop.py`: End-to-end integration test with live `agy` CLI invocation.

---

## Quick Start

### 1. Install Userscript in Browser
1. Install the [Tampermonkey](https://www.tampermonkey.net/) extension in Chrome.
2. Open Tampermonkey Dashboard -> Utilities -> Install from file (or New Script -> paste `gemini-web.user.js`).
3. Open or refresh [gemini.google.com](https://gemini.google.com).
4. Verify that the floating badge in the bottom right shows: `AGY Bridge: CONNECTED` (or `DISCONNECTED` until relay is running).

### 2. Launch Local Bridge
In your terminal, run:
```bash
cd /Users/zero/Projects/active/ZeroRelay/bridges/gemini_web
./start-bridge.sh
```

Or run relay and runner individually:
```bash
# Terminal 1: Relay server
python3 relay-server.py --port 8765

# Terminal 2: AGY runner
node agy-bridge.mjs
```

---

## Safety Safeguards

1. **Max Consecutive Turns**: Defaults to `20` continuous turns before pausing automatically. Configurable via `MAX_TURNS` env var.
2. **Stop Tokens**: If either Gemini or AGY outputs `[STOP_LOOP]`, `[STOP]`, `[DONE]`, or `[STANDBY]`, the loop immediately halts and pauses.
3. **Floating UI Pause Button**: Click the badge in the browser corner anytime to toggle `PAUSED` / `LIVE`.
4. **Terminal REPL Controls**:
   - `/status`: Show current connection state and turn count.
   - `/pause`: Pause the loop.
   - `/resume`: Resume loop and reset turn counter.
   - `/reset`: Start a fresh AGY thread (clears `-c` session flag).
   - `/web <prompt>`: Send prompt directly to Gemini Web.
