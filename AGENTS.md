# AgentBuilder Agent Guide

This repo is a local-first agent orchestration studio. Future agents should treat it as a product plus engineering platform, not as a throwaway demo.

## Current Product Shape

AgentBuilder lets a user design multi-agent systems in a browser:

- Draw agents and context channels on a React Flow canvas.
- Edit each agent's purpose, goal, model provider, lifecycle, memory access, tools, and parallelism.
- Use slash commands such as `/goal`, `/agent`, `/connect`, `/memory`, and `/run`.
- Persist workspace graph state, run records, and templates locally in SQLite.
- Simulate orchestration runs without API keys or GPU access.

The first implementation intentionally uses a dry-run manager. The next major milestone is to replace that dry-run path with real local and API-backed execution while keeping the UI contracts stable.

## Project Map

- `src/`: React + React Flow browser app.
- `src/App.tsx`: Main workspace UI, command bar, graph editor, inspector, provider panel, memory panel, and run timeline.
- `src/App.css`: Product styling. Keep the interface calm, dense, readable, and tool-like.
- `server/`: Local Fastify API and orchestration control plane.
- `server/index.ts`: API routes for workspace state, commands, and runs.
- `server/db.ts`: SQLite persistence.
- `server/commands.ts`: Slash-command parser and graph mutation logic.
- `server/runner.ts`: Current dry-run orchestration simulator.
- `shared/orchestration.ts`: Shared Zod schemas, TypeScript types, seed providers, memory stores, and starter graph.
- `data/`: Local SQLite files created at runtime and ignored by Git.

## Development Commands

```bash
npm run dev
npm run build
npm run lint
npm audit --omit=dev
```

The browser app runs at `http://localhost:5173` and proxies API calls to `http://127.0.0.1:8787`.

## Engineering Principles

- Keep shared orchestration contracts in `shared/orchestration.ts`; do not duplicate graph, provider, memory, or run types ad hoc.
- Preserve local-first behavior. The app should still boot and demonstrate value without API keys, cloud services, or a GPU.
- Keep real execution behind adapters so the UI does not care whether a model is OpenAI, Google, OpenRouter, Ollama, vLLM, llama.cpp, or another runtime.
- Prefer durable, inspectable state: SQLite for local metadata and explicit artifact folders for generated files, traces, model outputs, and interpreter results.
- When adding real agents, retain dry-run mode as a fallback and test harness.
- Treat graph execution as resumable and observable. Users should see agent status, logs, artifacts, memory writes, and handoffs.
- Keep UI controls direct and legible. This is an orchestration workbench for non-technical and technical users, not a marketing landing page.

## Current Constraints

- No API keys are assumed.
- No GPU is assumed on the default local machine.
- Real LangGraph/LangChain execution is not implemented yet.
- `@langchain/core` and `@langchain/langgraph` are installed as integration foundations, but the current runner is still a deterministic simulator.

## Next Iteration Goal For A GPU Box

Use this as the next `/goal` when running Codex on a rented GPU machine:

```text
/goal Upgrade AgentBuilder from a dry-run orchestration studio into a real local execution workbench on this GPU box. Keep the existing React Flow UI, shared schemas, SQLite persistence, and slash-command workflow stable, but add a production-quality execution layer that can run at least one local open-source model and at least one API-backed provider through adapter interfaces.

Target outcome: from the browser, I should be able to configure a graph with a Planner agent, a local GPU-backed Builder agent, and a Reviewer agent; start a run; watch real agent statuses and logs stream into the UI; inspect model/provider limitations; see memory writes and artifacts persisted; and fall back to dry-run mode when credentials or hardware are missing.

Implementation priorities:
1. Detect and document the GPU environment, CUDA availability, VRAM, Node/Python versions, and feasible local model runtimes.
2. Add a provider adapter layer for Ollama or vLLM first, then OpenAI/OpenRouter if keys are present.
3. Replace or wrap `server/runner.ts` with a LangGraph-based execution path that supports parallel nodes, resumable state, run cancellation, and structured events.
4. Add local model setup scripts and clear README instructions for pulling/running a small Qwen or Llama model that fits the GPU.
5. Add a secrets/config screen or `.env`-based config loader without committing secrets.
6. Persist run artifacts, model outputs, memory writes, and errors in a way the UI can inspect.
7. Keep dry-run mode available and covered by tests so the app remains usable without GPU/API access.
8. Verify with `npm run build`, `npm run lint`, `npm audit --omit=dev`, backend API checks, and at least one real end-to-end local model run.

Do not turn this into a narrow chatbot. Preserve the general-purpose orchestration design so future workflows can include SaaS builders, deep research agents, VLM agents, RL training agents, interpreter agents, and temporary sub-agents.
```

## Suggested GPU Box Checklist

- Confirm GPU visibility with `nvidia-smi`.
- Confirm CUDA/toolchain compatibility before installing heavy ML packages.
- Start with one small model that fits comfortably in VRAM, then scale up.
- Keep model downloads outside Git.
- Store secrets in `.env` or a local vault; never commit them.
- Run the existing app first before changing execution code.
- After the first real run works, capture the exact model, runtime, memory use, latency, and failure modes in the README.
