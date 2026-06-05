#!/usr/bin/env bash
set -euo pipefail

echo "AgentBuilder runtime report"
echo "Generated: $(date -Is)"
echo

echo "Node:"
if command -v node >/dev/null 2>&1; then
  node --version
else
  echo "node: not found"
fi

echo
echo "npm:"
if command -v npm >/dev/null 2>&1; then
  npm --version
else
  echo "npm: not found"
fi

echo
echo "Python:"
if command -v python3 >/dev/null 2>&1; then
  python3 --version
else
  echo "python3: not found"
fi

echo
echo "GPU:"
if command -v nvidia-smi >/dev/null 2>&1; then
  nvidia-smi
else
  echo "nvidia-smi: not found"
fi

echo
echo "vLLM:"
curl -fsS "${VLLM_BASE_URL:-http://127.0.0.1:8000/v1}/models" || echo "vLLM OpenAI-compatible server: not reachable"
