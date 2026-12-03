#!/usr/bin/env node
/**
 * agy-bridge.mjs — AGY CLI <-> Gemini Web UI Bridge Wrapper
 *
 * Connects to the local WebSocket relay (ws://127.0.0.1:8765) and routes turns
 * between the Gemini Web UI and the local AGY CLI.
 *
 * Features:
 * - Conversational multi-turn continuity via `agy -c -p "<prompt>"`
 * - Clean text output (zero TUI/ANSI redraw artifacts)
 * - Anti-loop safeguards: MAX_TURNS limit & sentinel token detection
 * - Interactive REPL for human monitoring and manual interventions
 */

import { spawn } from 'node:child_process';
import readline from 'node:readline';

// Support Node.js native globalThis.WebSocket (Node 21+) or 'ws' package
const WSClient = typeof WebSocket !== 'undefined'
  ? WebSocket
  : (await import('ws').then(m => m.default).catch(() => null));

if (!WSClient) {
  console.error('[Error] WebSocket client not available. Run on Node 21+ or install ws (`npm i ws`).');
  process.exit(1);
}

// Configuration from environment or CLI flags
const WS_URL = process.env.WS_URL || 'ws://127.0.0.1:8765';
const ONESHOT = process.env.ONESHOT !== '0'; // Default to ONESHOT=1 for clean agy output
const MAX_TURNS = Number(process.env.MAX_TURNS || 20);
const MAX_CHARS_TO_WEB = Number(process.env.MAX_CHARS || 12000);
const AGY_BIN = process.env.AGY_BIN || 'agy';
const AGY_MODE = process.env.AGY_MODE || ''; // Omit by default to avoid account capability warnings
const STOP_TOKENS = ['[STOP_LOOP]', '[STOP]', '[DONE]', '[STANDBY]'];

const dashIdx = process.argv.indexOf('--');
const customArgs = dashIdx !== -1 ? process.argv.slice(dashIdx + 1) : [];

// ANSI escape code stripper
const stripAnsi = (str) =>
  str.replace(
    // eslint-disable-next-line no-control-regex
    /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]*)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-ntqry=><~]))/g,
    ''
  );

let ws = null;
let persistentChild = null;
let hasActiveAgyConversation = false;
let turnCount = 0;
let isLoopPaused = false;
let isRunningTurn = false;

function sendToWeb(rawText) {
  const clean = stripAnsi(rawText).trim();
  if (!clean || !ws || ws.readyState !== WSClient.OPEN) return;

  const truncated =
    clean.length > MAX_CHARS_TO_WEB
      ? clean.slice(0, MAX_CHARS_TO_WEB) + '\n\n...[output truncated by bridge]...'
      : clean;

  const envelope = {
    source: 'cli',
    from: 'agy',
    type: 'message',
    id: `cli_${Date.now()}`,
    text: truncated,
    content: truncated,
    turn: turnCount
  };

  ws.send(JSON.stringify(envelope));
  console.log(`\n\x1b[32m[Bridge -> Web]\x1b[0m Sent to Gemini UI (${truncated.length} chars, turn ${turnCount})\n`);
}

function checkStopTokens(text) {
  for (const token of STOP_TOKENS) {
    if (text.includes(token)) {
      console.log(`\x1b[33m[Bridge]\x1b[0m Stop token '${token}' detected. Pausing autonomous loop.`);
      isLoopPaused = true;
      return true;
    }
  }
  return false;
}

// Run single-turn agy invocation with conversation continuation
function runAgyTurn(promptText) {
  if (isLoopPaused) {
    console.log('\x1b[33m[Bridge]\x1b[0m Bridge loop is PAUSED. Message skipped (type /resume to unpause).');
    return;
  }

  if (turnCount >= MAX_TURNS) {
    console.log(`\x1b[33m[Bridge]\x1b[0m Reached max continuous turns limit (${MAX_TURNS}). Pausing for human safety.`);
    isLoopPaused = true;
    return;
  }

  if (isRunningTurn) {
    console.log('\x1b[33m[Bridge]\x1b[0m Agent turn already running. Queueing/ignoring duplicate trigger.');
    return;
  }

  isRunningTurn = true;
  turnCount += 1;

  let cmd = AGY_BIN;
  let args = [];

  if (customArgs.length > 0) {
    cmd = customArgs[0];
    args = [...customArgs.slice(1), promptText];
  } else {
    // Built-in AGY runner
    args = [
      '--dangerously-skip-permissions',
      '--disable-slash-commands',
      '--output-format', 'text'
    ];
    if (AGY_MODE) {
      args.push('--mode', AGY_MODE);
    }

    if (hasActiveAgyConversation) {
      args.push('-c'); // Continue existing conversation
    }
    args.push('-p', promptText);
  }

  console.log(`\n\x1b[36m[Bridge -> AGY]\x1b[0m (Turn ${turnCount}/${MAX_TURNS}) Running: ${cmd} ${args.slice(0, 3).join(' ')} ...`);

  const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdoutData = '';
  let stderrData = '';

  proc.stdout.on('data', (d) => {
    const s = d.toString();
    stdoutData += s;
    process.stdout.write(s);
  });

  proc.stderr.on('data', (d) => {
    const s = d.toString();
    stderrData += s;
    process.stderr.write(s);
  });

  proc.on('close', (code) => {
    isRunningTurn = false;
    hasActiveAgyConversation = true;

    if (code !== 0 && !stdoutData.trim()) {
      console.error(`\x1b[31m[Bridge]\x1b[0m AGY exited with code ${code}. Stderr: ${stderrData.slice(0, 300)}`);
      sendToWeb(`[AGY Error: Process exited with code ${code}]\n${stripAnsi(stderrData).trim()}`);
      return;
    }

    const output = stdoutData.trim() || stderrData.trim();
    if (!output) {
      console.warn('\x1b[33m[Bridge]\x1b[0m AGY returned empty output.');
      return;
    }

    checkStopTokens(output);
    sendToWeb(output);
  });

  proc.on('error', (err) => {
    isRunningTurn = false;
    console.error('\x1b[31m[Bridge] Failed to spawn agent:\x1b[0m', err.message);
  });
}

