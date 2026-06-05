# AgentBuilder

AgentBuilder is a local-first orchestration studio for designing multi-agent systems visually. The intended user path is GUI-first: set a project goal, place agents on a canvas, connect context channels, choose memory, model, and capability access, run the workflow, and inspect what each agent gets, sends, saves, outputs, and hands off.

## What it does now

- Browser graph canvas for drawing agent pipelines, dependencies, and context channels.
- Shared workflow templates for Build, Research, and Memory patterns so non-technical users can start from a sensible graph.
- Edit-agent panel for purpose, goal, incoming context, outgoing context, memory access, capabilities, outputs, helper-agent policy, lifecycle, context policy, and run concurrency. Model setup belongs in Profile.
- Capability templates for common per-agent trusted tools such as project files, local tool bridges, GitHub, browser tools, databases, and remote tool servers. Templates are disabled by default until reviewed; enabled Project Files capabilities run a structured built-in `project.files.index` tool that writes an artifact before model execution. Enabled read/search capabilities can list approved tools, invoke approved read/search actions, and persist both the tool catalog and tool results as run artifacts.
- Provider registry for closed APIs, OpenRouter-style routing, and local open-source runtimes with vLLM as the preferred GPU runtime.
- Memory registry with selectable SQLite, vector, file, and ephemeral store labels. Saved memory writes are persisted in SQLite today so the UI can inspect them after a run; dedicated vector/file/ephemeral backends are future storage work.
- GUI project editor for the overarching goal and notes, backed by direct goal, agent, memory, capability, and run endpoints.
- Shared plain-English workflow brief and guided canvas action contracts so the UI can explain the graph, saved-vs-draft state, next useful canvas edits, memory, context sharing, and capabilities without duplicating logic.
- Local Fastify API with SQLite persistence in `data/agentbuilder.sqlite`.
- Adapter-driven run manager that moves agents through queued, running, and complete states while logging provider limitations.
- Real provider adapters for vLLM-first local GPU inference and OpenAI-compatible chat APIs such as OpenAI and OpenRouter.
- Per-agent allowed-tool controls in the edit panel for local memory recall, output notes, sandboxed code, visual canvases, and approved capability calls.
- A conservative bounded model/tool loop: provider responses can request only that agent's approved tools through `agentbuilderToolRequests`, then AgentBuilder runs `memory.recall`, `output.note`, `code.run`, `output.canvas`, or an approved capability call, persists the artifacts, and sends observations back through the next provider step until the agent returns a final answer or the round limit is reached.
- Persisted run artifacts and memory-write summaries in SQLite plus `data/artifacts/<run-id>/`.
- Per-agent activity inspection for recent events, model outputs, and memory writes.

## Where work is saved

AgentBuilder keeps the work on this machine by default. Think of SQLite as the local notebook that remembers the workspace, runs, agent memory notes, and errors, while `data/artifacts/<run-id>/` is the local folder for files created during a run, such as model outputs, sandbox/code results, capability tool results, and image or canvas artifacts.

For nontechnical users: memory is the short summary an agent can save for later inspection or recall. Artifacts are the actual files produced while the workflow runs. The Outputs page brings both together so you can see the final result, the output canvas, which agents wrote memory, and which files were created without opening the database or artifact folders yourself.

## Run locally

```bash
npm install
npm run dev
```

The app runs at `http://localhost:5173` and proxies API calls to `http://127.0.0.1:8787`.

Copy `.env.example` to `.env` for local overrides. Keep secrets in `.env`; it is ignored by Git.

```bash
cp .env.example .env
```

### Opening a remote GPU box from your own browser

If AgentBuilder is running inside a Vast.ai, RunPod, SSH, or tmux session, `localhost:5173` is local to that GPU machine, not your laptop. Keep the dev server running on the GPU box, then open a second terminal on your own computer and create a tunnel:

```bash
ssh -N -L 5173:127.0.0.1:5173 -L 8787:127.0.0.1:8787 root@YOUR_GPU_HOST -p YOUR_SSH_PORT
```

Then open `http://localhost:5173` in your own browser. The Profile page also shows this tunnel command in the **Remote browser access** drawer.

The browser opens in a Guided workflow:

1. Set the project goal in Builder.
2. Pick a workflow starter or edit the agents directly on the canvas.
3. Click an agent to inspect what it does, what context it gets, what it sends onward, where memory goes, and which capabilities it can use.
4. Run the workflow.
5. Review the final result, workflow path, memory writes, and optional sandbox/image outputs on the Outputs page.

Advanced setup, raw provider details, runtime diagnostics, and compatibility fallbacks stay in Profile setup surfaces so the main builder remains focused.

## Developer scripts

These are for engineers running or verifying the repo. The browser workflow does not require typing setup commands in the Builder.

```bash
npm run build
npm run lint
npm run detect:runtime
npm run setup:vllm
npm run serve:vllm
npm run dev:api
npm run dev:web
```

