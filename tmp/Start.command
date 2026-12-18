#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"
umask 077
if [[ ! -x .venv/bin/python ]]; then
  python3.13 -m venv --without-pip .venv
fi
exec .venv/bin/python server.py
