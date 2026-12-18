"""Exercise the Vienna ending without a provider or media devices."""

import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from percept import Percept, RoleplayAgent


class ViennaTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.pitch = Percept()
        self.pitch._pitch_waiting = True
        self.pitch._loop = asyncio.get_running_loop()
        self.pitch._close_event = asyncio.Event()
        self.agent = RoleplayAgent("Judge", self.pitch)
        self.reply = Mock()
        self.pitch._session = SimpleNamespace(current_agent=self.agent, generate_reply=self.reply)
        self.pitch._room = SimpleNamespace(local_participant=AsyncMock())

    def line(self, text, final=True):
        self.pitch._on_user_transcribed(SimpleNamespace(transcript=text, is_final=final))

    async def test_split_cue_only_once(self):
        self.line("Any questions?")
        self.line("This is it, any questions?", final=False)
        self.line("That is the demo. This is it.")
        self.assertIsNone(self.pitch._opening_task)
        with patch("percept.ROLEPLAY_SILENCE", 0):
            self.line("ANY QUESTIONS?")
            await self.pitch._opening_task
        self.line("This is it, any questions?")
        self.assertFalse(self.pitch.take_questions())
        self.reply.assert_called_once()
        self.assertIn("This is a terrible idea, thank you.", self.reply.call_args.kwargs["instructions"])
        self.pitch._room.local_participant.set_attributes.assert_awaited_once_with({"rehearsal.pitch": "questions"})

    async def test_speaking_again_cancels_the_joke(self):
        self.line("This is it, any questions?")
        self.agent.speech_started(None)
        self.line("I have another example.")
        await asyncio.sleep(0)
        self.assertTrue(self.pitch._opening_task.cancelled())
        self.reply.assert_not_called()
        self.assertTrue(self.pitch.take_questions())
        await asyncio.sleep(0)
        self.assertIn("ask one short", self.reply.call_args.kwargs["instructions"])

    async def test_no_cue_outside_the_pitch(self):
        self.pitch._pitch_waiting = False
        self.line("This is it, any questions?")
        self.assertIsNone(self.pitch._opening_task)
