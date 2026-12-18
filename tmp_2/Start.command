#!/bin/sh
set -eu
umask 077
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
APP="$ROOT/tmp_2"
export PYTHONDONTWRITEBYTECODE=1
export PATH="$APP/.venv/bin:/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:$PATH"
cd "$APP"
# Reuse the Mac app's environment only if the worker can already run.
if [ -x "$ROOT/.venv/bin/python" ] && "$ROOT/.venv/bin/python" -B -c 'from livekit.agents import AgentServer; from livekit.plugins.mazed import PerceptSession' 2>/dev/null; then
  exec "$ROOT/.venv/bin/python" -B server.py
fi
if [ ! -x .venv/bin/python ]; then
  if command -v python3.13 >/dev/null 2>&1; then
    python3.13 -m venv --without-pip .venv
  elif command -v uv >/dev/null 2>&1; then
    uv venv --python 3.13 .venv
  else
    echo "Install Python 3.13 and uv, or open web/index.html for the offline preview."
    exit 1
  fi
fi
exec .venv/bin/python -B server.py
