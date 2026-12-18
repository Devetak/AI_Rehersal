"""Offline checks for written feedback and audio-only playback."""

import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from livekit import api

import app
from percept import _delivery_note


class FeedbackTest(unittest.TestCase):
    def test_delivery_needs_evidence(self):
        voice = "I heard a pause after the first sentence."
        movement = "I saw you raise one hand."
        self.assertEqual(_delivery_note(voice + "\n" + movement, True), voice + " " + movement)
        self.assertEqual(_delivery_note(voice + "\n" + movement, False), voice)
        self.assertIsNone(_delivery_note(movement, False))
        for reply in ("What is your plan?", "I heard your pitch.", "I saw you nod nervously.", "NO_OBSERVATION"):
            self.assertIsNone(_delivery_note(reply, True))

    def test_reader_can_only_receive_media(self):
        config = {name: secrets.token_hex(24) for name in app.LIVE_KEYS}
        run = app.Rehearsal()
        state = {"rehearsal": run, "percept": app.Percept(), "reply": "", "live": False}
        with (
            tempfile.TemporaryDirectory() as folder,
            patch("rehearsal._ROOT", Path(folder)),
            patch("app.load_config", return_value=config),
            patch.dict(app.STATIC, {"/livekit.js": (Path(__file__), "")}),
            patch.object(run, "_grok", side_effect=["Keep the example.", "Pause here."]),
            patch.object(state["percept"], "start", return_value={"url": "local"}) as start,
        ):
            run.load_scenario("vienna")
            run.start_roleplay()
            with self.assertRaises(RuntimeError):
                app._prepare_live(state, "readFeedback")
            run.add_live_line("user", "Here is an example.")
            app._turn(state, "End rehearsal")
            saved = run._run_dir / "feedback.md"
            original = saved.read_text()
            app._turn(state, "Where can I pause?")
            verifier = api.TokenVerifier(config["LIVEKIT_API_KEY"], config["LIVEKIT_API_SECRET"])
            for action, text in (("readFeedback", "Keep the example."), ("readAnswer", "Pause here.")):
                reservation = app._prepare_live(state, action)
                grants = verifier.verify(reservation["live"]["token"]).video
                self.assertFalse(grants.can_publish)
                self.assertTrue(grants.can_subscribe and grants.can_publish_data)
                app._open_voice(state, action=action, ticket=reservation["ticket"])
                start.assert_called_with(text, phase="feedback", room_name=grants.room, pitch=False)
                app._close_voice(state)
            self.assertEqual(saved.read_text(), original)
            run.start_roleplay()
            self.assertFalse(run.feedback)
