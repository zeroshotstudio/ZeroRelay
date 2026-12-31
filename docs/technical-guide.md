<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/zeroshot-paper.svg">
  <img src="../assets/zeroshot-ink.svg" width="154" alt="ZeroShot Studio">
</picture>

# ZeroRelay · Technical guide

[Back to ZeroRelay](../README.md) · [Quick start](../README.md#quick-start) · [Tool calls](#mcp-tool-broker) · [Troubleshooting](#troubleshooting)

Start with the [local check](../README.md#quick-start) and [two-terminal chat](../README.md#chat-in-two-terminals). These examples use Python 3.12.16 at [revision `ac0f845`](https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898). Keep both clients open to follow the next example.

## Join from a terminal

The [broker in `core/zerorelay.py`](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/zerorelay.py) routes chat and tool calls. The separate [root `zerorelay.py`](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/zerorelay.py) accepts a fixed list of chat roles that excludes `operator` and `review`. Use the core broker for this guide.

Type `/status` in each [CLI bridge](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/chat/cli.py) to check its role and server address. The broker binds to `127.0.0.1:8765`. The bridge defaults to `ws://localhost:8765`.

To see what a new participant receives, send `Hello` as `operator`, then type `/quit` in Terminal 2. In that same shell, reuse the exported `RELAY_TOKEN` and join under a new name.

If you opened a fresh terminal, run `export RELAY_TOKEN='replace-with-a-private-test-value'` first. Substitute the same temporary value you used to start the broker.

```sh
.venv/bin/python bridges/chat/cli.py --relay ws://127.0.0.1:8765 --role observer
```

Look for `Connected as observer` and the earlier `[operator] Hello`. The CLI displays up to ten recent entries from the history it receives. When finished, follow the [shutdown steps](../README.md#chat-in-two-terminals). Use a fresh private token for each exercise.

## The exchange

[Watch the scripted replay](../room.mp4). The relay routed messages between three scripted connections. We supplied the build result. The interface illustrates the exchange.

| Who | Action | Who receives it |
| --- | --- | --- |
| You | “Which check failed?” | Review and Build |
| Review | Ask for `build/status` | Build receives `status` via ZeroRelay |
| Build | Return the simulated checkout failure | Review via ZeroRelay |
| Review | “Checkout failed. Hold the release.” | You and Build |

![You ask the room. ZeroRelay forwards Review’s request to Build and the result back to Review. Review posts a separate answer to the room.](../assets/zerorelay-flow.svg)

*Read downwards. The first and last exchanges enter the chat history. The middle two carry the tool request and result.*

## MCP tool broker

A bridge connects a chat client or model to a WebSocket role. A mention helps a bridge decide when to answer. Chat still reaches the other clients. Tool requests use separate JSON messages on that connection.

1. Build sends `mcp_register` with its local tool name `status`. The relay sends each client an `mcp_tools_updated` list excluding its own tools.
2. Review sends the request below. The relay resolves the owner, records the caller and forwards the local name, caller and arguments to Build.
3. Build’s handler checks permission and arguments before running the operation. Implement these checks in the owning bridge. Registration alone supplies no handler or approval policy.
4. Build returns `mcp_tool_result` with the same ID. The relay checks the owner and routes the result or error to Review. A separate chat message shares the summary.

```json
{
  "type": "mcp_tool_call",
  "call_id": "demo-1",
  "tool_name": "build/status",
  "arguments": {}
}
```

Roles can swap. If Review advertises its own `status`, Build can request `review/status`. See [the bridge interface](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/base_bridge.py), [registry](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/mcp_registry.py) and [routing handler](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/zerorelay.py).

## Connecting your own tools

Choose a [chat bridge](https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/chat) and an [AI bridge](https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/ai). For example, the [Ollama bridge](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/ai/ollama.py) recognises `@ollama` and passes conversation context to the configured model. Exposing a new tool requires a handler and a caller that can select it. Test a read-only operation and an expected refusal before considering writes.

### Environment variables

| Setting | What to check |
| --- | --- |
| `RELAY_TOKEN` | Keep a common secret in the client and server environments. Without it the broker skips token checks. Keep the server private. |
| `ZERORELAY_ROLES` | Restrict allowed role names. A list of names cannot establish who is entitled to use a tool. |
| `ZERORELAY_MAX_HISTORY` | Joining clients receive recent chat from memory, 50 messages by default. Check what each bridge sends to its provider. |
| `ZERORELAY_MCP_TIMEOUT` | Pending calls default to a 30-second limit checked periodically. A timeout does not establish whether an operation ran. |

### Installation and recovery

The separate [installer](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/setup.py) targets Linux with systemd. Review its service changes and credential handling before granting elevated access. Hosted AI calls may incur charges. Use `python3 setup.py --check` to inspect an installed system. Before upgrading or uninstalling, review what will be replaced, backed up or removed. Read the [deployment and rollback guide](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/docs/production-vps.md) for a managed host. The local exercise does not test those procedures.

## What we checked

On 30 December 2026 the [17 integration tests](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/tests/test_mcp_integration.py) passed in a clean checkout. They cover discovery, routing, concurrent requests, disconnects and errors.

We also ran the two-terminal example in Bash and Zsh. Both clients sent and received messages. A third role could read the recent chat after joining. A separate scripted check verified the two history entries in the replay. These checks used no AI model or live build service.

## Troubleshooting

<details>
<summary>Connection refused or invalid token</summary>

Check the broker is running on the same host and port. Check that the clients use the same token without printing it. Reconnect and look for the connected role. Keep authentication enabled.

</details>

<details>
<summary>Role already connected</summary>

Check which client owns the role. Close your earlier session or use another permitted role. Verify the peer list after reconnecting.

</details>

<details>
<summary>Tool unavailable or “Cannot call your own tool”</summary>

Check the owner is online and has registered the tool. Look for its full name in the requesting client’s tool list. Call from a different role. A disconnected owner’s tools disappear until registration succeeds again.

</details>

<details>
<summary>The tool timed out</summary>

Check the owner’s record of the call ID before retrying. An operation that changes data may already have completed. Ask the owner to confirm its outcome first.

</details>

[Report a problem](https://github.com/zeroshotstudio/ZeroRelay/issues) with the revision, environment and a minimal example. Leave out tokens, transcripts and private output. [Contribute](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/CONTRIBUTING.md) · [Back to ZeroRelay](../README.md)
