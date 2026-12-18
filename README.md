# AI Rehearsal

Practise a difficult conversation out loud. The AI plays the other person. Afterwards, ask what worked and how else you could have said it.

> I scratched the car Maya lent me. She doesn’t know yet. I want to tell her, apologise and offer to pay for the repair.

Maya knows she lent you the car. She hears about the scratch from you.

[Setup](AGENTS.md) · [90-second demo](DEMO.md) · [Offline preview](tmp_2/README.md)

## Start here

For a quick look, open `tmp_2/web/index.html` from your local copy and press Play. You’ll get three scripted questions without keys, a camera or a microphone.

1. Double-click `Rehearse.command`. Tap the **microphone** and tell Sophie what you want to practise. Tap the **square** to finish setup. You can also type while idle.
2. Grok drafts the scene. For a pitch, name your audience so Olostep can look up their public work. Listen to the summary and correct it by voice or text.
3. Tap **Play**. When the green **Rehearsing** timer appears, speak first. Derek plays the other person and waits through brief pauses. The camera starts in the background. Tap the camera icon to turn it off.
4. Tap **End rehearsal** for feedback. Ask Grok a follow-up or tap **Retry**. Each attempt gets its own `scenario.md` and `feedback.md` under `rehearsals/`.

The rings mean wait. Two notes mean it’s your turn. If a call drops, tap the mic to reconnect or the square for feedback on what you’ve said so far.

**Setup** — Use the gear for keys. Percept and LiveKit handle live calls. Whisper transcribes both sides locally and records spoken feedback questions. Public search requires Olostep. Grok’s web search is disabled. Provider charges may apply.

**Portrait** — Attach a reference photo in Codex and ask [`$character-from-image`](.agents/skills/character-from-image/SKILL.md) to draw your partner.

## Video feedback and search

The [standalone demo](tmp/) runs independently of the Grok app above. Mazed Percept-1 sees and hears you through LiveKit, plays your chosen character, then gives spoken feedback. You can use Olostep to research a scene before the call.

On macOS with Python 3.13 and `uv` installed, double-click [`tmp/Start.command`](tmp/Start.command) to open [the local app](http://127.0.0.1:8765). **Local preview** needs no keys. It uses scripted questions and cannot assess your performance.

1. Choose **Investor pitch**, **The borrowed car** or **Custom scene**. For a custom scene, type the character and situation or use **Dictate**. English Whisper downloads on first use and runs in the browser.
2. For pitches and custom scenes, you can open **Research with Olostep**, enter an [API key](https://www.olostep.com/dashboard/api-keys) and search for a public topic such as “European seed funding benchmarks”. Only the query goes to Olostep. Review up to three linked excerpts. The agent can draw on them during the call unless you select **Remove research**.
3. Choose **Percept-1 live** and **Set up live**. Enter your [Mazed](https://percept.mazed.ai/) key and [LiveKit Cloud](https://cloud.livekit.io/) project URL, API key and secret. Click **Start live session**, allow camera and microphone access, then speak first.
4. Click **Ask for feedback** or say “End rehearsal”. The coach points out one strength, one change and a sentence to try, drawing on what it saw or heard. Click **End session** to disconnect.

### Modules in `tmp/`

| Task | Files | How they connect |
| --- | --- | --- |
| Roleplay and coaching | [agent.py](tmp/agent.py) | Builds the character prompt from the scene and optional excerpts. The same Percept session gives spoken feedback. |
| Camera and microphone | [web/app.js](tmp/web/app.js), [web/live.js](tmp/web/live.js) | Capture both tracks, publish them through LiveKit, play the reply and send the feedback request. |
| Scene research | [web/research.js](tmp/web/research.js), [research.py](tmp/research.py) | Search through `POST /research` before the call and pass excerpts to `POST /session`. Search works without LiveKit. |
| Startup and credentials | [server.py](tmp/server.py), [runtime.py](tmp/runtime.py), [requirements.txt](tmp/requirements.txt) | Serve the page, install live dependencies on first use, start the worker and issue a short-lived room token. |
| Dictation and preview | [web/dictate.js](tmp/web/dictate.js), [web/practice.js](tmp/web/practice.js) | Transcribe the scene locally and run scripted practice. |

For automation, `GET /status` reports whether credentials are present. A live call still needs a browser to publish camera and microphone tracks. Keep the Git-ignored `tmp/.env` private. Live calls and searches can use provider credits.
