"""Private credential lookup and atomic settings updates for the local app."""

import os
import re
import stat
import tempfile
from io import StringIO
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent
LIVE_KEYS = ("MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET")
CONFIG_KEYS = (*LIVE_KEYS, "OLOSTEP_API_KEY")
_LIVEKIT_KEYS = LIVE_KEYS[1:]


def _validate_livekit(url: str, key: str, secret: str) -> None:
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        valid_url = (parts.scheme == "wss" and host.endswith(".livekit.cloud")
                     and len(host) > len(".livekit.cloud") and parts.username is None
                     and parts.password is None and not parts.query and not parts.fragment
                     and parts.path in ("", "/"))
    except ValueError:
        valid_url = False
    if not valid_url or not all(re.fullmatch(r"[A-Za-z0-9._~-]+", v) for v in (key, secret)):
        raise ValueError("Enter a valid LiveKit Cloud URL and API credentials.")


def _read_text() -> str:
    path = ROOT / ".env.local"
    try:
        info = path.lstat()
    except FileNotFoundError:
        return ""
    except OSError:
        raise RuntimeError("Could not read local settings securely.") from None
    if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
            or info.st_mode & 0o077):
        raise RuntimeError("Local settings must be a private regular file owned by this user.")
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        raise RuntimeError("Could not read local settings securely.") from None


def _parse(text: str) -> dict[str, str]:
    parsed = dotenv_values(stream=StringIO(text), interpolate=False)
    return {
        key: value.strip()
        for key in CONFIG_KEYS
        if isinstance((value := parsed.get(key)), str) and value.strip()
    }


def load_config() -> dict[str, str]:
    """Nonempty environment variables override the app's private settings."""
    saved = _parse(_read_text())
    return {key: os.environ.get(key, "").strip() or saved.get(key, "") for key in CONFIG_KEYS}


def _updated_text(text: str, updates: dict[str, str]) -> str:
    lines = text.splitlines()
    output = []
    seen = set()
    pattern = re.compile(r"^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=")
    for line in lines:
        match = pattern.match(line)
        key = match.group(1) if match else None
        if key in updates:
            output.append(f"{key}={updates[key]}")
            seen.add(key)
        else:
            output.append(line)
    for key in updates:
        if key not in seen:
            output.append(f"{key}={updates[key]}")
    return "\n".join(output) + "\n"


def _atomic_write(text: str) -> None:
    target = ROOT / ".env.local"
    fd, temporary = tempfile.mkstemp(prefix=".env.local.", dir=ROOT)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            file.write(text)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temporary, target)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def save_settings(values: dict) -> None:
    if not values or not values.keys() <= set(CONFIG_KEYS):
        raise ValueError("Choose one or more valid setting names.")
    for key, value in values.items():
        if not isinstance(value, str) or not re.fullmatch(r"[!-~]{1,1024}", value):
            raise ValueError("Enter credentials without spaces or control characters.")
        if os.environ.get(key, "").strip():
            raise ValueError("This setting is supplied by the process environment.")

    if values.keys() & set(_LIVEKIT_KEYS):
        if not all(key in values for key in _LIVEKIT_KEYS):
            raise ValueError("Enter the LiveKit URL, key, and matching secret together.")
        _validate_livekit(*(values[key] for key in _LIVEKIT_KEYS))

    current = _read_text()
    updated = _updated_text(current, values)
    # Reject malformed dotenv input before replacing a working configuration.
    if _parse(updated) != {**_parse(current), **values}:
        raise ValueError("Check the credential format.")
    _atomic_write(updated)
