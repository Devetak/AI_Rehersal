# AI Rehearsal

Everybody in life has things they dread doing — pitching in front of a full room or speaking to a friend about your feelings for them, or perhaps admitting to your parents that you have been keeping a secret for a long time.

And one of the issues with that is that we don't know how they're gonna react. And we only get one chance at presenting, at showing ourselves.

But what if, before it happened in real life, you could practice over and over and over and over again to make sure that any possible response was covered, to make sure that your delivery and your body language were perfect, and to be comfortable with the decision to speak up?

That's exactly the premise behind Nathan Fielder's rehearsal TV show. In that case, Nathan puts a lot of effort and energy into building perfect sets and hiring actors and whatnot.

But what if everybody could have their own Nathan at home? What if you, too, could rehearse, over and over and over again, any situation that you might want to?

That's exactly what AI Rehearsal offers you.

First, pick a scenario. You explain it to Mazed Percept-1 the same way as you would explain it to a friend over the phone. And thanks to Olostep, you can look up your audience online.

Like, what do you dread? Who's involved? What's at stake? How does the other person act in general?

And you get asked questions back until the scenario is perfect, until it matches the idea as much as it can.

And then, once this is fixed, you go into the real practice mode. Percept-1 plays the other person. You get to do it over and over again. And with Grok Build powering the intelligence in the back, you are able to practice, over and over again, whatever scenario you want and get feedback on it afterwards.

Once you finish, Grok Build writes your feedback. It can include a pause that Percept-1 heard or, if you had your camera on, a gesture it saw. You can read the feedback or have Percept-1 read it to you.

And then practice again. Practice again. Try new things. What if you did it this way instead of that way?

And of course, once you are ready, the only thing left to do is to do it in real life. But for that, you don't need AI.

[Setup](AGENTS.md) · [Vienna pitch](DEMO.md) · [90-second demo](DEMO.md#90-second-demo) · [Offline preview](tmp_2/README.md)

## Start here

For a quick look, open `tmp_2/web/index.html` from your local copy and press Play. You’ll get three scripted questions without keys, a camera or a microphone.

Double-click `Rehearse.command`, then choose how to start.

- **New Scenario** — Type your situation or tap the **microphone** and describe it to Sophie. For a pitch, name your audience so Olostep can look up their public work. Tap the **square** to finish voice setup. Grok drafts and saves the scene. You can make corrections, practise now, or tap **Scenarios** to come back later.
- **Load Scenario** — Pick a saved scene or try **Grok Build Hackathon Vienna**. Loading opens a fresh copy without calling a model or starting your devices. Your previous feedback stays in its own folder.

> I scratched the car Maya lent me. She doesn’t know yet. I want to tell her, apologise and offer to pay for the repair.

Maya knows she lent you the car. She hears about the scratch from you.

Tap **Play** and speak first when the timer turns green. The camera starts in the background. Use the camera icon to switch it off. In the Vienna demo, pitch AI Rehearsal for two minutes and tap **Take questions** when you want the simulated judge to respond.

Tap **End rehearsal** to read your feedback. Choose **Listen with Percept-1** to hear it in Derek’s voice. Playback sends the displayed text to Percept and keeps the microphone and camera off. You can reopen **Read feedback**, ask a follow-up or tap **Retry**. Each attempt gets its own `scenario.md` and `feedback.md` under `rehearsals/`.

Percept can report a pause or a visible gesture after the rehearsal. It needs clear evidence, and visual observations require a camera. The app does not score body language or infer how you feel.

The rings mean wait. Two notes mean it’s your turn. If a call drops, tap the mic to reconnect or the square for feedback on what you’ve said so far.

**Setup** — Use the gear for keys. Provider charges may apply to calls, playback and searches.

**Portrait** — Attach a reference photo in Codex and ask [`$character-from-image`](.agents/skills/character-from-image/SKILL.md) to draw your partner.

## Tech Stack

| Component | Role |
| --- | --- |
| Python 3.12 | Runs the local server and saves scenarios and feedback as Markdown. |
| HTML, CSS and JavaScript | Show the controls, portrait, camera preview and written feedback. |
| Grok Build CLI | Drafts scenarios, writes feedback after rehearsal and answers follow-up questions. Its web search is disabled. |
| Mazed Percept-1 | Asks setup questions, plays the other person and can read feedback aloud in Derek’s voice. |
| LiveKit | Carries live audio and optional video during rehearsal. Feedback playback uses audio only. |
| faster-whisper (`base.en`) | Transcribes both sides of the conversation and spoken follow-up questions on your Mac. |
| Olostep | Searches public sources about the audience you name. |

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
