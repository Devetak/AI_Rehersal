#!/usr/bin/env python3
"""Serve the local, single-session rehearsal interface."""

import argparse
import io
import json
import threading
import time
import uuid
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
    "/vienna.jpg": (ROOT / "web" / "vienna.jpg", "image/jpeg"),
    "/settings.js": (ROOT / "web" / "settings.js", "text/javascript; charset=utf-8"),
    "/practice.js": (ROOT / "web" / "practice.js", "text/javascript; charset=utf-8"),
    "/livekit.js": (ROOT / ".venv" / "livekit.js", "text/javascript; charset=utf-8"),
}
MAX_BODY = 16 * 1024
MAX_AUDIO = 12 * 1024 * 1024
READ_ACTIONS = {"readFeedback", "readAnswer"}


def _new_state():
    return {
        "lock": threading.Lock(),
        "rehearsal": Rehearsal(),
        "percept": Percept(),
        "reply": "",
        "live": False,
    }


def _close_voice(state, *, interrupted=False, video=False):
    """Retain the room transcript even if the connection dropped."""
    if not state["live"]:
        if interrupted:
            return
        raise RuntimeError("No voice session is active.")
    rehearsal = state["rehearsal"]
    if rehearsal.phase == "feedback":
        state["percept"].stop()
        state["live"] = False
        return
    roleplay = rehearsal.phase == "roleplay"
    if roleplay and state["percept"].questions_requested:
        rehearsal.questions = True
    if roleplay and not interrupted and rehearsal.scene == "vienna":
        for speaker, text in state["percept"].finish_pitch():
            rehearsal.add_live_line(speaker, text)
        state["percept"] = Percept()
        state["live"] = False
        return
    if roleplay and not interrupted:
        state["feedback_stage"] = "Checking delivery"
        try:
            observation = state["percept"].observe_delivery(video=video)
            if observation and observation.strip():
                rehearsal.add_observation(observation[:500])
        except RuntimeError:
            # The room may have closed while its final delivery note was pending.
            pass
        state["feedback_stage"] = "Finishing transcript"
    lines = state["percept"].stop()
    state["live"] = False
    rehearsal.add_whisper_review(state["percept"].review_lines)
    if roleplay:
        for speaker, text in lines:
            rehearsal.add_live_line(speaker, text)
    elif any(speaker == "user" and text.strip() for speaker, text in lines):
        reply = rehearsal.finish_setup(lines, draft=not interrupted)
        if not interrupted:
            state["reply"] = reply
    elif not interrupted and rehearsal.phase == "prepare":
        raise RuntimeError("I didn't hear a description. Please try again.")


def _prepare_live(state, action):
    phase = state["rehearsal"].phase
    allowed = {
        "voice": ("prepare", "ready", "roleplay"), "start": ("ready",), "retry": ("feedback",),
        "readFeedback": ("feedback",), "readAnswer": ("feedback",),
    }
    if state["live"] or phase not in allowed[action]:
        raise RuntimeError("Live voice is unavailable in this phase.")
    if not STATIC["/livekit.js"][0].is_file():
        raise RuntimeError("Install the LiveKit browser client to use live voice.")
    config = load_config()
    if not all(config[key] for key in LIVE_KEYS):
        raise RuntimeError("Configure live voice in Settings.")
    room = f"rehearsal-{uuid.uuid4().hex}"
    ticket = uuid.uuid4().hex
    token = Percept._token(config["LIVEKIT_API_KEY"], config["LIVEKIT_API_SECRET"], room, "speaker", "Speaker",
                           listen_only=action in READ_ACTIONS)
    state["live_ticket"] = {"request": (ticket, action, phase), "room": room, "expires": time.monotonic() + 60}
    return {"ticket": ticket, "live": {"url": config["LIVEKIT_URL"], "token": token}}


