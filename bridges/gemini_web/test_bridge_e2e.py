#!/usr/bin/env python3
"""End-to-end integration test for Gemini Web <-> AGY CLI Bridge."""

import asyncio
import json
import os
import subprocess
import sys
import time
import websockets

TEST_PORT = 8799
TEST_HOST = "127.0.0.1"
RELAY_URL = f"ws://{TEST_HOST}:{TEST_PORT}"


async def run_test():
    print(f"[*] Starting local test relay on {TEST_HOST}:{TEST_PORT}...")
    relay_proc = subprocess.Popen(
        [sys.executable, "relay-server.py", "--host", TEST_HOST, "--port", str(TEST_PORT)],
        cwd=os.path.dirname(os.path.abspath(__file__)),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    try:
        # Wait for relay to bind
        await asyncio.sleep(1.0)

        # Connect simulated Web UI
        print("[*] Connecting simulated Gemini Web UI client...")
        async with websockets.connect(f"{RELAY_URL}?role=gemini_web") as ws_web:
            welcome_web = json.loads(await ws_web.recv())
            assert welcome_web["type"] == "system"
            print("    Web connected successfully.")

            # Connect simulated CLI client
            print("[*] Connecting simulated AGY CLI client...")
            async with websockets.connect(f"{RELAY_URL}?role=agy") as ws_cli:
                welcome_cli = json.loads(await ws_cli.recv())
                assert welcome_cli["type"] == "system"
                print("    CLI connected successfully.")

                # Test 1: CLI -> Web
                print("[*] Test 1: CLI sends prompt to Gemini Web...")
                cli_msg = {
                    "source": "cli",
                    "type": "message",
                    "id": "cli_test_1",
                    "text": "Hello Gemini, what is 2 + 2?"
                }
                await ws_cli.send(json.dumps(cli_msg))

                received_by_web = json.loads(await ws_web.recv())
                print(f"    Web received: {received_by_web.get('text')}")
                assert received_by_web.get("text") == "Hello Gemini, what is 2 + 2?"
                assert received_by_web.get("source") in ("cli", "agy")
                assert received_by_web.get("content") == "Hello Gemini, what is 2 + 2?"
                print("    -> Test 1 PASSED: CLI -> Web normalization verified.")

                # Test 2: Web -> CLI
                print("[*] Test 2: Gemini Web replies back to CLI...")
                web_msg = {
                    "source": "web",
                    "type": "message",
                    "id": "web_test_1",
                    "text": "2 + 2 is 4. Task completed. [DONE]"
                }
                await ws_web.send(json.dumps(web_msg))

                received_by_cli = json.loads(await ws_cli.recv())
                print(f"    CLI received: {received_by_cli.get('text')}")
                assert "[DONE]" in received_by_cli.get("text")
                assert received_by_cli.get("source") in ("web", "gemini_web")
                print("    -> Test 2 PASSED: Web -> CLI normalization verified.")

        print("\nAll integration checks passed successfully!")
    finally:
        relay_proc.terminate()
        relay_proc.wait()


if __name__ == "__main__":
    asyncio.run(run_test())
