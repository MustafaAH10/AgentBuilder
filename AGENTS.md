# AgentBuilder Agent Guide

This repo is a local-first agent orchestration studio. Future agents should treat it as a product plus engineering platform, not as a throwaway demo.

## Current Product Shape

AgentBuilder lets a user design multi-agent systems in a browser:

- Draw agents and context channels on a React Flow canvas.
- Set the overarching project goal from the Guided Builder panel.
- Edit each agent's purpose, goal, memory access, capabilities, output behavior, and helper-agent policy from the GUI, with provider/runtime details kept in Profile setup surfaces.
- See which agents share context, where memory is stored, and which capabilities each agent can access.
- Run real local/API-backed workflows when providers are available, while keeping preview/dry-run fallback usable without keys or GPU access.
- Persist workspace graph state, workflow snapshots, run records, memory writes, artifacts, and errors locally in SQLite plus artifact folders.
- Inspect each agent's acts, incoming context, outgoing context, outputs, memory writes, and handoffs through the GUI.

The product direction is GUI-first. Use direct visual/API endpoints for goals, agents, memory, capabilities, runs, and output inspection.

Plain-language storage model: describe SQLite as the local notebook for workspace state, runs, memory notes, and errors, and describe `data/artifacts/<run-id>/` as the local folder for generated files such as model outputs, sandbox/code results, capability tool results, and output canvas artifacts. The Outputs page should remain the user's first place to inspect memory writes, artifacts, sandbox/code output, review notes, and the final canvas.

Canonical real workflow to preserve in docs and tests: a browser-run Planner -> Builder -> Reviewer path where Planner can use OpenAI, Builder can use local Qwen through vLLM, Reviewer can use a configured model or preview fallback, agents write memory, Builder can produce sandbox/code output and output canvas artifacts, and the final result is inspected from Outputs.

## Project Map

- `src/`: React + React Flow browser app.
- `src/App.tsx`: Multi-page workspace UI: Dashboard, Builder, Outputs, Profile, graph editor, guided project panel, selected-agent summary, agent and channel inspector, integration and memory views, output canvas, and simplified run timeline.
- `src/App.css`: Product styling. Keep the interface calm, dense, readable, and tool-like.
- `server/`: Local Fastify API and orchestration control plane.
- `server/index.ts`: API routes for workspace state, workflow templates, visibility maps, plain workflow briefs, guided canvas actions, combined guidance bundles, configuration, integration status, runs, artifacts, output bundles, and sandbox surfaces.
- `server/db.ts`: SQLite persistence.
- `server/runner.ts`: LangGraph-backed run manager with parallel levels, cancellation/resume metadata, provider adapters, dry-run fallback, artifacts, memory writes, and structured events.
- `shared/orchestration.ts`: Shared Zod schemas, TypeScript types, provider, integration, and memory definitions, workflow templates, seed graph, output bundle contracts, visibility-map helpers, plain workflow briefs, guided canvas action recommendations, and combined guidance bundles.
- `data/`: Local SQLite files created at runtime and ignored by Git.

## Development Commands

```bash
npm run dev
npm run build
npm run lint
npm audit --omit=dev
```

The browser app runs at `http://localhost:5173` and proxies API calls to `http://127.0.0.1:8787`.

When running on a rented GPU box, open the app from a local browser through an SSH tunnel:

```bash
ssh -N -L 5173:127.0.0.1:5173 -L 8787:127.0.0.1:8787 root@YOUR_GPU_HOST -p YOUR_SSH_PORT
```

## Engineering Principles

- Keep shared orchestration contracts in `shared/orchestration.ts`; do not duplicate graph, provider, memory, or run types ad hoc.
- Keep GUI guidance backed by shared contracts. The plain workflow brief and guided canvas actions should come from `shared/orchestration.ts` and the local API, not from one-off UI copy.
- Preserve local-first behavior. The app should still boot and demonstrate value without API keys, cloud services, or a GPU.
- Prefer vLLM for local GPU inference. Do not add alternate local setup paths; the local runtime target for this workbench is vLLM.
- Keep real execution behind adapters so the UI does not care whether a model is OpenAI, Google, OpenRouter, vLLM, llama.cpp, or another runtime.
- Prefer durable, inspectable state: SQLite for local metadata and explicit artifact folders for generated files, traces, model outputs, and interpreter results.
- When adding real agents, retain dry-run mode as a fallback and test harness.
- Treat graph execution as resumable and observable. Users should see agent status, simplified stages, logs when requested, artifacts, memory writes, and handoffs.
- Keep UI controls direct and legible. This is an orchestration workbench for non-technical and somewhat technical users, not a marketing landing page.
- Keep Guided Builder uncluttered. Put setup, provider plumbing, raw diagnostics, compatibility fallbacks, and advanced runtime controls in Profile setup surfaces, not in the main Builder workflow path.
- Default clicks on agents should help users understand the workflow first: what the agent does, what context it gets, what it sends onward, which memory stores it can use, which capabilities are attached, and what outputs it produced. Editing/configuration should stay available without becoming the first impression.

## Current Constraints

- No API keys are assumed.
- No GPU is assumed on the default local machine.
- Real execution should still fall back per agent when credentials, providers, or hardware are unavailable.
- vLLM is the preferred local runtime on GPU boxes; dry-run remains the default safe mode.
- `@langchain/core` and `@langchain/langgraph` are installed and used as integration foundations.

## Current Product Goal

Keep evolving AgentBuilder into a comprehensive, integrated, highly customizable agent orchestration framework that is easy for non-technical and somewhat technical users to set up.

The default path should be GUI-first: set the project goal, choose or edit a canvas workflow, attach capabilities per agent, see context sharing and memory storage, run locally with vLLM/Qwen when available, and inspect each agent's acts, incoming context, outgoing context, outputs, memory, and final artifacts.

Do not turn this into a narrow chatbot. Preserve the general-purpose orchestration design so future workflows can include SaaS builders, deep research agents, VLM agents, RL training agents, interpreter agents, temporary sub-agents, code interpreters, and image/output canvases.

## Suggested GPU Box Checklist

- Confirm GPU visibility with `nvidia-smi`.
- Confirm CUDA/toolchain compatibility before installing heavy ML packages.
- Start with one small model that fits comfortably in VRAM, then scale up.
- Keep model downloads outside Git.
- Store secrets in `.env` or a local vault; never commit them.
- Run the existing app first before changing execution code.
- After the first real run works, capture the exact model, runtime, memory use, latency, and failure modes in the README.
