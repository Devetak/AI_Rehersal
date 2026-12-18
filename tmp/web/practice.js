(() => {
  const scripts = {
    pitch: [
      "Hi, thanks for meeting with me. What problem are you solving, and who needs it most?",
      "How do you know customers want this, and what have you learned from them so far?",
      "Why is your team the right one to solve it, and what are you asking for next?"
    ],
    car: [
      "Hey, you wanted to talk? Is everything okay?",
      "Oh no, are you okay? What happened to the car?",
      "I need the car tomorrow. What can we do about transport and repairs?"
    ],
    custom: [
      "Thanks for speaking with me. Could you tell me a little about what you need?",
      "What matters most to you, and what would a good outcome look like?",
      "What is one concern or question you would want addressed before moving forward?"
    ]
  };

  let state = null;
  const stopSpeech = () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };
  const say = (text) => {
    if (!("speechSynthesis" in window)) return;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(v => v.localService && /^en(?:-|$)/i.test(v.lang || ""));
    if (!voice) return;
    stopSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.onerror = () => {};
    window.speechSynthesis.speak(utterance);
  };
  const ask = () => {
    const line = state.questions[state.index];
    state.onLine("partner", line);
    say(line);
    state.index++;
    if (state.index === state.questions.length) state.onStatus("last");
  };

  window.practice = {
    start({ mode, source, stream, onStatus, onLine }) {
      this.stop();
      const key = ["pitch", "car", "custom"].includes(mode) ? mode : "custom";
      const questions = [...scripts[key]];
      if (source && key !== 'car') {
        questions[1] = key === 'pitch'
          ? `Which claim in your pitch does the evidence from ${source} support? What still needs proof?`
          : `How does what you found on ${source} affect what you're asking me to do?`;
      }
      state = { onStatus, onLine, mode: key, questions, index: 0,
        audio: null, analyser: null, source: null, raf: 0,
        speechMs: 0, pauseMs: 0, silenceMs: 0, heardSpeech: false, last: 0, started: performance.now() };
      if (stream?.getAudioTracks?.().length && window.AudioContext) {
        try {
          state.audio = new AudioContext();
          state.audio.resume().catch(() => {});
          state.analyser = state.audio.createAnalyser();
          state.analyser.fftSize = 512;
          state.source = state.audio.createMediaStreamSource(stream);
          state.source.connect(state.analyser);
          const samples = new Uint8Array(state.analyser.fftSize);
          const tick = (now) => {
            if (!state?.analyser) return;
            state.analyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (const n of samples) { const x = (n - 128) / 128; sum += x * x; }
            const active = Math.sqrt(sum / samples.length) > 0.025;
            const dt = Math.min(120, Math.max(0, now - state.last));
            if (window.speechSynthesis?.speaking) {
              state.silenceMs = 0;
              state.heardSpeech = false;
            } else if (state.last && now - state.started > 350) {
              if (active) {
                state.speechMs += dt;
                if (state.heardSpeech && state.silenceMs > 250) state.pauseMs += state.silenceMs;
                state.heardSpeech = true;
                state.silenceMs = 0;
              } else if (state.heardSpeech) state.silenceMs += dt;
            }
            state.last = now;
            state.raf = requestAnimationFrame(tick);
          };
          state.raf = requestAnimationFrame(tick);
        } catch { state.analyser = null; }
      }
      state.onStatus("ready");
      ask();
    },
    next() {
      if (!state || state.index >= state.questions.length) return;
      ask();
    },
    feedback() {
      if (!state) return { headline: "Practice ended", detail: "No session data is available.", tip: "Try again and review one answer aloud." };
      stopSpeech();
      const measured = state.analyser && state.audio.state === 'running';
      const talk = Math.round(state.speechMs / 1000);
      const pauses = Math.round(state.pauseMs / 1000);
      const headline = measured ? "Your mic activity" : "Practice complete";
      const detail = measured
        ? `About ${talk} seconds of sound and ${pauses} seconds of pauses between sounds. This estimate uses volume only.`
        : "No mic timing is available. You can rehearse again with the camera and microphone on.";
      let tip = "Start with a clear point, then support it with one specific example.";
      if (state.mode === "pitch") tip = "Name one customer who paid, renewed or asked for a pilot. Explain what you learned from them.";
      if (state.mode === "car") tip = "Say what happened, take responsibility and offer a concrete next step for transport or repairs.";
      this.stop();
      return { headline, detail, tip };
    },
    stop() {
      stopSpeech();
      if (state) {
        cancelAnimationFrame(state.raf);
        try { state.source?.disconnect(); } catch {}
        try { state.analyser?.disconnect(); } catch {}
        state.audio?.close?.().catch?.(() => {});
      }
      state = null;
    }
  };
})();
