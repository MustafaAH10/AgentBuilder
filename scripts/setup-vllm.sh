#!/usr/bin/env bash
set -euo pipefail

VENV_DIR="${VLLM_VENV_DIR:-.venv-vllm}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required to install vLLM."
  exit 1
fi

if python3 -c "import vllm" >/dev/null 2>&1; then
  VERSION="$(python3 -c "import vllm; print(vllm.__version__)")"
  echo "vLLM ${VERSION} is already installed for system python."
  echo "Start the local OpenAI-compatible server with:"
  echo "  npm run serve:vllm"
  exit 0
fi

python3 -m venv "${VENV_DIR}"
# shellcheck source=/dev/null
source "${VENV_DIR}/bin/activate"
python -m pip install --upgrade pip
python -m pip install vllm

echo
echo "vLLM installed in ${VENV_DIR}."
echo "Start the local OpenAI-compatible server with:"
echo "  npm run serve:vllm"
