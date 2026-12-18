"""Local configuration and lifecycle for the rehearsal agent worker."""

import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import importlib.util
from pathlib import Path
from urllib.parse import urlsplit

_DIR = Path(__file__).resolve().parent
_ENV_FILE = _DIR / ".env"
_KEYS = ("MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET")
_RESEARCH_KEY = "OLOSTEP_API_KEY"
assert _RESEARCH_KEY not in _KEYS, "Olostep credentials must stay out of the call worker"
_LOCK = threading.RLock()
_WORKER = None
_REGISTERED = threading.Event()


def _read_file():
    if not _ENV_FILE.exists():
        return {}
    info = _ENV_FILE.lstat()
    if _ENV_FILE.is_symlink() or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise RuntimeError("Settings file permissions are unsafe; remove tmp/.env and save settings again.")
    values = {}
    try:
        for line in _ENV_FILE.read_text(encoding="utf-8").splitlines():
            key, sep, value = line.partition("=")
            if sep and (key in _KEYS or key == _RESEARCH_KEY):
                values[key] = value
    except OSError:
        raise RuntimeError("Could not read local settings.") from None
    return values


def _config():
    file_values = _read_file()
    return {key: os.environ.get(key, file_values.get(key, "")).strip() for key in _KEYS}


def _valid_value(value):
    return isinstance(value, str) and value == value.strip() and bool(value) and not any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in value)


def _validate_livekit(url, key, secret):
    if not all(_valid_value(v) for v in (url, key, secret)):
        raise ValueError("Enter the LiveKit URL, API key, and API secret without spaces.")
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        valid_url = (parts.scheme == "wss" and host.endswith(".livekit.cloud")
                     and len(host) > len(".livekit.cloud") and parts.username is None
                     and parts.password is None and not parts.query and not parts.fragment
                     and parts.path in ("", "/"))
    except ValueError:
        valid_url = False
    if not valid_url or not re.fullmatch(r"[A-Za-z0-9._~-]+", key) or not re.fullmatch(r"[A-Za-z0-9._~-]+", secret):
        raise ValueError("Enter a valid LiveKit Cloud URL and API credentials.")


def status():
    with _LOCK:
        cfg = _config()
        livekit = all(cfg[k] for k in ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"))
        mazed = bool(cfg["MAZED_API_KEY"])
        return {"configured": livekit and mazed, "mazed": mazed, "livekit": livekit,
                "olostep": bool(research_key())}


def _write_settings(values):
    payload = "".join(f"{key}={values.get(key, '')}\n" for key in (*_KEYS, _RESEARCH_KEY) if key in values)
    fd, tmp_name = tempfile.mkstemp(prefix=".env.", dir=_DIR)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_name, _ENV_FILE)
    finally:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)


