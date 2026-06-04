# AgentBuilder

AgentBuilder is a local-first orchestration studio for designing multi-agent systems visually and with a small slash-command language. The current build focuses on the engineering layer: persisted graph state, editable agent contracts, model-provider routing metadata, memory permissions, command-driven graph mutation, and a dry-run execution manager that works without API keys or a GPU.

## What it does now

- Browser graph canvas for drawing agent pipelines, dependencies, and context channels.
- Agent inspector for purpose, model provider, lifecycle, context policy, and parallelism.
- Provider registry for closed APIs, OpenRouter-style routing, and local open-source runtimes such as Ollama.
- Memory registry for SQLite workspace memory, vector retrieval stores, and ephemeral run scratchpads.
- Slash commands for `/goal`, `/agent`, `/connect`, `/memory`, and `/run`.
- Local Fastify API with SQLite persistence in `data/agentbuilder.sqlite`.
- Deterministic dry-run manager that moves agents through queued, running, and complete states while logging missing API keys or GPU requirements.

## Run locally

```bash
npm install
npm run dev
```

The app runs at `http://localhost:5173` and proxies API calls to `http://127.0.0.1:8787`.

## Useful commands

```bash
npm run build
npm run lint
npm run dev:api
npm run dev:web
```

## Slash command examples

```text
/goal Build a deep research pipeline for competitor analysis
/agent name="Vision Analyst" model=gemini-2.0-flash memory=retrieval-vault purpose="Inspect screenshots and extract product signals"
/agent name="RL Trainer" model=qwen2.5:7b local gpu=true memory=scratchpad purpose="Run policy experiments and summarize metrics"
/connect Planner -> Builder channel=handoff payload="Implementation packet"
/memory name="Customer Docs" kind=vector scope=project
/run Validate this graph with simulated agents
```

## Architecture

- `src/` contains the React + React Flow browser workspace.
- `server/` contains the local orchestration control plane and dry-run manager.
- `shared/` contains Zod schemas, TypeScript types, default providers, default memory stores, and seed graph templates.
- `data/` is created at runtime and stores the local SQLite database.

The dry-run manager is intentionally small. Real execution should plug in behind the same workspace and run schemas, with LangGraph handling graph execution and LangChain adapters handling model/tool calls. The dependencies are already installed so the next step can add provider-specific executors without changing the UI contracts.

## Next engineering steps

- Add provider adapters for OpenAI, Google, OpenRouter, and Ollama.
- Replace dry-run levels with LangGraph state machines and resumable checkpoints.
- Add a secrets screen backed by local environment variables or an encrypted local vault.
- Add artifact storage for interpreter output, VLM files, RL metrics, and research citations.
- Add graph versioning and export/import templates.
