"""Offline checks for written feedback and audio-only playback."""

import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from livekit import api

import app
import rehearsal
from percept import _delivery_note


class FeedbackTest(unittest.TestCase):
    def test_vienna_review_and_retry(self):
        state = app._new_state()
        run = state["rehearsal"]
        room = state["percept"]
        with (
            tempfile.TemporaryDirectory() as folder,
            patch("rehearsal._ROOT", Path(folder)),
            patch("app.load_config", return_value=dict.fromkeys(app.LIVE_KEYS, "")),
            patch.object(run, "_grok", return_value="Pause here.") as grok,
            patch.object(run._cancelled, "wait") as wait,
            patch.object(room, "observe_delivery") as observe,
        ):
            run.load_scenario("vienna")
            run.start_roleplay()
            state["live"] = True
            room._add_line("user", "I borrowed a car.")
            with patch("time.monotonic", side_effect=[100, 102]):
                response = app._turn(state, "End rehearsal", include_observation=True)
            wait.assert_called_once_with(13)
            observe.assert_not_called()
            grok.assert_not_called()
            self.assertFalse(response["liveActive"])
            self.assertIsNot(room, state["percept"])
            self.assertEqual(response["phase"], "feedback")
            self.assertEqual(response["reply"], response["feedback"])
            self.assertFalse((run._run_dir / "feedback.md").exists())
            self.assertEqual(run.turn("Where can I pause?"), "Pause here.")
            self.assertIn("I borrowed a car.", grok.call_args.args[0])
            self.assertIn(run.feedback, grok.call_args.args[0])
            run.start_roleplay()
            self.assertFalse(run.feedback)
            path = Path(folder) / "demo" / "vienna.local.txt"
            path.parent.mkdir()
            path.write_text("Keep the example.")
            self.assertEqual(run.turn("End rehearsal"), "Keep the example.")
            grok.assert_called_once()

    def test_reset_interrupts_review(self):
        with tempfile.TemporaryDirectory() as folder, patch("rehearsal._ROOT", Path(folder)):
            run = app.Rehearsal()
            run.load_scenario("vienna")
            run.start_roleplay()
            run.cancel()
            with self.assertRaisesRegex(RuntimeError, "reset"):
                run.turn("End rehearsal")
            self.assertFalse(run.feedback)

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
            scene = dict(rehearsal._VIENNA, counterpart="A different judge")
            run.load_scenario(run._save_scenario(scene, new=True).name)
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