## Real execution mode

The default execution mode is `dry-run`, so the studio remains useful without connected accounts or GPU drivers. Local/API execution setup is intentionally kept out of the main Builder path.

For most users:

1. Open Profile.
2. Add provider keys in **Connected Accounts** only for API-backed agents you want to use.
3. Click **Use local Qwen** when the machine has a GPU-backed vLLM server available.

For engineers, Profile Run Mode can enable `Real vLLM/API calls`, confirm the vLLM URL/model, and save runtime settings. This writes only non-secret local settings to `.env`:

```bash
AGENTBUILDER_EXECUTION_MODE=real
VLLM_BASE_URL=http://127.0.0.1:8000/v1
VLLM_MODEL=Qwen/Qwen2.5-7B-Instruct
```

Provider behavior:

- `vllm` calls the local OpenAI-compatible vLLM server. This is the preferred path for GPU boxes, and the adapter checks `/models` before each real run so a requested Qwen/local model mismatch falls back with an explicit available-models message.
- `openai` calls the OpenAI chat completions API when `OPENAI_API_KEY` is present.
- `openrouter` calls the configured OpenAI-compatible `baseUrl` when `OPENROUTER_API_KEY` is present.
- Any missing or failing provider falls back per agent to the dry-run adapter and records the limitation on the run.

Run outputs are inspectable from the simplified browser timeline and the Outputs page. Full model outputs are written under `data/artifacts/<run-id>/` with generated names like `<agent-id>-model-<id>-output.md`; memory writes are stored in SQLite with summary, full text payload, source artifact ids, source event ids, and provider metadata; final output surfaces can include text, code sandbox artifacts, image canvas artifacts, memory, data, and review notes.

### Example: OpenAI Planner, Qwen Builder, Reviewer

A real mixed-provider workflow can stay GUI-first:

1. In Builder, set the project goal, choose the Planner -> Builder -> Reviewer workflow starter, and inspect the three agents on the canvas.
2. In Profile, connect OpenAI for the Planner, click **Use local Qwen** for the Builder when a GPU-backed vLLM server is available, and leave Reviewer on the best available configured model or preview fallback.
3. Back in Builder, use each agent's inspector to confirm memory storage, approved tools, and outputs. Give Builder sandbox/code output and output canvas access when the workflow should produce runnable code or a visual result.
4. Run the workflow. Planner writes the implementation plan and memory note, Builder uses Qwen through vLLM to create the main artifact plus any sandbox/code output, and Reviewer checks the result and writes review notes.
5. Open Outputs to inspect the final canvas, memory writes, generated artifacts, sandbox/code output, and the per-agent timeline in one place.

If OpenAI credentials, vLLM, or the Reviewer provider are unavailable, AgentBuilder records the limitation and falls back per agent so the workflow is still inspectable.

## GPU box setup

On this machine, `nvidia-smi` reported an NVIDIA RTX PRO 6000 Blackwell GPU with driver `580.95.05` and about `97,887 MiB` VRAM available. The setup pass found Node.js `v22.22.3`, Python `3.12.13`, and vLLM `0.17.0`.

Use the runtime detector after installing Node/npm:

```bash
npm run detect:runtime
```

Start with a small vLLM-served local model before scaling up:

```bash
npm run setup:vllm
npm run serve:vllm
```

Then run `npm run dev`, open Profile, click **Use local Qwen**, and start a workflow run from Builder.

The current verified local model smoke test uses vLLM directly:

```bash
curl http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"Qwen/Qwen2.5-7B-Instruct","messages":[{"role":"user","content":"Reply with exactly: vLLM ready"}],"max_tokens":8,"temperature":0}'
```

The verified AgentBuilder run `run-Ggzasjkq` used the LangGraph `StateGraph` path with `MemorySaver` checkpoints. It persisted checkpoint `1f15fea6-a3af-6230-8003-25868aa3e7dd`, wrote four model artifacts and four memory-write records, and produced a real Builder artifact through vLLM with `Qwen/Qwen2.5-7B-Instruct`. Planner also used the OpenAI adapter because `OPENAI_API_KEY` was present locally; Researcher and Reviewer fell back to dry-run events because their keys were missing.

Cancellation and resume were also verified through the API. A run cancelled during level 1 resumed without stale writes, completed all four agents once, and persisted `completedNodeIds`, `levelIndex`, artifact counts, memory-write counts, and checkpoint metadata on the run record.

Keep model downloads outside Git.

## Architecture

- `src/` contains the React + React Flow browser workspace.
- `server/` contains the local orchestration control plane, provider adapters, and run manager.
- `shared/` contains Zod schemas, TypeScript types, default providers, default memory stores, and seed graph templates.
- `data/` is created at runtime and stores the local SQLite database plus per-run artifact folders under `data/artifacts/<run-id>/`.

