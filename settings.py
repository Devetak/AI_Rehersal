"""Private credential lookup and atomic settings updates for the local app."""

import os
import re
import stat
import tempfile
from io import StringIO
from pathlib import Path

from dotenv import dotenv_values
from tmp.runtime import _valid_value, _validate_livekit

ROOT = Path(__file__).resolve().parent
LIVE_KEYS = ("MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET")
CONFIG_KEYS = (*LIVE_KEYS, "OLOSTEP_API_KEY")
_LIVEKIT_KEYS = LIVE_KEYS[1:]


def _read_text(path: Path, *, optional: bool) -> str:
    try:
        info = path.lstat()
    except FileNotFoundError:
        return ""
    except OSError:
        if optional:
            return ""
        raise RuntimeError("Could not read local settings securely.") from None
    if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
            or info.st_mode & 0o077):
        if optional:
            return ""
        raise RuntimeError("Local settings must be a private regular file owned by this user.")
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        if optional:
            return ""
        raise RuntimeError("Could not read local settings securely.") from None


def _parse(text: str) -> dict[str, str]:
    parsed = dotenv_values(stream=StringIO(text), interpolate=False)
    return {
        key: value.strip()
        for key in CONFIG_KEYS
        if isinstance((value := parsed.get(key)), str) and value.strip()
    }


def load_config() -> dict[str, str]:
    """Only nonempty entries override lower-priority settings."""
    values = {key: "" for key in CONFIG_KEYS}
    for path in (ROOT / "tmp" / ".env", ROOT / "tmp_2" / ".env"):
        values.update(_parse(_read_text(path, optional=True)))
    values.update(_parse(_read_text(ROOT / ".env.local", optional=False)))
    for key in CONFIG_KEYS:
        value = os.environ.get(key, "").strip()
        if value:
            values[key] = value
    return values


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
        if not _valid_value(value) or not value.isascii() or len(value) > 1024:
            raise ValueError("Enter credentials without spaces or control characters.")
        if os.environ.get(key, "").strip():
            raise ValueError("This setting is supplied by the process environment.")

    if values.keys() & set(_LIVEKIT_KEYS):
        if not all(key in values for key in _LIVEKIT_KEYS):
            raise ValueError("Enter the LiveKit URL, key, and matching secret together.")
        _validate_livekit(*(values[key] for key in _LIVEKIT_KEYS))

    current = _read_text(ROOT / ".env.local", optional=False)
    updated = _updated_text(current, values)
    # Reject malformed dotenv input before replacing a working configuration.
    if _parse(updated) != {**_parse(current), **values}:
        raise ValueError("Check the credential format.")
    _atomic_write(updated)
