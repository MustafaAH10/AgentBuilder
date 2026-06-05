#!/usr/bin/env bash
set -euo pipefail

VENV_DIR="${VLLM_VENV_DIR:-.venv-vllm}"
MODEL="${VLLM_MODEL:-Qwen/Qwen2.5-7B-Instruct}"
HOST="${VLLM_HOST:-127.0.0.1}"
PORT="${VLLM_PORT:-8000}"
PYTHON_BIN="python3"

if [ -f "${VENV_DIR}/bin/activate" ]; then
  # shellcheck source=/dev/null
  source "${VENV_DIR}/bin/activate"
  PYTHON_BIN="python"
elif ! python3 -c "import vllm" >/dev/null 2>&1; then
  echo "vLLM is not installed for system python and no virtualenv was found at ${VENV_DIR}."
  echo "Run npm run setup:vllm first."
  exit 1
fi

echo "Starting vLLM with ${MODEL} on http://${HOST}:${PORT}/v1"
"${PYTHON_BIN}" -m vllm.entrypoints.openai.api_server \
  --host "${HOST}" \
  --port "${PORT}" \
  --model "${MODEL}" \
  --max-model-len "${VLLM_MAX_MODEL_LEN:-8192}" \
  --gpu-memory-utilization "${VLLM_GPU_MEMORY_UTILIZATION:-0.85}"
