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

> Hey [insert favourite AI agent], download and launch <https://github.com/Devetak/AI_Rehersal>. If you need any API keys, ask.

For the [Vienna pitch](DEMO.md), double-click `demo/Vienna.command` and press **Play**.

## API keys

Enter these in **Settings** on your Mac. Grok Build uses your login.

- [Mazed Percept-1](https://percept.mazed.ai/#install) requires `MAZED_API_KEY` for live voice.
- [LiveKit Cloud](https://cloud.livekit.io/) requires `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` and the project URL `LIVEKIT_URL` from the same project.
- [Olostep](https://www.olostep.com/dashboard/api-keys) only needs `OLOSTEP_API_KEY` if you want to research your audience.

## Tech Stack

| Component | Role |
| --- | --- |
| <img src="docs/logos/grok.png" width="18" align="middle" alt=""> Grok Build CLI | Drafts scenarios, writes feedback after rehearsal and answers follow-up questions. |
| <img src="docs/logos/mazed.svg" width="18" align="middle" alt=""> Mazed Percept-1 | Asks setup questions, plays the other person and can read feedback aloud in Derek’s voice. |
| <img src="docs/logos/livekit.png" width="18" align="middle" alt=""> LiveKit | Carries live audio and optional video during rehearsal. Feedback playback uses audio only. |
| <img src="docs/logos/systran.png" width="18" align="middle" alt=""> faster-whisper | Transcribes both sides of the conversation and spoken follow-up questions on your Mac. |
| <img src="docs/logos/olostep.png" width="18" align="middle" alt=""> Olostep | Searches public sources about the audience you name. |

---

<p align="center">Built with ❤️ in Austria 🇦🇹</p>