def _open_voice(state, *, action="voice", ticket=None):
    rehearsal = state["rehearsal"]
    if state["live"]:
        raise RuntimeError("Finish the current voice session first.")
    start_scene = action in {"start", "retry"}
    phase = "roleplay" if start_scene else rehearsal.phase
    if action in READ_ACTIONS:
        if phase != "feedback" or not rehearsal.feedback:
            raise RuntimeError("End the rehearsal before listening to feedback.")
        context = rehearsal.feedback if action == "readFeedback" else state["reply"]
    elif phase == "feedback":
        raise RuntimeError("Use the microphone to ask a feedback question.")
    else:
        context = rehearsal.role_brief if phase == "roleplay" else rehearsal.setup_context
    if not STATIC["/livekit.js"][0].is_file():
        raise RuntimeError("Install the LiveKit browser client to use live voice.")
    reservation = state.pop("live_ticket", None)
    room = None
    if ticket is not None:
        if (not reservation or reservation["request"] != (ticket, action, rehearsal.phase)
                or time.monotonic() >= reservation["expires"]):
            raise RuntimeError("Live connection expired. Try again.")
        room = reservation["room"]
    pitch = phase == "roleplay" and rehearsal.scene == "vienna" and (start_scene or not rehearsal.questions)
    live = state["percept"].start(context, phase=phase, room_name=room, pitch=pitch)
    if not live:
        if state["percept"].session_limit:
            raise RuntimeError("Percept session limit reached (5).")
        raise RuntimeError("Percept could not connect. Check live settings and try again.")
    # Keep the draft or feedback intact if opening a new room fails.
    try:
        if start_scene:
            rehearsal.start_roleplay()
            state["reply"] = ""
        state["live"] = True
        return _response(state) if ticket else _response(state, live=live)
    except Exception:
        state["percept"].stop()
        state["live"] = False
        raise


def _response(state, *, include_settings=False, **extra):
    config = load_config()
    result = {
        "phase": state["rehearsal"].phase,
        "reply": state["reply"],
        "sources": state["rehearsal"].sources,
        "scene": state["rehearsal"].scene,
        "canLoad": state["rehearsal"].can_load and not state["live"],
        "loaded": state["rehearsal"].loaded,
        "questions": state["rehearsal"].questions or state["live"] and state["percept"].questions_requested,
        "liveActive": state["live"],
        "liveAvailable": STATIC["/livekit.js"][0].is_file() and all(config[key] for key in LIVE_KEYS),
    }
    if include_settings:
        result["configuredKeys"] = [key for key, value in config.items() if value]
        result["feedbackStage"] = state.get("feedback_stage", "")
    if result["phase"] == "feedback":
        result["feedback"] = state["rehearsal"].feedback
    result.update(extra)
    return result


def _turn(state, text, include_observation=False, ticket=None):
    rehearsal = state["rehearsal"]
    if rehearsal.phase == "ready" and rehearsal.is_control(text, "start"):
        return _open_voice(state, action="start", ticket=ticket)
    if ticket is not None:
        raise RuntimeError("Live connection expired. Try again.")
    ending = rehearsal.phase == "roleplay" and rehearsal.is_control(text, "end rehearsal")
    if state["live"] and not ending:
        raise RuntimeError("Use the live microphone or tap the square to finish.")
    if ending:
        started = time.monotonic()
        try:
            if rehearsal.scene == "vienna":
                state["feedback_stage"] = "Pitch complete"
            if state["live"]:
                _close_voice(state, video=include_observation)
            if rehearsal.scene != "vienna":
                state["feedback_stage"] = "Writing feedback"
            state["reply"] = rehearsal.turn(text, review_started=started)
        finally:
            state.pop("feedback_stage", None)
    else:
        state["reply"] = rehearsal.turn(text)
    return _response(state)


