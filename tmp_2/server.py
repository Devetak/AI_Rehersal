import os
import sys
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.dont_write_bytecode = True
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
sys.path[:0] = [str(ROOT / "tmp"), str(ROOT)]
import runtime
from tmp import server as app

# Take a read-only snapshot before switching the shared worker to this demo's paths.
# The request threads never switch directories or write back inherited credentials.
fallback = runtime._read_file()
runtime._ENV_FILE = ROOT / ".env.local"
fallback.update({k: v for k, v in runtime._read_file().items() if v})
runtime._DIR = BASE
runtime._ENV_FILE = BASE / ".env"
local_config = runtime._config
local_research_key = runtime.research_key

def _config():
    return {k: value or fallback.get(k, "") for k, value in local_config().items()}

def _research_key():
    return os.environ.get("OLOSTEP_API_KEY", "").strip() or local_research_key() or fallback.get("OLOSTEP_API_KEY", "")

runtime._config = _config
runtime.research_key = app.research_key = _research_key
app.HOST = "127.0.0.1:8766"
app.ORIGIN = "http://127.0.0.1:8766"
app.WEB = BASE / "web"
app.FILES = {"/": "index.html", **{f"/{n}": n for n in ("index.html", "style.css", "app.js", "portrait.js", "live.js")}}
app.FILES.update({f"/tmp/web/{n}": f"../../tmp/web/{n}" for n in ("dictate.js", "research.js")})
if (ROOT / ".venv/livekit.js").is_file():
    app.FILES["/livekit.js"] = "../../.venv/livekit.js"


def serve():
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", 8766), app.Handler)
    except OSError as exc:
        raise SystemExit(f"Cannot open {app.ORIGIN}. {exc.strerror}. Open web/index.html for the free preview.")
    try:
        print("Rehearsal is running at http://127.0.0.1:8766. Press Control-C to quit.", flush=True)
        webbrowser.open(app.ORIGIN)
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
        runtime.shutdown()


if __name__ == "__main__":
    serve()
