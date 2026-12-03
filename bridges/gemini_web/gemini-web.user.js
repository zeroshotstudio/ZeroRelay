// ==UserScript==
// @name         Gemini Web UI <-> AGY CLI WebSocket Bridge
// @namespace    https://zeroshot.studio/zerorelay
// @version      1.2.0
// @description  Bridges Gemini Web UI chat with a local AGY / CLI agent over WebSocket relay
// @match        https://gemini.google.com/*
// @match        https://gemini.google.com/app*
// @grant        none
// @noframes
// @run-at       document-end
// ==/UserScript==

(() => {
  'use strict';

  // Prevent running in child iframes (e.g. Google One, auth frames)
  if (window.top !== window.self) {
    return;
  }

  // --- Configuration ---
  const WS_URL = 'ws://127.0.0.1:8765';
  const STREAM_SETTLE_MS = 1500;
  const MAX_CONSECUTIVE_TURNS = 20;
  const STOP_TOKENS = ['[STOP_LOOP]', '[STOP]', '[DONE]', '[STANDBY]'];

  let ws = null;
  let bridgeEnabled = true;
  let lastSentText = '';
  let settleTimer = null;
  let baselineCount = 0;
  let turnCount = 0;

  // --- Ensure Clean Single Badge in Live DOM ---
  const BADGE_ID = 'agy-gemini-bridge-badge';
  let existingBadge = document.getElementById(BADGE_ID);
  if (existingBadge) {
    existingBadge.remove();
  }

  const badge = document.createElement('button');
  badge.id = BADGE_ID;
  Object.assign(badge.style, {
    position: 'fixed',
    bottom: '16px',
    right: '16px',
    zIndex: '9999999',
    padding: '8px 14px',
    borderRadius: '10px',
    border: '1px solid #333',
    background: '#111827',
    color: '#10b981',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
    transition: 'all 0.2s ease',
    userSelect: 'none'
  });
  badge.title = 'Click to Pause / Resume AGY Bridge';
  badge.textContent = 'AGY Bridge: Connecting...';
  badge.onclick = () => {
    bridgeEnabled = !bridgeEnabled;
    if (bridgeEnabled) {
      turnCount = 0;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        connect();
      }
    }
    updateBadge(ws && ws.readyState === WebSocket.OPEN ? 'connected' : 'disconnected');
  };
  document.body.appendChild(badge);

  function getBadgeEl() {
    return document.getElementById(BADGE_ID) || badge;
  }

  function updateBadge(state = 'connected') {
    const el = getBadgeEl();
    if (!bridgeEnabled) {
      el.style.color = '#f59e0b';
      el.style.borderColor = '#b45309';
      el.textContent = `AGY Bridge: PAUSED (Turns: ${turnCount})`;
      return;
    }
    if (state === 'connected') {
      el.style.color = '#10b981';
      el.style.borderColor = '#059669';
      el.textContent = `AGY Bridge: LIVE (${turnCount}/${MAX_CONSECUTIVE_TURNS})`;
    } else {
      el.style.color = '#ef4444';
      el.style.borderColor = '#dc2626';
      el.textContent = `AGY Bridge: ${state.toUpperCase()}`;
    }
  }

  // --- Deep DOM Selector for Shadow DOM / Custom Elements ---
  function getInputElement() {
    // 1. Direct light DOM query
    const direct = document.querySelector(
      'rich-textarea div[contenteditable="true"], div.ql-editor[contenteditable="true"], div[contenteditable="true"][role="textbox"], div[contenteditable="true"]'
    );
    if (direct) return direct;

    // 2. Search inside <rich-textarea> shadowRoot if present
    const richTextarea = document.querySelector('rich-textarea');
    if (richTextarea && richTextarea.shadowRoot) {
      const shadowEditor = richTextarea.shadowRoot.querySelector('div[contenteditable="true"], textarea');
      if (shadowEditor) return shadowEditor;
    }

    // 3. Fallback: any visible contenteditable
    const allEditable = Array.from(document.querySelectorAll('[contenteditable="true"]'));
    const visible = allEditable.find(el => el.offsetParent !== null);
    if (visible) return visible;

    return null;
  }

  function getSendButton() {
    // 1. Direct query
    const direct = document.querySelector(
      'button.send-button, button[aria-label*="Send"], button[aria-label*="Senden"], button[aria-label*="Nachricht senden"], button[aria-label*="Send message"], .send-button-container button'
    );
    if (direct) return direct;

    // 2. Search inside shadowRoot
    const richTextarea = document.querySelector('rich-textarea');
    if (richTextarea && richTextarea.shadowRoot) {
      const shadowBtn = richTextarea.shadowRoot.querySelector('button[aria-label*="Send"], button.send-button');
      if (shadowBtn) return shadowBtn;
    }

    return null;
  }

  function getStopButton() {
    return document.querySelector(
      'button[aria-label*="Stop"], button[aria-label*="Stoppen"], button[aria-label*="Stop response"], button[aria-label*="Antwort anhalten"], button.stop-button'
    );
  }

  function isStreamingActive() {
    const stopBtn = getStopButton();
    if (stopBtn && stopBtn.offsetParent !== null && !stopBtn.disabled) {
      return true;
    }
    const loader = document.querySelector('.sparkle-loading, mat-progress-bar, .loading-sparkle');
    if (loader && loader.offsetParent !== null) {
      return true;
    }
    return false;
  }

  // --- Inject Text & Dispatch Send ---
  function sendToGeminiUI(text) {
    const editor = getInputElement();
    if (!editor) {
      console.warn('[AGY Bridge] Prompt input element not found.');
      return false;
    }

    editor.focus();
    try {
      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);
    } catch (_) {}

    const inserted = document.execCommand('insertText', false, text);
    if (!inserted) {
      editor.innerHTML = `<p>${text}</p>`;
    }

    editor.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, composed: true, inputType: 'insertText', data: text }));
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));

    setTimeout(() => {
      const sendBtn = getSendButton();
      const isEnabled = sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true';
      if (isEnabled) {
        sendBtn.click();
      } else {
        const enterOpts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true };
        editor.dispatchEvent(new KeyboardEvent('keydown', enterOpts));
        editor.dispatchEvent(new KeyboardEvent('keyup', enterOpts));
      }
    }, 280);
    return true;
  }

  function getResponseNodes() {
    return Array.from(document.querySelectorAll(
      'message-content, model-response .markdown, model-response, .model-response-text'
    ));
  }

  // --- Settle Check & Response Forwarder ---
  function evaluateSettledResponse() {
    if (!bridgeEnabled || !ws || ws.readyState !== WebSocket.OPEN) return;

    if (isStreamingActive()) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(evaluateSettledResponse, 600);
      return;
    }

    const nodes = getResponseNodes();
    if (nodes.length === 0 || nodes.length <= baselineCount) return;

    const latestNode = nodes.at(-1);
    if (!latestNode) return;

    const text = latestNode.innerText.trim();
    if (!text || text === lastSentText) return;

    for (const token of STOP_TOKENS) {
      if (text.includes(token)) {
        console.log(`[AGY Bridge] Stop token '${token}' encountered. Halting loop.`);
        bridgeEnabled = false;
        updateBadge('paused');
        break;
      }
    }

    lastSentText = text;
    baselineCount = nodes.length - 1;
    turnCount += 1;

    const envelope = {
      source: 'web',
      from: 'gemini_web',
      type: 'message',
      id: `web_${Date.now()}`,
      text: text,
      content: text,
      turn: turnCount
    };

    ws.send(JSON.stringify(envelope));
    console.log(`[AGY Bridge] Forwarded Gemini reply (${text.length} chars, turn ${turnCount})`);
    updateBadge('connected');

    if (turnCount >= MAX_CONSECUTIVE_TURNS) {
      console.warn(`[AGY Bridge] Max turns (${MAX_CONSECUTIVE_TURNS}) reached. Pausing.`);
      bridgeEnabled = false;
      updateBadge('paused');
    }
  }

  const observer = new MutationObserver(() => {
    if (!bridgeEnabled || !ws || ws.readyState !== WebSocket.OPEN) return;
    const nodes = getResponseNodes();
    if (nodes.length === 0 || nodes.length <= baselineCount) return;

    clearTimeout(settleTimer);
    settleTimer = setTimeout(evaluateSettledResponse, STREAM_SETTLE_MS);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  // --- WebSocket Connection ---
  function connect() {
    baselineCount = getResponseNodes().length;
    ws = new WebSocket(`${WS_URL}?role=gemini_web`);

    ws.onopen = () => {
      console.log('[AGY Bridge] Connected to WebSocket relay:', WS_URL);
      updateBadge('connected');
    };

    ws.onmessage = (event) => {
      // Any incoming message confirms active connection
      updateBadge('connected');
      if (!bridgeEnabled) return;

      try {
        const msg = JSON.parse(event.data);
        const incomingText = msg.text || msg.content;
        const sender = msg.source || msg.from;

        if (sender !== 'web' && sender !== 'gemini_web' && incomingText) {
          console.log(`[AGY Bridge] Received from ${sender}:`, incomingText.slice(0, 80) + '...');
          baselineCount = getResponseNodes().length;
          sendToGeminiUI(incomingText);
        }
      } catch (err) {
        console.error('[AGY Bridge] Could not parse WS message:', err);
      }
    };

    ws.onclose = () => {
      updateBadge('disconnected');
      setTimeout(connect, 2000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  connect();
})();
