"""Shared local Whisper helpers for recorded turns and live room audio."""

import io
import wave
from functools import cache


@cache
def _whisper_model():
    from faster_whisper import WhisperModel

    return WhisperModel("base.en", device="cpu", compute_type="int8")


def transcribe_pcm(data: bytes, sample_rate: int = 16000) -> list[tuple[float, str]]:
    """Transcribe in-memory mono int16 PCM and return segment offsets and text."""
    audio = io.BytesIO()
    with wave.open(audio, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(sample_rate)
        writer.writeframes(data)
    audio.seek(0)
    segments, _ = _whisper_model().transcribe(audio, language="en", vad_filter=True)
    return [
        (float(segment.start), segment.text.strip())
        for segment in segments
        if segment.text.strip()
    ]