The run manager is adapter-oriented and LangGraph-backed. It keeps graph state, run events, artifacts, memory writes, and errors behind shared schemas so the UI does not need to know whether an agent used vLLM, OpenAI, OpenRouter, or the dry-run fallback. The current runner builds a LangGraph `StateGraph` with one node per execution level, runs ready agents in parallel within each level, records `MemorySaver` checkpoint metadata on the run, and persists durable resume metadata for cancelled or failed runs. Enabled integrations now emit structured tool results; the built-in Project Files tool runs as `project.files.index`; trusted local stdio and remote HTTP/SSE MCP endpoints run `initialize` plus `tools/list`, invoke approved read/search tools, and write JSON tool-catalog/tool-result artifacts. Provider responses can also parse `agentbuilderToolRequests` across a bounded multi-step loop, run only the selected agent's approved tools such as `memory.recall`, `output.note`, `code.run`, `output.canvas`, and read/search `mcp.call`, persist those outputs, and call the provider again with the observations until the agent stops asking for tools. Local stdio integrations with write/execute permissions remain metadata-only until the explicit approval/session layer is added.

Workflow templates are available through the local API at `GET /api/templates/workflows`, `GET /api/templates/workflows/guides`, `GET /api/templates/workflows/:id`, `GET /api/templates/workflows/:id/guide`, and `POST /api/templates/workflows/:id/apply`. Template guides describe the full Planner/Builder/Reviewer or Researcher/Synthesizer path, including provider choices, memory, integrations, helper-agent behavior, and final canvas outputs. The saved context and memory topology is available at `GET /api/workspaces/local/visibility-map`, local memory routing is available at `GET /api/workspaces/local/memory-routing`, and the project goal can be saved directly with `PATCH /api/workspaces/local/objective`. Saved agents can persist inspector edits through `PATCH /api/workspaces/local/agents/:nodeId` and attach/detach a local memory store through `POST /api/workspaces/local/agents/:nodeId/memory/:storeId/access`, the single nontechnical workflow map is available at `GET /api/workspaces/local/workflow-map`, the browser workflow guide is available at `GET /api/workspaces/local/workflow-guide`, the plain-language graph explanation is available at `GET /api/workspaces/local/plain-brief`, next canvas edit recommendations are available at `GET /api/workspaces/local/guided-actions`, GUI-first canvas edits are available at `POST /api/workspaces/local/guided-actions/:id/apply`, the canvas visibility lens is available at `GET /api/workspaces/local/canvas-lens`, the simple workflow timeline is available at `GET /api/workspaces/local/timeline`, `GET /api/workspaces/local/timeline-directory`, and `GET /api/runs/:id/timeline`, and the simple setup guide is available at `GET /api/workspaces/local/setup-guide`. Builder directory endpoints are available at `GET /api/workspaces/local/agent-directory`, `GET /api/workspaces/local/memory-directory`, `GET /api/workspaces/local/storage-directory`, `GET /api/workspaces/local/integration-directory`, and `GET /api/workspaces/local/timeline-directory`; `GET /api/workspaces/local/model-directory` remains available for Profile setup views rather than the Builder left rail. Each connection has a compact handoff card at `GET /api/workspaces/local/connections/:edgeId/card`, and each agent has both a compact job card at `GET /api/workspaces/local/agents/:nodeId/job-card` and a deeper pre-run workflow lens at `GET /api/workspaces/local/agents/:nodeId/lens` plus integration recommendations at `GET /api/workspaces/local/agents/:nodeId/integration-recommendations`. MCP integration templates are available at `GET /api/integrations/mcp-store`; saved agents can attach a template with `POST /api/workspaces/local/agents/:nodeId/mcp-connections/:templateId/attach`, update or enable a connection with `PATCH /api/workspaces/local/agents/:nodeId/mcp-connections/:connectionId`, and remove one with `DELETE /api/workspaces/local/agents/:nodeId/mcp-connections/:connectionId`. Clients that need all GUI guidance at once can use `GET /api/workspaces/local/guidance`, which returns the visibility map, plain brief, guided actions, canvas lens, workflow map, agent/memory/storage/integration/timeline directories, model setup directory, agent job cards, and connection cards together. Full card lists are also available at `GET /api/workspaces/local/agent-job-cards` and `GET /api/workspaces/local/connection-cards`.

## Next engineering steps

- Extend the current read/search MCP bridge into a fuller protocol-level MCP client/session layer for write/execute approval, long-lived sessions, and richer tool schemas.
- Expand the current bounded model/tool loop with richer tool schemas, UI controls for per-agent tool approval, and full write/execute MCP client sessions.
- Add the Google Gemini adapter.
- Persist full LangGraph checkpoint payloads beyond process memory so interrupted runs can restore internal graph state after API restarts.
- Add optional encrypted local-vault support for secrets beyond the current `.env` key editor.
- Broaden artifact storage for interpreter output, VLM files, RL metrics, and research citations.
- Add graph versioning and export/import templates.
