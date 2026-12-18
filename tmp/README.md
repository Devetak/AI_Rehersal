# Rehearsal

On this Mac, double-click **Start.command** in Finder. Keep Terminal open while using the app. Control-C stops the local server. The launcher uses Python 3.13 and uv. Both were already installed on this Mac.

## Try it for free

Open **Local preview** for three scripted questions. Choose **Start preview** to see your camera and estimate mic activity, or **Practice without devices** to skip both permissions. This mode gives a self-review tip. It does not evaluate your answers.

You can also open [web/index.html](web/index.html) directly for the preview. If a browser blocks microphone access or downloads in a file tab, use **Start.command**.

## Research a scene with Olostep

Open **Start.command**, select **Investor pitch** or **Custom scene**, then expand **Research with Olostep**. You can search before setting up LiveKit. Use the event promo code on the [billing page](https://www.olostep.com/dashboard/plans) and get an [Olostep API key](https://www.olostep.com/dashboard/api-keys). Enter the key in the research panel. The first successful search saves it in the private, Git-ignored `.env` file.

Enter a public topic such as “European seed funding benchmarks for climate software” and press **Search**. Olostep receives the topic only. The app keeps the character description, dictation and call out of the search. One [Olostep search](https://docs.olostep.com/features/search) costs 15 credits. The app requests zero data retention and shows up to three linked excerpts.

Check the excerpts before you begin. **Remove research** clears them. Changing the scene or editing its description also clears them. The preview can ask about a source and the live partner can draw on relevant excerpts. Search results can be incomplete or wrong. The borrowed-car conversation skips research.

## Use Percept-1

1. Create a [LiveKit Cloud project](https://cloud.livekit.io/). In your project, open **Settings → API keys**. Copy your project URL, API key and secret into **Set up live**. The project URL starts with `wss://`. If prompted, enter your Mazed beta key as well.
2. Select **Percept-1 live**. Choose **Investor pitch**, **The borrowed car** or **Custom scene**. You can type or press **Dictate**, speak for up to 25 seconds, then press **Stop** and edit the text. English Whisper downloads on first use and transcribes in the browser. The preview uses general questions for custom scenes.
3. Press **Start live session** and allow camera and microphone access. On first use the app installs the [Mazed plugin](https://percept.mazed.ai/#install) and LiveKit in a private environment. Wait for the ready message and speak first.
4. Choose **Ask for feedback** or say “End rehearsal” to get spoken coaching. Press **End session** to disconnect. Asking for feedback keeps the call open.

Live calls use credits. LiveKit carries the microphone and camera to Mazed. The demo does not save recordings or transcripts to disk. Keep the local `.env` file private. Do not share the whole folder with credentials inside it.