def _research(state, query):
    if state["live"] or state["rehearsal"].phase != "ready":
        raise ValueError("Research is available before the rehearsal starts.")
    query = query.strip()
    if query and (len(query) > 240 or not query.isprintable()):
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
        state = self.server.state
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
        if state is not self.server.state or not state["lock"].acquire(blocking=False):
            self._fail(409, "Please wait for the rehearsal to finish this turn.")
            return
        try:
            if state["rehearsal"].phase != "feedback" or state["live"]:
                self._fail(409, "Recorded questions are only available during feedback.")
                return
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
        state = self.server.state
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
        ticket = request.get("ticket")
        if "ticket" in request and not (type(ticket) is str and len(ticket) == 32 and (
                action in {"voice", "retry", *READ_ACTIONS} or action == "turn" and type(request.get("text")) is str
                and Rehearsal.is_control(request["text"], "start"))):
            self._fail(400, "Invalid live connection request.")
            return
        valid = (
            (action in {"status", "new", "voice", "finishVoice", "disconnect", "retry", "scenarios", "questions", *READ_ACTIONS}
                and set(request) in ({"action"}, {"action", "ticket"}))
            or (action == "loadScenario" and set(request) == {"action", "id"} and type(request["id"]) is str)
            or (action == "prepareLive" and set(request) == {"action", "next"}
                and request["next"] in ("voice", "retry", "start", *READ_ACTIONS))
            or (action == "settings" and set(request) == {"action", "values"} and type(request["values"]) is dict)
            or (action == "research" and set(request) == {"action", "query"} and type(request["query"]) is str)
            or (action == "turn" and set(request) in ({"action", "text"}, {"action", "text", "video"}, {"action", "text", "ticket"})
                and type(request["text"]) is str
                and ("video" not in request or type(request["video"]) is bool))
        )
        if not valid or (action == "turn" and not request["text"].strip()):
            self._fail(400, "Choose a valid rehearsal action.")
            return

        # A reset must be available even when a provider holds the turn lock.
        if action in {"new", "status"}:
            with self.server.control_lock:
                if action == "new" and state is self.server.state:
                    state["rehearsal"].cancel()
                    state["percept"].cancel()
                    self.server.state = _new_state()
                state = self.server.state
            try:
                self._json(200, _response(state, include_settings=True, busy=state["lock"].locked()))
            except RuntimeError as error:
                self._fail(500, str(error))
            return
        if state is not self.server.state or not state["lock"].acquire(blocking=False):
            self._fail(409, "Please wait for the rehearsal to finish this turn.")
            return
        try:
            if action == "settings":
                if state["live"]:
                    self._fail(409, "Finish the active voice session before changing settings.")
                    return
                try:
                    with self.server.control_lock:
                        if state is not self.server.state:
                            self._fail(409, "Rehearsal reset.")
                            return
                        save_settings(request["values"])
                        state.pop("live_ticket", None)
                except ValueError as error:
                    self._fail(400, str(error))
                    return
            elif action in {"scenarios", "loadScenario"}:
                rehearsal = state["rehearsal"]
                if state["live"] or not rehearsal.can_load:
                    self._fail(409, "Return to Scenarios before choosing another conversation.")
                    return
                if action == "scenarios":
                    self._json(200, _response(state, scenarios=rehearsal.saved_scenarios()))
                    return
                try:
                    state["reply"] = rehearsal.load_scenario(request["id"])
                    state.pop("live_ticket", None)
                except ValueError as error:
                    self._fail(400, str(error))
                    return
            elif action == "questions":
                rehearsal = state["rehearsal"]
                if not state["live"] or rehearsal.phase != "roleplay" or rehearsal.scene != "vienna":
                    self._fail(409, "Start the Vienna pitch before taking questions.")
                    return
                if not rehearsal.questions:
                    if not state["percept"].questions_requested and not state["percept"].take_questions():
                        self._fail(409, "The pitch is disconnected. Reconnect to take questions.")
                        return
                    rehearsal.questions = True
            elif action == "prepareLive":
                self._json(200, _prepare_live(state, request["next"]))
                return
            elif action == "retry":
                if state["rehearsal"].phase != "feedback":
                    raise RuntimeError("Retry is available after feedback.")
                self._json(200, _open_voice(state, action="retry", ticket=ticket))
                return
            elif action == "voice" or action in READ_ACTIONS:
                self._json(200, _open_voice(state, action=action, ticket=ticket))
                return
            elif action == "disconnect":
                _close_voice(state, interrupted=True)
            elif action == "finishVoice":
                if state["rehearsal"].phase not in {"prepare", "ready"}:
                    raise RuntimeError("Only setup and corrections use Finish voice.")
                _close_voice(state)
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
                    ticket=ticket,
                )
                self._json(200, result)
                return
            self._json(200, _response(state, include_settings=action == "settings"))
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
    parser.add_argument("--vienna", action="store_true", help="load the two-minute Vienna pitch ready to play")
    args = parser.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.control_lock = threading.Lock()
    server.state = _new_state()
    if args.vienna:
        server.state["reply"] = server.state["rehearsal"].load_scenario("vienna")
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
