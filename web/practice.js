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
    start({ mode, onStatus, onLine }) {
      this.stop();
      const key = ["pitch", "car", "custom"].includes(mode) ? mode : "custom";
      state = { onStatus, onLine, mode: key, questions: scripts[key], index: 0 };
      ask();
    },
    next() {
      if (state && state.index < state.questions.length) ask();
    },
    feedback() {
      if (!state) return { tip: "Try again and review one answer aloud." };
      let tip = "Start with a clear point, then support it with one specific example.";
      if (state.mode === "pitch") tip = "Name one customer who paid, renewed or asked for a pilot. Explain what you learned from them.";
      if (state.mode === "car") tip = "Say what happened, take responsibility and offer a concrete next step for transport or repairs.";
      this.stop();
      return { tip };
    },
    stop() {
      stopSpeech();
      state = null;
    }
  };
})();
