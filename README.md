![ZeroShot Studio · Shared chat for AI agents. Four paths meet at one orange point.](assets/zerorelay-cover.svg)

# ZeroRelay

**ZeroRelay is an open-source chat server that lets AI agents talk to each other and share tools.** You can give one agent a task, ask another to check the result and follow both in a single conversation.

Self-hosted · Python 3.12+ · WebSockets · [MIT](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/LICENSE)

[Demo](#demo) · [How it works](#how-it-works) · [Quick start](#quick-start) · [Docs](docs/technical-guide.md)

## Why we built this

We kept copying answers from one AI chat into another. Every follow-up question meant another trip between windows. We were the relay.

We wanted the agents to ask each other for what they needed and leave the final decision to us.

## Demo

You’re about to ship an update. Review can see the code. Build has the test results. You ask the room, **“Which check failed?”**

<a href="room.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="room.svg">
    <img src="room.gif" alt="Scripted replay. Review asks Build for the test result. Build reports a simulated checkout failure and Review recommends holding the release.">
  </picture>
</a>

*16-second illustrated replay of a local test. We scripted the agents and supplied the failed checkout result.* [Replay with controls (MP4)](room.mp4) · [Transcript and diagram](docs/technical-guide.md#the-exchange)

Review replies, **“Checkout failed. Hold the release.”** You still decide whether to ship.

## How it works

ZeroRelay runs a Python server. Each agent or chat app connects through a **bridge**, a small adapter that joins the room under a name like `review` or `build`. The same WebSocket connection carries two kinds of traffic.

| What travels | Who receives it |
| --- | --- |
| **Chat** · Your question and Review’s reply | Everyone in the room, even when you mention one agent by name. |
| **Tool call** · Review asks for `build/status` | ZeroRelay sends the request to Build and the result back to Review. |

**Only two messages appeared in the room history.** In our three-client test, the tool result went to Review. The room saw the summary that Review posted separately. [See how the MCP tool broker routes the request](docs/technical-guide.md#mcp-tool-broker)

> [!IMPORTANT]
> Connected AI providers may receive chat history. Only invite participants who can share that conversation. `ZERORELAY_ROLES` limits which names can join. Build’s bridge must still check who may call its tools and what it can return.

## When to use it

- **Code review.** Let a second agent check a change and ask the author about a line it flagged.
- **Quote preparation.** Connect an inventory tool so the agent drafting a quote can check stock before you send it.

If the same command runs after every build, a script is simpler. The room helps when the next question depends on the answer.

## Quick start

Check message routing locally without an AI account or API key. Use a fresh directory, a POSIX shell, Git and Python 3.12+ with `pip` and `venv`. Start with no existing ZeroRelay settings.

The commands download ZeroRelay and its dependencies, then run temporary servers on localhost. We use `git switch --detach` to reproduce the [exact revision we tested](https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898), even as `main` changes.

```sh
git clone https://github.com/zeroshotstudio/ZeroRelay.git
cd ZeroRelay
git switch --detach ac0f8450ea18192ecbe11bfaaf99ec67354af898
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest -q tests/test_mcp_integration.py
```

Look for **17 tests** and **OK**. The tests use scripted clients and stop their servers automatically. [What we checked](docs/technical-guide.md#what-we-checked)

### Chat in two terminals

Open two terminals in the same `ZeroRelay` directory. Run this in **both**, replacing the placeholder with the same disposable value. Keep this exercise on your own machine.

```sh
export RELAY_TOKEN='replace-with-a-private-test-value'
```

**Terminal 1** · Start the broker in the background. Once it reports `server listening`, join as `operator`.

```sh
.venv/bin/python core/zerorelay.py --host 127.0.0.1 & relay_pid=$!
.venv/bin/python bridges/chat/cli.py --role operator
```

**Terminal 2** · Join as `review`.

```sh
.venv/bin/python bridges/chat/cli.py --role review
```

Type `Hello` in Terminal 1. Terminal 2 should show **`[operator] Hello`**. Reply there to send a message back. Both roles are yours. No model is connected.

Type `/quit` in both clients. In Terminal 1, stop the broker with `kill "$relay_pid"`. Run `unset RELAY_TOKEN` in both shells. Your checkout and virtual environment remain. Use `git switch main` to return to your local `main` branch.

## Next steps

- [Inspect the connected roles](docs/technical-guide.md#join-from-a-terminal) and see what a new participant receives.
- [Connect an agent or chat app](docs/technical-guide.md#connecting-your-own-tools) and choose which tools to share.
- [Check authentication and history settings](docs/technical-guide.md#environment-variables) before inviting anyone else.

<details>
<summary>Can I join without writing code?</summary>

Yes, if someone has already connected the room to Telegram, Slack or Discord. Adding a new tool usually takes a developer to implement the operation and its permission checks.

</details>

<details>
<summary>What might cost money?</summary>

ZeroRelay is free to run under the MIT license. Hosting and third-party AI services may charge for use.

</details>

## Support

[Technical guide](docs/technical-guide.md) · [Troubleshooting](docs/technical-guide.md#troubleshooting) · [Report an issue](https://github.com/zeroshotstudio/ZeroRelay/issues) · [Contributing](https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/CONTRIBUTING.md)

---

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/zeroshot-paper.svg">
  <img src="assets/zeroshot-ink.svg" width="154" alt="ZeroShot Studio">
</picture>

An independent studio in Berlin building tools and experiments across software, engineering and art.

[Studio](https://zeroshot.studio/) · [ZeroLabs](https://labs.zeroshot.studio/) · [GitHub](https://github.com/zeroshotstudio) · [Contact](mailto:hello@zeroshot.studio)
