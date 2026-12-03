#!/usr/bin/env python3
"""ZeroRelay Gemini Web <-> AGY Local WebSocket Relay.

Binds to 127.0.0.1 to avoid browser Mixed Content restrictions on https://gemini.google.com.
Normalizes messages between the dual formats:
- Simple JSON wire: {"source": "web|cli", "text": "...", "id": "..."}
- ZeroRelay standard: {"from": "<role>", "content": "...", "type": "message"}
"""

import argparse
import asyncio
import json
import logging
import os
import sys
from datetime import datetime
from urllib.parse import parse_qs, urlparse

import websockets

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%H:%M:%S"
)
log = logging.getLogger("gemini-relay")

clients: dict[str, websockets.WebSocketServerProtocol] = {}


def normalize_envelope(raw_str: str, default_source: str) -> dict:
    try:
        data = json.loads(raw_str)
        if not isinstance(data, dict):
            data = {"text": str(data)}
    except Exception:
        data = {"text": raw_str}

    text = data.get("text") or data.get("content") or ""
    source = data.get("source") or data.get("from") or default_source
    msg_id = data.get("id") or f"{source}_{int(datetime.now().timestamp() * 1000)}"

    return {
        "type": "message",
        "source": source,
        "from": source,
        "id": msg_id,
        "text": text,
        "content": text,
        "timestamp": datetime.now().isoformat()
    }


async def broadcast(sender_id: str, payload: dict):
    raw_data = json.dumps(payload)
    dead_clients = []
    for cid, ws in list(clients.items()):
        if cid == sender_id:
            continue
        try:
            await ws.send(raw_data)
        except Exception as e:
            log.warning(f"Failed to relay to {cid}: {e}")
            dead_clients.append(cid)

    for cid in dead_clients:
        clients.pop(cid, None)


async def handler(websocket):
    path = websocket.request.path if hasattr(websocket, "request") else websocket.path
    query = parse_qs(urlparse(f"ws://x{path}").query)
    role = query.get("role", [None])[0] or "anon"
    
    # Assign unique client ID if role connects multiple times
    client_id = role
    count = 1
    while client_id in clients:
        count += 1
        client_id = f"{role}_{count}"

    clients[client_id] = websocket
    log.info(f"[+] Client connected: {client_id} (Total peers: {len(clients)})")

    # Welcome handshake
    await websocket.send(json.dumps({
        "type": "system",
        "message": f"Connected as {client_id}",
        "peers_online": [cid for cid in clients if cid != client_id],
        "timestamp": datetime.now().isoformat()
    }))

    try:
        async for raw_msg in websocket:
            norm = normalize_envelope(raw_msg, default_source=role)
            text = norm["text"].strip()
            if not text:
                continue

            preview = text.replace("\n", " ")[:80]
            log.info(f"[{client_id} -> peers] ({len(text)} chars) {preview}...")
            await broadcast(client_id, norm)

    except websockets.exceptions.ConnectionClosed:
        log.info(f"[-] Client disconnected: {client_id}")
    finally:
        clients.pop(client_id, None)
        log.info(f"Remaining active peers: {len(clients)}")


async def main():
    parser = argparse.ArgumentParser(description="ZeroRelay Gemini Web <-> AGY Local Relay")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Port (default: 8765)")
    args = parser.parse_args()

    log.info(f"Starting Gemini Web <-> AGY Relay on ws://{args.host}:{args.port}")
    log.info("Accepts browser connections from https://gemini.google.com and CLI clients.")

    async with websockets.serve(handler, args.host, args.port):
        await asyncio.Future()  # run forever


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        log.info("Relay stopped by user.")
