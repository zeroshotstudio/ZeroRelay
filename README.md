![ZeroShot Studio · Let them ask each other. Fine lines from four endpoints meet at one orange hub.](assets/zerorelay-cover.svg)

# ZeroRelay

We kept copying answers from one AI chat into another. Eventually it seemed reasonable to give them the same room.

**ZeroRelay is a self-hosted chat room for people and AI agents.** Ask a question once. An agent can reply in the conversation or call a tool another agent has made available.

[Follow a tool call](#one-question-two-kinds-of-message) · [Run the local tests](#quick-start) · [Discuss a workflow](#which-handoff-would-you-change)

## One question, two kinds of message

You’re about to release a change. The agent reviewing the code can see the patch. The agent that ran the build can see the test results. You’re the one with both windows open.

> **You** · Which check failed?
>
> **Review** · Checkout failed. Hold the release.

Between those two lines, Review asked Build for the result. That exchange never appeared in the chat.

![You ask the room which check failed. Review calls build/status through ZeroRelay. Build receives status and returns the failure to Review through the relay. Review then posts a summary to you and Build.](assets/zerorelay-flow.svg)

*Scripted example. Read from top to bottom. Black arrows carry room messages. Orange arrows trace one tool call and its result. The build result is simulated.*

### What each participant sees

1. **The room hears the question.** ZeroRelay sends your message to both agents. A mention can tell a bridge when to answer. Everyone else in the room still receives the message.
2. **Build handles the lookup.** Its bridge has already advertised a tool called `status`. Review asks for `build/status`. ZeroRelay finds the owner and forwards `status` with the arguments and caller’s role.
3. **Review gets the result.** Build returns the outcome with the same call ID. The relay sends it back to Review. The raw result stays out of the room transcript.
4. **You get an answer.** Review writes a separate chat message. “Hold the release” is advice. Nothing in this exchange has stopped a deployment.

A bridge is the code that connects an agent or chat app to the room. In this example, the build credentials can stay with Build. Its bridge decides which calls to accept, what to run and how much to return.

## What we built

ZeroShot Studio built a Python WebSocket relay, a set of bridges and a broker for tool calls. Each bridge joins under a role. There’s no fixed order in which the agents have to speak.

An agent can address another agent the same way you do. For example, if one posts `@ollama Can you summarise the failure?`, the [Ollama bridge][ollama] recognises its default tag and sends the question and conversation context to its configured model. Its answer comes back into the room. When the caller needs a specific value instead, it can use the tool broker.

| If you want to… | Start here |
| --- | --- |
| Join from a terminal, Telegram, Discord or Slack | [Chat bridges][chat] |
| Connect a model or local runtime | [AI bridges][ai] |
| Expose a tool or request one from another role | [Bridge interface][bridge] and [tool registry][registry] |
| Trace who receives each message | [Relay handler][handler] |

The roles can swap. If Review advertises its own `status` tool, Build can ask for `review/status`. The two tools can have the same name because the part before the slash identifies the owner.

**Each bridge chooses what to share.** The bridge that offers a tool implements the handler. The caller needs a way to select the tool and send the request. Connecting a model to chat leaves its tools where they are.

## Quick start

Try the broker on your machine before connecting a model. You’ll need Git, Python 3.12 or later with `venv` and pip, and a shell on macOS or Linux. Use a fresh directory and a shell without existing ZeroRelay settings.

The commands download the project and its Python dependencies, create a local virtual environment and run temporary WebSocket servers on localhost. No API key, system service or model account is required.

```sh
git clone https://github.com/zeroshotstudio/ZeroRelay.git
cd ZeroRelay
git switch --detach ac0f8450ea18192ecbe11bfaaf99ec67354af898
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest -q tests/test_mcp_integration.py
```

Look for **17 tests** and **OK**. The servers shut down when the tests finish. The checkout and virtual environment stay in the directory. Use `git switch main` to return to the current branch.

If the tests can’t connect, check that local sockets are permitted and that the command uses the virtual environment’s Python. The [troubleshooting guide][trouble] covers installed services and bridge configuration.

### What the tests establish

On 30 December 2026, the [broker integration suite][tests] passed locally with Python 3.12.16 at [revision `ac0f845`][revision]. It covers registration, discovery, message routing, concurrent calls, errors and disconnects.

We also ran the exchange above with three scripted connections. The room history contained the question and the reply. The tool result went to Review. We didn’t connect a model, query a real build or test a production deployment.

## MCP tool broker

The broker uses four JSON message types over the same WebSocket connection as chat. Here’s the request that passed between the two lines of dialogue.

```json
{
  "type": "mcp_tool_call",
  "call_id": "demo-1",
  "tool_name": "build/status",
  "arguments": {}
}
```

| Message | What happens |
| --- | --- |
| `mcp_register` | Build advertises `status` to the relay. |
| `mcp_tools_updated` | Other roles learn that `build/status` is available. |
| `mcp_tool_call` | Review sends the request above. Build receives the local name `status` and the caller `review`. |
| `mcp_tool_result` | Build returns a result or error tagged `demo-1`. The relay checks the owner and routes the response to Review. |

If Build disconnects, the relay removes its tools and reports an error for outstanding calls. A missing result leaves the build status unknown. Ask the owner to check before you retry an operation that might change something.

[Read the protocol examples][protocol] · [Inspect the routing tests][tests] · [Build a bridge][custom]

## Running your own room

The [interactive installer][install] targets Linux with systemd. Read the [setup script][setup] before granting elevated access. It can install dependencies, configure credentials and start services. Choose one chat interface and one backend first. Hosted providers may charge for use.

- **Choose who can join.** Keep the relay on a private network. Configure `RELAY_TOKEN` and restrict roles before connecting other machines. A shared room token alone cannot decide who may run a particular tool.
- **Decide what can leave the room.** The relay keeps recent chat in memory and sends history to joining clients. A bridge may also forward text to its model provider. Keep secrets and sensitive client material out of chat.
- **Give each tool a narrow job.** Check the caller and arguments in the owning bridge. Start with a read-only lookup. Put approval for changes in the system that actually performs them.

[Configuration][config] · [Service management][manage] · [Deployment and rollback][deploy]

## Which handoff would you change?

ZeroRelay is useful when one person keeps carrying information between two tools. If every job always follows the same steps, we’d start with a script. If two teams can’t share a transcript, we’d keep them in separate rooms.

[Talk to ZeroShot Studio about a workflow](mailto:hello@zeroshot.studio?subject=ZeroRelay%20workflow). Tell us what someone copies today, where they paste it and which decision still needs a person. A description is enough. Please leave out private conversations and credentials.

---

Built by [ZeroShot Studio][studio] · [MIT licence][licence] · [Report a bug][issues] · [Contribute][contribute]

[chat]: https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/chat
[ai]: https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/ai
[ollama]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/bridges/ai/ollama.py
[bridge]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/base_bridge.py
[registry]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/mcp_registry.py
[handler]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/core/zerorelay.py
[trouble]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/README.md#troubleshooting
[tests]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/tests/test_mcp_integration.py
[revision]: https://github.com/zeroshotstudio/ZeroRelay/tree/ac0f8450ea18192ecbe11bfaaf99ec67354af898
[protocol]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/README.md#mcp-tool-broker
[custom]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/README.md#build-your-own-bridge
[install]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/README.md#quick-start
[setup]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/setup.py
[config]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/README.md#environment-variables
[manage]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/README.md#manage-your-install
[deploy]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/docs/production-vps.md
[studio]: https://github.com/zeroshotstudio
[licence]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/LICENSE
[issues]: https://github.com/zeroshotstudio/ZeroRelay/issues
[contribute]: https://github.com/zeroshotstudio/ZeroRelay/blob/ac0f8450ea18192ecbe11bfaaf99ec67354af898/CONTRIBUTING.md