// Setup Interactive REPL (only when attached to a TTY)
let rl = null;
if (process.stdin.isTTY) {
  rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'agy-bridge> '
  });
  rl.prompt();

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      rl.prompt();
      return;
    }

    if (trimmed === '/help') {
      console.log(`
Available commands:
  /web <msg>   Send manual prompt directly to Gemini Web UI
  /status      Display current bridge state, turn count, and connection status
  /pause       Pause the autonomous conversation loop
  /resume      Resume the loop and reset turn counter
  /reset       Reset conversation context (start fresh AGY thread)
  /quit        Exit the bridge
  <anything>   Sends text directly to Gemini Web UI
`);
    } else if (trimmed === '/status') {
      console.log(`
Status:
  Relay: ${ws && ws.readyState === WSClient.OPEN ? 'CONNECTED' : 'DISCONNECTED'} (${WS_URL})
  Loop Paused: ${isLoopPaused}
  Turn Count: ${turnCount} / ${MAX_TURNS}
  Active AGY Thread: ${hasActiveAgyConversation}
  Turn in Progress: ${isRunningTurn}
`);
    } else if (trimmed === '/pause') {
      isLoopPaused = true;
      console.log('\x1b[33m[Bridge]\x1b[0m Loop PAUSED.');
    } else if (trimmed === '/resume') {
      isLoopPaused = false;
      turnCount = 0;
      console.log('\x1b[32m[Bridge]\x1b[0m Loop RESUMED. Turn counter reset to 0.');
    } else if (trimmed === '/reset') {
      hasActiveAgyConversation = false;
      turnCount = 0;
      console.log('\x1b[32m[Bridge]\x1b[0m Conversation context reset. Next turn starts a fresh AGY thread.');
    } else if (trimmed === '/quit' || trimmed === '/exit') {
      process.exit(0);
    } else if (trimmed.startsWith('/web ')) {
      sendToWeb(trimmed.slice(5));
    } else {
      // Default: send typed message to Gemini Web UI
      sendToWeb(trimmed);
    }

    rl.prompt();
  });
}

function promptRepl() {
  if (rl) rl.prompt();
}

// Setup WebSocket Connection
function connectRelay() {
  ws = new WSClient(`${WS_URL}?role=agy`);

  ws.onopen = () => {
    console.log(`\n\x1b[32m[Bridge]\x1b[0m Connected to relay at ${WS_URL}`);
    promptRepl();
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'system') {
        console.log(`\x1b[34m[Relay System]\x1b[0m ${msg.message}`);
        promptRepl();
        return;
      }

      const sender = msg.source || msg.from;
      const text = msg.text || msg.content;

      if ((sender === 'web' || sender === 'gemini_web') && text) {
        console.log(`\n\x1b[35m[Web -> Bridge]\x1b[0m Gemini reply received (${text.length} chars):\n${text}\n`);

        if (checkStopTokens(text)) {
          promptRepl();
          return;
        }

        if (ONESHOT) {
          runAgyTurn(text);
        } else if (persistentChild && persistentChild.stdin) {
          persistentChild.stdin.write(text + '\n');
        }
      }
    } catch (err) {
      console.error('\x1b[31m[Bridge] Failed to parse message:\x1b[0m', err.message);
    }
    promptRepl();
  };

  ws.onclose = () => {
    console.log('\x1b[31m[Bridge] Disconnected from relay. Reconnecting in 2s...\x1b[0m');
    setTimeout(connectRelay, 2000);
  };

  ws.onerror = (err) => {
    // Handled by onclose
  };
}

console.log('='.repeat(60));
console.log('  AGY CLI <-> Gemini Web UI Bridge');
console.log(`  Relay URL:   ${WS_URL}`);
console.log(`  Mode:        ${ONESHOT ? 'One-Shot (agy -c -p)' : 'Interactive Stdin/Stdout'}`);
console.log(`  Max Turns:   ${MAX_TURNS}`);
console.log('  Type /help for interactive commands.');
console.log('='.repeat(60));

connectRelay();
