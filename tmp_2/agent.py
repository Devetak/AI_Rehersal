"""Use the shared rehearsal worker with Percept's stock Derek voice."""
import sys
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from livekit.plugins.mazed import PerceptSession
from tmp import agent as shared


def character_session(**options):
    options["voice"] = "derek"
    return PerceptSession(**options)


# The shared entry point hardcodes its voice. Scope the override to this worker process.
shared.mazed = SimpleNamespace(PerceptSession=character_session)
if __name__ == "__main__":
    shared.cli.run_app(shared.server)
