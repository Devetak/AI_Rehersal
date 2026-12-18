#!/usr/bin/env python3
"""Serve the local, single-session rehearsal interface."""

import argparse
import io
import json
import re
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from percept import Percept
from rehearsal import Rehearsal
from settings import LIVE_KEYS, load_config, save_settings
from transcription import _whisper_model

ROOT = Path(__file__).resolve().parent
STATIC = {
    "/": (ROOT / "web" / "index.html", "text/html; charset=utf-8"),
    "/app.js": (ROOT / "web" / "app.js", "text/javascript; charset=utf-8"),
    "/style.css": (ROOT / "web" / "style.css", "text/css; charset=utf-8"),
    "/portrait.js": (ROOT / "web" / "portrait.js", "text/javascript; charset=utf-8"),
    "/settings.js": (ROOT / "web" / "settings.js", "text/javascript; charset=utf-8"),
    "/practice.js": (ROOT / "tmp" / "web" / "practice.js", "text/javascript; charset=utf-8"),
    "/livekit.js": (ROOT / ".venv" / "livekit.js", "text/javascript; charset=utf-8"),
}
MAX_BODY = 16 * 1024
MAX_AUDIO = 12 * 1024 * 1024


def _end_command(text):
    return re.fullmatch(r"\s*end rehearsal[.!?…,:;]*\s*", text, re.IGNORECASE) is not None


def _close_voice(state, *, fallback=False, video=False):
    """Route final lines only to the stage that opened this room."""
    rehearsal = state["rehearsal"]
    phase = rehearsal.phase
    if not state["live"]:
        raise RuntimeError("No voice session is active.")
    if phase == "roleplay" and not fallback:
        try:
            observation = state["percept"].observe_delivery(video=video)
            if isinstance(observation, str) and observation.strip():
                rehearsal.add_observation(observation.strip()[:500])
        except Exception:
            pass
    lines = state["percept"].stop()
    state["live"] = False
    review = state["percept"].review_lines
    if not any(speaker == "user" for speaker, _ in lines) and any(
        speaker == "user" for speaker, _ in review
    ):
        lines, review = review, []
    rehearsal.add_whisper_review(review)
    if phase == "roleplay":
        for speaker, text in lines:
            rehearsal.add_live_line(speaker, text)
        if fallback:
            state["reply"] = "Using Grok Build. Tap the microphone to speak."
    elif phase in {"prepare", "ready"}:
        if any(speaker == "user" and text.strip() for speaker, text in lines):
            state["reply"] = rehearsal.finish_setup(lines)
        elif fallback:
            state["reply"] = "Live voice stopped. You can type or use the local microphone."
        elif phase == "prepare":
            raise RuntimeError("I didn't hear a description. Please try again.")


def _open_voice(state):
    rehearsal = state["rehearsal"]
    phase = rehearsal.phase
    if state["live"]:
        raise RuntimeError("Finish the current voice session first.")
    if phase == "roleplay":
        context = rehearsal.role_brief
    elif phase in {"prepare", "ready"}:
        context = rehearsal.setup_context
    else:
        raise RuntimeError("Feedback is handled by Grok.")
    live = None
    if STATIC["/livekit.js"][0].is_file():
        live = state["percept"].start(context, phase=phase)
    if live:
        state["live"] = True
        return _response(state, live=live)
    if phase == "roleplay":
        state["reply"] = "Using Grok Build. Tap the microphone to speak."
    else:
        state["reply"] = "Live voice is unavailable. You can type or use the local microphone."
    return _response(state, liveAvailable=False)


def _response(state, *, include_settings=False, **extra):
    config = load_config()
    result = {
        "phase": state["rehearsal"].phase,
        "reply": state["reply"],
        "sources": state["rehearsal"].sources,
        "scene": state["rehearsal"].scene,
        "liveActive": state["live"],
        "liveAvailable": STATIC["/livekit.js"][0].is_file() and all(config[key] for key in LIVE_KEYS),
    }
    if include_settings:
        result["configuredKeys"] = [key for key, value in config.items() if value]
    result.update(extra)
    return result


def _turn(state, text, include_observation=False):
    rehearsal = state["rehearsal"]
    old_phase = rehearsal.phase
    if old_phase == "roleplay" and _end_command(text):
        if state["live"]:
            _close_voice(state, video=include_observation)
        state["reply"] = rehearsal.turn("End rehearsal")
        return _response(state)
    if state["live"]:
        raise RuntimeError("Use the live rehearsal microphone or choose fallback.")

    state["reply"] = rehearsal.turn(text)
    if old_phase == "ready" and rehearsal.phase == "roleplay":
        state["reply"] = ""
        return _open_voice(state)
    return _response(state)


def _research(state, query):
    if state["live"] or state["rehearsal"].phase != "ready":
        raise ValueError("Research is available before the rehearsal starts.")
    query = query.strip()
    if len(query) > 240 or not query.isprintable():
        raise ValueError("Enter a public topic of up to 240 characters.")
    state["rehearsal"].set_sources(state["rehearsal"].public_sources(query))
    return _response(state)


def _transcribe(data):
    segments, _ = _whisper_model().transcribe(
        io.BytesIO(data), language="en", vad_filter=True
    )
    text = " ".join(segment.text.strip() for segment in segments).strip()
    if not text:
        raise RuntimeError("No speech was heard. Please try again.")
    return text


