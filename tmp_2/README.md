# Rehearsal with an illustrated partner

Open [web/index.html](web/index.html) for the free preview. The centre Play button starts three scripted questions. The sliders let you choose an investor, a friend or a custom scene. Preview uses the browser's local English voice when available, with captions if it has no suitable voice. The camera and microphone stay off.

## Live conversation

1. Keep this folder beside [the shared demo](../tmp/). Double-click [Start.command](Start.command) on macOS and leave Terminal open. The browser opens [the local app](http://127.0.0.1:8766). The launcher reuses installed LiveKit and Mazed packages when available. On a fresh Mac, install Python 3.13 and `uv` first.
2. Click the camera icon. Choose a scene and, if prompted, use **Set up live** to enter a [LiveKit Cloud](https://cloud.livekit.io/) project URL, key, matching secret and a [Mazed](https://percept.mazed.ai/) key. Settings are saved in the Git-ignored `tmp_2/.env`. The app also checks the environment and reads existing settings from the root `.env.local` and `tmp/.env`. Keep all three files private.
3. Optional searches use Olostep before the call. Only enter public topics. Custom scenes can use local Whisper dictation.
4. Click **Start live session** and allow camera and microphone access. LiveKit carries the call to Percept-1. Speak first. Use **Ask for feedback** to switch to coaching and **End session** to disconnect. Live calls and searches use provider credits. Ctrl+C stops the local server.

## Change the portrait

Open Codex in `tmp_2/`, attach a reference photo and ask `$character-from-image Make this person my rehearsal partner.` The [skill](.agents/skills/character-from-image/SKILL.md) describes how to redraw the [SVG character](web/portrait.js). It changes the illustration only. The live character uses Percept’s stock Derek voice. Its mouth follows the partner’s audio level, so the movement is approximate.
