import json
import mimetypes
import uuid
import webbrowser
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from research import search
from runtime import ensure_agent, research_key, save_research_key, save_setup, shutdown, status

HOST = "127.0.0.1:8765"
ORIGIN = "http://127.0.0.1:8765"
WEB = Path(__file__).with_name("web")
FILES = {"/": "index.html", **{f"/{name}": name for name in (
    "index.html", "style.css", "app.js", "live.js", "practice.js", "dictate.js", "research.js"
)}}
assert all((WEB / name).resolve().parent == WEB.resolve() for name in FILES.values())


class Handler(BaseHTTPRequestHandler):
    server_version = "Rehearsal/1"

    def _send(self, code, payload, content_type="application/json; charset=utf-8"):
        body = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(body)

    def _error(self, code, message):
        self._send(code, {"error": message})

    def _read_json(self):
        if self.headers.get("Host") != HOST or self.headers.get("Origin") != ORIGIN:
            raise PermissionError
        if self.headers.get_content_type() != "application/json":
            raise TypeError
        if self.headers.get("Transfer-Encoding"):
            raise ValueError
        try:
            size = int(self.headers.get("Content-Length", ""))
        except (TypeError, ValueError):
            raise ValueError
        if size < 0 or size > 8192:
            raise OverflowError
        raw = self.rfile.read(size)
        if len(raw) != size:
            raise ValueError
        value = json.loads(raw)
        if not isinstance(value, dict):
            raise ValueError
        return value

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path == "/status":
            try:
                self._send(200, status())
            except Exception:
                self._error(500, "Status unavailable")
            return
        filename = FILES.get(path)
        if filename is None:
            self._error(404, "Not found")
            return
        try:
            body = (WEB / filename).read_bytes()
        except OSError:
            self._error(404, "Not found")
            return
        self._send(200, body, mimetypes.guess_type(filename)[0] or "application/octet-stream")

    def do_POST(self):
        try:
            data = self._read_json()
        except PermissionError:
            self._error(403, "Forbidden")
            return
        except TypeError:
            self._error(415, "Content-Type must be application/json")
            return
        except OverflowError:
            self._error(413, "Request body too large")
            return
        except ValueError:
            self._error(400, "Invalid JSON request")
            return

        path = urlsplit(self.path).path
        if path == "/setup":
            try:
                self._send(200, save_setup(data))
            except (ValueError, RuntimeError) as exc:
                self._error(400, str(exc))
            except Exception:
                self._error(500, "Setup failed")
            return
        if path == "/research":
            mode, query = data.get("mode"), data.get("query")
            supplied_key = data.get("apiKey", "")
            if mode not in ("pitch", "custom"):
                self._error(400, "Research is available for investor pitches and custom scenes.")
                return
            if not isinstance(supplied_key, str):
                self._error(400, "Enter a valid Olostep API key.")
                return
            supplied_key = supplied_key.strip()
            try:
                result = search(query, supplied_key or research_key())
                if supplied_key:
                    save_research_key(supplied_key)
                self._send(200, result)
            except (ValueError, RuntimeError) as exc:
                self._error(400, str(exc))
            except Exception:
                self._error(502, "Research is unavailable. Try again or continue without research.")
            return
        if path != "/session":
            self._error(404, "Not found")
            return

        mode, role, research = data.get("mode"), data.get("role", ""), data.get("research", "")
        if mode not in ("pitch", "car", "custom") or not isinstance(role, str):
            self._error(400, "Invalid session request")
            return
        if not isinstance(research, str) or len(research) > 1200:
            self._error(400, "Research context must be at most 1200 characters")
            return
        if mode == "custom" and (not role.strip() or len(role) > 1200):
            self._error(400, "Custom role must contain 1 to 1200 characters")
            return
        try:
            config = ensure_agent()
            from livekit.api import AccessToken, RoomAgentDispatch, RoomConfiguration, VideoGrants

            room = "rehearsal-" + uuid.uuid4().hex
            token = (
                AccessToken(config["LIVEKIT_API_KEY"], config["LIVEKIT_API_SECRET"])
                .with_identity("speaker")
                .with_ttl(timedelta(minutes=2))
                .with_grants(VideoGrants(room_join=True, room=room))
                .with_room_config(RoomConfiguration(agents=[RoomAgentDispatch(
                    agent_name="rehearsal",
                    metadata=json.dumps({"mode": mode, "role": role if mode == "custom" else "",
                                         "research": research if mode != "car" else ""}, ensure_ascii=False),
                )]))
                .to_jwt()
            )
            self._send(200, {"url": config["LIVEKIT_URL"], "token": token})
        except (ValueError, RuntimeError) as exc:
            self._error(400, str(exc))
        except Exception:
            self._error(500, "Could not start rehearsal")

    def log_message(self, fmt, *args):
        pass


def serve():
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    except OSError as exc:
        raise SystemExit(f"Could not open {ORIGIN}. {exc.strerror}. Open web/index.html for the offline preview.")
    try:
        print(f"Rehearsal is running at {ORIGIN}. Press Control-C to quit.", flush=True)
        webbrowser.open(ORIGIN)
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
        shutdown()


if __name__ == "__main__":
    serve()