class Handler(BaseHTTPRequestHandler):
    def log_message(self, _format, *args):
        pass

    def send_error(self, code, message=None, explain=None):
        self._fail(code, "Request not accepted.")

    def _send(self, status, content_type, body):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status, value):
        self._send(status, "application/json; charset=utf-8", json.dumps(value))

    def _fail(self, status, message):
        self._json(status, {"error": message})

    def _local_request(self, check_origin=False):
        host = f"127.0.0.1:{self.server.server_port}"
        origin = self.headers.get("Origin")
        expected_origin = f"http://{host}"
        if self.headers.get("Host") != host:
            self._fail(403, "This page is available only on this device.")
            return False
        if (check_origin and origin != expected_origin) or (origin and origin != expected_origin):
            self._fail(403, "This request did not come from the rehearsal page.")
            return False
        return True

    def do_GET(self):
        if not self._local_request():
            return
        item = STATIC.get(self.path)
        if item is None:
            self._fail(404, "Page not found.")
            return
        path, content_type = item
        try:
            data = path.read_bytes()
        except OSError:
            self._fail(404, "Page not found.")
            return
        self._send(200, content_type, data)

    def do_POST(self):
        if not self._local_request(check_origin=True):
            return
        if self.path == "/audio":
            self._post_audio()
        elif self.path == "/api":
            self._post_api()
        else:
            self._fail(404, "Page not found.")

    def _content_length(self, limit):
        if self.headers.get("Transfer-Encoding"):
            self._fail(415, "Send a request with a content length.")
            return None
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self._fail(400, "The request is incomplete.")
            return None
        if length < 0:
            self._fail(400, "The request is incomplete.")
            return None
        if length > limit:
            self._fail(413, "That message is too long.")
            return None
        return length

    def _post_audio(self):
        if not self.headers.get_content_type().startswith("audio/"):
            self._fail(415, "Send an audio recording.")
            return
        length = self._content_length(MAX_AUDIO)
        if length is None:
            return
        data = self.rfile.read(length)
        if len(data) != length:
            self._fail(400, "The audio upload was incomplete.")
            return
        state = self.server.state
        if not state["lock"].acquire(blocking=False):
            self._fail(409, "Please wait for the rehearsal to finish this turn.")
            return
        try:
            if state["live"]:
                raise RuntimeError("Use the live rehearsal microphone or choose fallback.")
            text = _transcribe(data)
            self._json(200, _turn(state, text))
        except RuntimeError as error:
            self._fail(502, str(error))
        except OSError:
            self._fail(500, "The app could not access a needed file. Check the setup and try again.")
        except Exception:
            self._fail(500, "Speech recognition could not complete. Please try again.")
        finally:
            state["lock"].release()

    def _post_api(self):
        if self.headers.get_content_type() != "application/json":
            self._fail(415, "Send a JSON request.")
            return
        length = self._content_length(MAX_BODY)
        if length is None:
            return
        try:
            request = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._fail(400, "The request was not valid JSON.")
            return
        if type(request) is not dict or type(request.get("action")) is not str:
            self._fail(400, "Choose a valid rehearsal action.")
            return
        action = request["action"]
        valid = (
            (action in {"status", "new", "voice", "finishVoice", "fallback", "retry"} and set(request) == {"action"})
            or (action == "settings" and set(request) == {"action", "values"} and type(request["values"]) is dict)
            or (action == "research" and set(request) == {"action", "query"} and type(request["query"]) is str)
            or (action == "turn" and set(request) in ({"action", "text"}, {"action", "text", "video"})
                and type(request["text"]) is str
                and ("video" not in request or type(request["video"]) is bool))
        )
        if not valid or (action == "turn" and not request["text"].strip()):
            self._fail(400, "Choose a valid rehearsal action.")
            return

        state = self.server.state
        if not state["lock"].acquire(blocking=False):
            self._fail(409, "Please wait for the rehearsal to finish this turn.")
            return
        try:
            if action == "new":
                state["percept"].stop()
                state["rehearsal"] = Rehearsal()
                state["reply"] = ""
                state["live"] = False
            elif action == "settings":
                if state["live"]:
                    self._fail(409, "Finish the active voice session before changing settings.")
                    return
                try:
                    save_settings(request["values"])
                except ValueError as error:
                    self._fail(400, str(error))
                    return
            elif action == "retry":
                state["rehearsal"].retry()
                state["reply"] = ""
                self._json(200, _open_voice(state))
                return
            elif action == "voice":
                if state["rehearsal"].phase not in {"prepare", "ready"}:
                    raise RuntimeError("Use live setup before roleplay.")
                self._json(200, _open_voice(state))
                return
            elif action in {"finishVoice", "fallback"}:
                if action == "finishVoice" and state["rehearsal"].phase == "roleplay":
                    raise RuntimeError("End the rehearsal to start feedback.")
                _close_voice(state, fallback=action == "fallback")
                if action == "fallback":
                    self._json(200, _response(state, liveAvailable=False))
                    return
            elif action == "research":
                try:
                    result = _research(state, request["query"])
                except ValueError as error:
                    self._fail(400, str(error))
                    return
                self._json(200, result)
                return
            elif action == "turn":
                result = _turn(
                    state,
                    request["text"],
                    include_observation=request.get("video") is True,
                )
                self._json(200, result)
                return
            self._json(200, _response(state, include_settings=action in {"status", "settings"}))
        except RuntimeError as error:
            self._fail(502, str(error))
        except OSError:
            self._fail(500, "The app could not access a needed file. Check the setup and try again.")
        except Exception:
            self._fail(500, "The rehearsal hit a problem. Please try again.")
        finally:
            state["lock"].release()

    def handle_expect_100(self):
        self._fail(417, "Send the request without an expectation header.")
        return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true", help="open the local app in a browser")
    args = parser.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.state = {
        "lock": threading.Lock(),
        "rehearsal": Rehearsal(),
        "percept": Percept(),
        "reply": "",
        "live": False,
    }
    url = f"http://127.0.0.1:{server.server_port}/"
    print(url, flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.state["percept"].stop()
        server.server_close()


if __name__ == "__main__":
    main()