def _stop_worker():
    global _WORKER
    proc, _WORKER = _WORKER, None
    if proc is None or proc.poll() is not None:
        return
    try:
        os.killpg(proc.pid, signal.SIGTERM)
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def save_setup(data):
    if not isinstance(data, dict):
        raise ValueError("Invalid settings.")
    with _LOCK:
        old = _config()
        try:
            values = {k: data[k].strip() for k in ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET") if isinstance(data.get(k), str)}
            if len(values) != 3:
                raise ValueError("Enter all three LiveKit Cloud settings.")
            _validate_livekit(values["LIVEKIT_URL"], values["LIVEKIT_API_KEY"], values["LIVEKIT_API_SECRET"])
            mazed = data.get("MAZED_API_KEY", "")
            if not isinstance(mazed, str):
                raise ValueError("Enter a valid Mazed API key.")
            mazed = mazed.strip() or old["MAZED_API_KEY"]
            if not mazed or not _valid_value(mazed):
                raise ValueError("Enter a valid Mazed API key.")
            stored = _read_file()
            if data.get("MAZED_API_KEY", "").strip():
                stored["MAZED_API_KEY"] = mazed
            _write_settings(stored | values)
            values["MAZED_API_KEY"] = mazed
        except (OSError, KeyError):
            raise RuntimeError("Could not save local settings securely.") from None
        changed = any(old[k] != values[k] for k in _KEYS)
        if changed:
            _stop_worker()
        return {"configured": True, "mazed": True, "livekit": True}


def research_key():
    return _read_file().get(_RESEARCH_KEY, "").strip() or os.environ.get(_RESEARCH_KEY, "").strip()


def save_research_key(key):
    if not _valid_value(key):
        raise ValueError("Enter a valid Olostep API key.")
    with _LOCK:
        _write_settings(_read_file() | {_RESEARCH_KEY: key})


def _consume_logs(proc):
    for line in proc.stdout:
        if re.search(r"\bregistered\s+worker\b", line, re.IGNORECASE):
            _REGISTERED.set()


def ensure_agent():
    global _WORKER
    with _LOCK:
        cfg = _config()
        if not all(cfg[k] for k in _KEYS):
            raise RuntimeError("Add Mazed and LiveKit settings before starting a rehearsal.")
        for key in _KEYS:
            if not _valid_value(cfg[key]):
                raise RuntimeError("Saved settings are invalid. Review Setup and save them again.")
        try:
            _validate_livekit(cfg["LIVEKIT_URL"], cfg["LIVEKIT_API_KEY"], cfg["LIVEKIT_API_SECRET"])
        except ValueError:
            raise RuntimeError("LiveKit settings are invalid. Review Setup and save them again.") from None
        env = os.environ.copy()
        env.pop(_RESEARCH_KEY, None)
        env.update({k: cfg[k] for k in _KEYS})
        if _WORKER is not None and _WORKER.poll() is None:
            return {k: cfg[k] for k in _KEYS[1:]}
        if not (_DIR / "requirements.txt").is_file():
            raise RuntimeError("Agent dependencies are missing. Relaunch the app with Start.command.")
        if sys.prefix == sys.base_prefix:
            raise RuntimeError("The app is not running in its virtual environment. Relaunch with Start.command.")
        try:
            deps_ready = (importlib.util.find_spec("livekit.agents") is not None
                          and importlib.util.find_spec("livekit.plugins.mazed") is not None)
        except (ImportError, ModuleNotFoundError, ValueError):
            deps_ready = False
        if not deps_ready:
            uv = shutil.which("uv")
            if not uv:
                raise RuntimeError("Agent setup tool is unavailable. Relaunch the app with Start.command.")
            installer_env = os.environ.copy()
            for key in (*_KEYS, _RESEARCH_KEY):
                installer_env.pop(key, None)
            try:
                install = subprocess.run([uv, "pip", "install", "--python", sys.executable, "-r", "requirements.txt"],
                                         cwd=_DIR, env=installer_env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                         stderr=subprocess.DEVNULL, timeout=180, check=False)
            except (OSError, subprocess.TimeoutExpired):
                raise RuntimeError("Could not prepare agent dependencies. Check network access, then relaunch with Start.command.") from None
            if install.returncode:
                raise RuntimeError("Could not prepare agent dependencies. Check network access, then relaunch with Start.command.")
        _REGISTERED.clear()
        try:
            _WORKER = subprocess.Popen([sys.executable, "agent.py", "dev", "--no-reload"], cwd=_DIR, env=env,
                                       stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                       text=True, bufsize=1, start_new_session=True)
        except OSError:
            raise RuntimeError("Could not start the local agent. Relaunch the app with Start.command.") from None
        threading.Thread(target=_consume_logs, args=(_WORKER,), daemon=True).start()
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if _REGISTERED.is_set():
                return {k: cfg[k] for k in _KEYS[1:]}
            if _WORKER.poll() is not None:
                _WORKER = None
                raise RuntimeError("Agent could not connect to LiveKit. Check settings and network, then relaunch with Start.command.")
            time.sleep(0.1)
        _stop_worker()
        raise RuntimeError("Agent did not register with LiveKit in time. Check settings and network, then relaunch with Start.command.")


def shutdown():
    with _LOCK:
        _stop_worker()
