#!/usr/bin/env python3
"""Test full loop with real agy-bridge.mjs and relay-server.py."""

import asyncio
import json
import os
import subprocess
import sys
import websockets

TEST_PORT = 8798
TEST_HOST = "127.0.0.1"
RELAY_URL = f"ws://{TEST_HOST}:{TEST_PORT}"


async def test_full_loop():
    print(f"[*] Starting test relay on {TEST_HOST}:{TEST_PORT}...")
    relay_proc = subprocess.Popen(
        [sys.executable, "relay-server.py", "--host", TEST_HOST, "--port", str(TEST_PORT)],
        cwd=os.path.dirname(os.path.abspath(__file__)),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    agy_bridge_proc = None

    try:
        await asyncio.sleep(1.0)

        # Start agy-bridge.mjs pointing to test relay
        print("[*] Spawning agy-bridge.mjs...")
        env = os.environ.copy()
        env["WS_URL"] = RELAY_URL
        env["MAX_TURNS"] = "3"
        agy_bridge_proc = subprocess.Popen(
            ["node", "agy-bridge.mjs"],
            cwd=os.path.dirname(os.path.abspath(__file__)),
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )

        await asyncio.sleep(1.5)

        print("[*] Connecting simulated Gemini Web client...")
        async with websockets.connect(f"{RELAY_URL}?role=gemini_web") as ws_web:
            # Wait for system welcome
            welcome = json.loads(await ws_web.recv())
            print(f"    Connected to relay: {welcome.get('message')}")

            # Send prompt from simulated Gemini Web
            test_prompt = "Reply with ONLY: AGY_LOOP_VERIFIED"
            print(f"[*] Sending prompt from Web: '{test_prompt}'")
            await ws_web.send(json.dumps({
                "source": "web",
                "type": "message",
                "id": "web_prompt_1",
                "text": test_prompt
            }))

            print("[*] Waiting for AGY response over WebSocket...")
            response_raw = await asyncio.wait_for(ws_web.recv(), timeout=60.0)
            data = json.loads(response_raw)
            received_text = data.get("text") or data.get("content")
            print(f"    AGY Output received:\n---\n{received_text}\n---")

            assert "AGY_LOOP_VERIFIED" in received_text
            assert data.get("source") in ("cli", "agy")
            print("\n-> Full Loop Test PASSED: agy-bridge.mjs executed agy CLI and returned result!")

    finally:
        if agy_bridge_proc:
            agy_bridge_proc.terminate()
            try:
                agy_bridge_proc.wait(timeout=2)
            except Exception:
                agy_bridge_proc.kill()
        relay_proc.terminate()
        try:
            relay_proc.wait(timeout=2)
        except Exception:
            relay_proc.kill()


if __name__ == "__main__":
    asyncio.run(test_full_loop())
