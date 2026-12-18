(() => {
  const button = document.getElementById('dictate');
  const note = document.getElementById('dictation');
  const role = document.getElementById('role');
  const controls = document.querySelectorAll('#start, #read, #setupButton, .scenes, .engine');
  let whisper, recorder, timer, generation = 0;

  function setState(label, busy, recording = false) {
    for (const control of controls) control.disabled = busy;
    button.disabled = busy && !recording;
    button.setAttribute('aria-pressed', String(recording));
    button.textContent = recording ? 'Stop' : 'Dictate';
    note.textContent = label;
  }

  async function transcribe(blob, id) {
    if (!blob.size) throw Error('Empty recording');
    const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
    if (!whisper) {
      note.textContent = 'Loading English Whisper… The first download can take a minute.';
      const {pipeline, env} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1;
      whisper = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', {
        dtype: 'q8', device: 'wasm'
      });
    }
    if (generation !== id) return;
    note.textContent = 'Transcribing on this device…';
    const result = await whisper(audio.getChannelData(0));
    if (generation !== id) return;
    const words = result.text.trim();
    if (!words) return setState('No speech detected. Try again.', false);
    const text = [role.value.trimEnd(), words].filter(Boolean).join(' ');
    role.value = text.slice(0, role.maxLength);
    role.dispatchEvent(new Event('input'));
    role.focus();
    role.setSelectionRange(role.value.length, role.value.length);
    setState(text.length > role.maxLength ? 'Scene truncated at 1,200 characters.' : 'Review your scene before you start.', false);
  }

  function stop() {
    clearTimeout(timer);
    if (recorder?.state === 'recording') {
      setState('Preparing audio…', true);
      recorder.stop();
    }
  }

  button.addEventListener('click', async () => {
    if (recorder) return stop();
    const id = ++generation;
    let stream;
    setState('Allow microphone access to dictate.', true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}});
      if (id !== generation) return;
      const clips = [];
      recorder = new MediaRecorder(stream);
      const capture = recorder;
      const audio = await new Promise((resolve, reject) => {
        capture.ondataavailable = event => clips.push(event.data);
        capture.onerror = reject;
        capture.onstop = () => resolve(new Blob(clips, {type: capture.mimeType}));
        capture.start();
        setState('Listening for up to 25 seconds. Press Stop when done.', true, true);
        timer = setTimeout(stop, 25000);
      });
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      if (id !== generation) return;
      recorder = null;
      setState('Preparing audio…', true);
      await transcribe(audio, id);
    } catch (error) {
      if (id !== generation) return;
      clearTimeout(timer);
      recorder = null;
      setState(error.name === 'NotAllowedError'
        ? 'Allow microphone access or type the scene.'
        : 'Whisper was unavailable. Try Start.command or use Edit → Start Dictation on Mac.', false);
    } finally {
      stream?.getTracks().forEach(track => track.stop());
    }
  });
  window.addEventListener('pagehide', () => {
    generation++;
    stop();
    recorder?.stream.getTracks().forEach(track => track.stop());
    recorder = null;
    setState('Dictate or type your scene.', false);
  });
})();
