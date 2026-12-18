(() => {
  const root = document.querySelector('.studio');
  const statusText = document.querySelector('[role="status"]');
  const textEntry = document.querySelector('.text-entry');
  const stateLabel = document.querySelector('.state-label');
  const cameraPreview = document.querySelector('.camera-preview');
  const previewOnly = document.querySelector('.preview-only');
  let localCamera;
  const previewDialog = document.querySelector('[data-dialog="preview"]');
  const researchDialog = document.querySelector('[data-dialog="research"]');
  const previewLine = previewDialog.querySelector('.preview-line');
  const previewChoices = previewDialog.querySelector('.choice-list');
  const previewStart = previewDialog.querySelector('[data-preview-start]');
  const previewNext = previewDialog.querySelector('[data-preview-next]');
  const researchQuery = researchDialog.querySelector('#research-query');
  const sourceResults = researchDialog.querySelector('.source-results');
  const buttons = Object.fromEntries([...document.querySelectorAll('[data-action]')].map(b => [b.dataset.action, b]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let phase = 'prepare', busy = false, recording = false, liveStarting = false, liveMode = false, liveMuted = false;
  let liveAvailable = false, localMicFallback = false, livePurpose = '';
  let liveAgentState = '', liveDisconnecting = false, endingLive = false, cameraEnabled = false, cameraPending = false, videoUsed = false;
  let fallbackRequested = false, researchPending = false, disposed = false, recorder, stream, chunks = [], liveRoom, liveTimer, liveCleanup;
  let researchGeneration = 0, speechGeneration = 0, audioContext, chimeUntil = 0, sources = [], speaking = false, lastReply = '';
  let notice = '', sceneName = 'custom', speechFrame = 0, previewSpeechFrame = 0, timerFrame = 0, timerStarted = 0, portraitMeter = 0;
  const liveTracks = new Map();
  let agentAudioWaiter;

  function announce(text) { statusText.textContent = text; }
  function setScene(scene) {
    if (!['pitch', 'car', 'custom'].includes(scene)) return;
    sceneName = scene;
    window.portrait?.scene?.(scene);
  }
  function setPortraitLevel(level) {
    const value = reduced ? 0 : Math.max(0, Math.min(1, Number(level) || 0));
    window.portrait?.speak?.(value);
  }
  function animateReply(now) {
    if (!speaking || liveMode || recording || reduced || disposed) {
      speechFrame = 0; setPortraitLevel(0); return;
    }
    const pulse = Math.abs(Math.sin(now * .013) * Math.cos(now * .0031));
    setPortraitLevel(.12 + pulse * .58);
    speechFrame = requestAnimationFrame(animateReply);
  }
  function animatePreviewSpeech(now) {
    if (!previewDialog.open || previewDialog.dataset.playing !== 'true' || reduced || disposed) {
      previewSpeechFrame = 0; setPortraitLevel(0); return;
    }
    if (window.speechSynthesis?.speaking && !recording && !liveMode) {
      setPortraitLevel(.12 + Math.abs(Math.sin(now * .013) * Math.cos(now * .0031)) * .58);
    } else setPortraitLevel(0);
    previewSpeechFrame = requestAnimationFrame(animatePreviewSpeech);
  }
  function startTimer() {
    if (!timerElement) return;
    clearInterval(timerFrame); timerStarted = Date.now(); timerElement.hidden = false;
    const update = () => {
      const seconds = Math.floor((Date.now() - timerStarted) / 1000);
      timerElement.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    };
    update(); timerFrame = setInterval(update, 1000);
  }
  function stopTimer() {
    clearInterval(timerFrame); timerFrame = 0; timerStarted = 0;
    if (timerElement) { timerElement.textContent = ''; timerElement.hidden = true; }
  }
  const timerElement = document.querySelector('#timer');
  setScene('custom'); stopTimer();
  function sync() {
    root.dataset.phase = phase;
    const locked = busy || recording || liveStarting || liveMode || liveDisconnecting || endingLive || fallbackRequested || researchPending;
    if (buttons.settings) buttons.settings.disabled = locked;
    const waiting = busy || liveStarting || liveDisconnecting || endingLive || cameraPending || researchPending || liveAgentState === 'thinking';
    root.dataset.waiting = String(waiting);
    buttons.mic.dataset.waiting = String(waiting);
    buttons.mic.dataset.agentState = liveAgentState;
    const toolsHidden = liveMode || liveStarting || liveDisconnecting;
    buttons.preview.hidden = phase !== 'prepare' || toolsHidden;
    buttons.research.hidden = phase !== 'ready' || toolsHidden;
    buttons.research.dataset.linked = String(sources.length > 0);
    buttons.camera.hidden = phase !== 'roleplay';
    buttons.camera.disabled = liveStarting || liveDisconnecting || cameraPending || endingLive || fallbackRequested;
    previewOnly.hidden = !localCamera;
    const cameraTarget = liveMode ? 'Video goes to Percept-1.' : 'Local preview only.';
    buttons.camera.setAttribute('aria-label', `${cameraEnabled ? 'Turn camera off' : 'Turn camera on'}. ${cameraTarget}`);
    buttons.camera.setAttribute('aria-pressed', String(cameraEnabled));
    buttons.camera.dataset.listening = String(cameraEnabled);
    buttons.mic.dataset.listening = String(recording || liveMode && !liveMuted);
    const canStartLive = liveAvailable && !localMicFallback && ['prepare', 'ready'].includes(phase);
    buttons.mic.setAttribute('aria-label', liveMode ? liveMuted ? 'Unmute microphone' : 'Mute microphone'
      : recording ? 'Stop and send recording'
      : canStartLive ? 'Live mic. Tap to start a live voice session.' : 'Local mic. Tap to record a turn for transcription.');
    buttons.mic.querySelector('svg').innerHTML = liveMode && liveMuted
      ? '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8M4 4l16 16"/>'
      : recording ? '<rect x="6" y="6" width="12" height="12" rx="2"/>'
      : '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8"/>';
    buttons.mic.disabled = busy || liveStarting || liveDisconnecting || endingLive || fallbackRequested || researchPending || cameraPending;
    buttons.replay.disabled = locked || !lastReply;
    buttons.phase.hidden = phase === 'feedback' || phase === 'prepare' && !(liveMode && livePurpose === 'setup');
    buttons.phase.disabled = busy || recording || speaking || liveStarting || liveDisconnecting || endingLive || fallbackRequested || researchPending || cameraPending || (!['ready', 'roleplay'].includes(phase) && !(liveMode && livePurpose === 'setup'));
    const finishVoice = liveMode && livePurpose === 'setup';
    buttons.phase.setAttribute('aria-label', finishVoice ? 'Finish live voice' : phase === 'roleplay' ? 'End rehearsal' : 'Start rehearsal');
    buttons.phase.querySelector('svg').innerHTML = phase === 'roleplay' || finishVoice
      ? '<rect x="6" y="6" width="12" height="12" rx="2"/>'
      : '<path d="m9 5 10 7-10 7z"/>';
    buttons.new.hidden = phase !== 'feedback' || toolsHidden;
    buttons.new.disabled = locked;
    buttons.retry.hidden = phase !== 'feedback' || toolsHidden;
    buttons.retry.disabled = locked;
    buttons.preview.disabled = busy || recording || liveStarting || liveMode || liveDisconnecting || fallbackRequested || researchPending;
    buttons.research.disabled = buttons.preview.disabled;
    researchDialog.querySelector('#research-query').disabled = researchPending;
    researchDialog.querySelector('[data-research-search]').disabled = researchPending;
    researchDialog.querySelector('[data-research-remove]').disabled = researchPending || !sources.length;
    textEntry.disabled = locked;
    stateLabel.textContent = textEntry.hidden ? statusLabel(waiting) : '';
  }
  root.addEventListener('settingssaved', event => {
    liveAvailable = event.detail.liveAvailable;
    localMicFallback = false;
    sync();
  });
  function statusLabel(waiting) {
    if (notice) return notice;
    if (recording) return 'Recording';
    if (liveStarting) return 'Connecting';
    if (researchPending) return 'Searching';
    if (waiting) return 'Thinking';
    if (liveMode) {
      if (speaking || liveAgentState === 'speaking') return 'Speaking';
      if (liveMuted) return 'Muted';
      return 'Your turn';
    }
    if (speaking) return 'Speaking';
    if (liveMuted) return 'Muted';
    if (phase === 'ready') return liveAvailable && !localMicFallback ? 'Press play' : 'Local mic';
    if (phase === 'feedback') return 'Ask a question';
    if (phase === 'roleplay') return 'Local mic';
    if (phase === 'prepare') return liveAvailable && !localMicFallback ? 'Live mic' : 'Local mic';
    return 'Speak or type';
  }
  function unlockAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!audioContext && Audio) audioContext = new Audio();
    audioContext?.resume().catch(() => {});
  }
  addEventListener('pointerdown', unlockAudio, {once:true});
  addEventListener('keydown', unlockAudio, {once:true});
  function chime() {
    if (audioContext?.state !== 'running' || recording || disposed || performance.now() < chimeUntil) return;
    chimeUntil = performance.now() + 450;
    const start = audioContext.currentTime;
    [660, 880].forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator(), gain = audioContext.createGain(), at = start + index * .105;
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, at); gain.gain.exponentialRampToValueAtTime(.075, at + .018); gain.gain.exponentialRampToValueAtTime(.0001, at + .14);
      oscillator.connect(gain); gain.connect(audioContext.destination); oscillator.start(at); oscillator.stop(at + .15);
    });
  }
  function stopSpeech() {
    speechGeneration++;
    if (speaking) speechSynthesis.cancel();
    speaking = false;
    if (speechFrame) cancelAnimationFrame(speechFrame);
    speechFrame = 0;
    setPortraitLevel(0);
  }
  function speak(text, cue = true) {
    if (!text || !('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return false;
    const id = ++speechGeneration;
    if (speaking) speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    const voices = speechSynthesis.getVoices();
    const english = voices.filter(voice => voice.lang.toLowerCase().startsWith('en'));
    const preferredNames = ['daniel', 'alex', 'aaron', 'fred', 'james', 'tom', 'lee', 'david'];
    utterance.voice = english.find(voice => voice.localService && preferredNames.some(name => voice.name.toLowerCase().includes(name)))
      || english.find(voice => voice.localService) || english[0] || null;
    speaking = true;
    utterance.onstart = () => { if (id === speechGeneration && !reduced) { if (speechFrame) cancelAnimationFrame(speechFrame); speechFrame = requestAnimationFrame(animateReply); } };
    utterance.onend = () => { if (id === speechGeneration) { speaking = false; if (speechFrame) cancelAnimationFrame(speechFrame); speechFrame = 0; setPortraitLevel(0); sync(); if (cue) chime(); } };
    utterance.onerror = () => { if (id === speechGeneration) { speaking = false; if (speechFrame) cancelAnimationFrame(speechFrame); speechFrame = 0; setPortraitLevel(0); sync(); } };
    speechSynthesis.speak(utterance);
    sync(); return true;
  }
  async function sendRequest(url, options, recover = true, request = {}) {
    if (busy) return;
    const command = request.text?.trim().toLowerCase();
    if (command === 'end rehearsal') stopTimer();
    if (localCamera && command === 'end rehearsal') stopLocalCamera();
    if (!endingLive) {
      notice = request.action === 'voice' ? 'Connecting' : '';
      if (phase === 'ready' && command === 'start') notice = 'Connecting';
      if (phase === 'roleplay' && command === 'end rehearsal') notice = 'Preparing feedback';
      if (request.action === 'retry') notice = 'Connecting';
    }
    busy = true; stopSpeech(); sync(); announce(notice || 'Thinking');
    try {
      const response = await fetch(url, options);
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'The rehearsal could not continue.');
      if (typeof data.liveAvailable === 'boolean') liveAvailable = data.liveAvailable;
      if (['pitch', 'car', 'custom'].includes(data.scene)) setScene(data.scene);
      if (request.action === 'voice' && !data.live) localMicFallback = true;
      if (request.action === 'fallback') localMicFallback = true;
      if (request.action === 'finishVoice' || request.action === 'new') localMicFallback = false;
      const previousPhase = phase;
      if (['prepare','ready','roleplay','feedback'].includes(data.phase)) phase = data.phase;
      if (phase === 'roleplay' && previousPhase !== 'roleplay') startTimer();
      else if (previousPhase === 'roleplay' && phase !== 'roleplay') stopTimer();
      if (request.action === 'new') stopTimer();
      if (localCamera && phase !== 'roleplay') stopLocalCamera();
      if (Array.isArray(data.sources)) setSources(data.sources);
      else if (data.phase === 'ready' && previousPhase === 'ready' && (url === '/audio' || url === '/api')) setSources([]);
      if (request.action === 'new' || previousPhase === 'ready' && data.phase === 'ready' && (request.action === 'turn' || url === '/audio')) { researchQuery.value = ''; researchDialog.querySelector('.research-status').textContent = ''; }
      lastReply = typeof data.reply === 'string' ? data.reply : '';
      busy = false; if (!endingLive) notice = ''; sync(); announce(lastReply || 'Ready');
      if (data.live && !endingLive) startLive(data.live);
      else if (!endingLive && recover && lastReply) {
        const cue = !(request.action === 'voice' && !data.live);
        if (!speak(lastReply, cue) && cue) chime();
      }
      if (!data.live && phase === 'roleplay' && (previousPhase === 'ready' || request.action === 'retry')) toggleCamera();
      if (request.action === 'status' && data.liveActive) { fallbackRequested = true; sync(); send({action:'fallback'}); }
      return data;
    } catch (error) {
      if (request.action === 'voice') { liveAvailable = false; localMicFallback = true; }
      busy = false; notice = request.action === 'voice' ? 'Local mic' : 'Try again'; sync();
      const message = error.message || 'Connection failed. Try again.';
      announce(message); if (recover) speak(message, false);
      return null;
    }
  }
  function send(payload, recover = true) {
    const request = sendRequest('/api', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }, recover, payload);
    return payload.action === 'fallback' ? request.finally(() => { fallbackRequested = false; sync(); }) : request;
  }
  function setSources(items) {
    sources = items.filter(item => {
      try { const url = new URL(item.url); return ['https:','http:'].includes(url.protocol) && !url.username && !url.password; }
      catch { return false; }
    }).slice(0, 3);
    sourceResults.replaceChildren(...sources.map(source => {
      const item = document.createElement('li'), link = document.createElement('a'), desc = document.createElement('p');
      link.href = source.url; link.textContent = source.title || new URL(source.url).hostname; link.target = '_blank'; link.rel = 'noopener noreferrer';
      desc.textContent = source.description || ''; item.append(link, desc); return item;
    }));
    sync();
  }
  function closeTextEntry() { textEntry.value = ''; textEntry.hidden = true; }
  addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || busy || recording || liveStarting || liveMode || liveDisconnecting || fallbackRequested || researchPending) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === ' ' || event.key.length !== 1) return;
    if (event.target.closest?.('button, input, textarea, select, [contenteditable="true"]')) return;
    textEntry.hidden = false; textEntry.focus(); textEntry.value = event.key; event.preventDefault();
  });
  textEntry.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeTextEntry(); }
    if (event.key === 'Enter') {
      event.preventDefault();
      const text = textEntry.value.trim();
      if (text && !textEntry.disabled) { closeTextEntry(); send({action:'turn', text}); }
    }
  });
  function attachAudio(track, participant) {
    if (track.kind !== 'audio' || liveTracks.has(track)) return;
    const element = track.attach();
    const isAgent = !!participant?.identity.startsWith('rehearsal-agent-');
    liveTracks.set(track, {element, isAgent});
    element.autoplay = true; element.playsInline = true; document.body.appendChild(element);
    element.play().catch(() => fallbackLive('Live audio could not start.'));
    if (isAgent) {
      if (agentAudioWaiter?.room === liveRoom) agentAudioWaiter.resolve();
      clearInterval(portraitMeter);
      if (!reduced && !endingLive) portraitMeter = setInterval(() => {
        setPortraitLevel(participant.audioLevel || (participant.isSpeaking ? .45 : 0));
      }, 80);
    }
    clearTimeout(liveTimer); liveTimer = null;
  }
  function detachAudio(track) {
    const attached = liveTracks.get(track);
    if (!attached) return;
    track.detach(attached.element); attached.element.remove(); liveTracks.delete(track);
    if (attached.isAgent) { clearInterval(portraitMeter); setPortraitLevel(0); }
  }
  function attachExistingAudio(room) {
    for (const participant of room.remoteParticipants.values()) {
      for (const publication of participant.trackPublications.values()) if (publication.track) attachAudio(publication.track, participant);
    }
  }
  function waitForAgentAudio(room) {
    if ([...liveTracks.values()].some(track => track.isAgent)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { agentAudioWaiter = null; reject(Error('Live audio did not start.')); }, 9000);
      agentAudioWaiter = {room, resolve:() => { clearTimeout(timer); agentAudioWaiter = null; resolve(); }, reject:error => { clearTimeout(timer); agentAudioWaiter = null; reject(error); }};
    });
  }
  function cleanupLive() {
    if (liveCleanup) return liveCleanup;
    clearTimeout(liveTimer); liveTimer = null; clearInterval(portraitMeter); portraitMeter = 0; setPortraitLevel(0);
    const room = liveRoom; liveRoom = null; liveMode = false; liveStarting = false; liveMuted = false; liveDisconnecting = true;
    sync();
    liveCleanup = Promise.resolve().then(async () => {
      try {
        for (const [track, attached] of liveTracks) { try { track.detach(attached.element); } catch {} attached.element.remove(); }
        liveTracks.clear(); liveAgentState = ''; videoUsed = false; livePurpose = '';
        setPortraitLevel(0);
        if (agentAudioWaiter?.room === room) agentAudioWaiter.reject(Error('Live session closed.'));
        const preview = document.querySelector('.camera-preview'); preview.srcObject = null; preview.hidden = true;
        cameraEnabled = false;
        if (room) {
          try { await room.localParticipant.setMicrophoneEnabled(false); } catch {}
          try { await room.localParticipant.setCameraEnabled(false); } catch {}
          try { await room.disconnect(); } catch {}
        }
      } finally { liveDisconnecting = false; liveCleanup = null; sync(); }
    });
    return liveCleanup;
  }
  async function finishLiveSession(payload, label) {
    if (!liveRoom) return null;
    if (payload.text === 'End rehearsal') stopTimer();
    clearInterval(portraitMeter); portraitMeter = 0;
    endingLive = true; notice = label; sync();
    setPortraitLevel(0);
    for (const attached of liveTracks.values()) { attached.element.muted = true; attached.element.pause(); }
    try { await liveRoom.localParticipant.setMicrophoneEnabled(false); } catch {}
    try { await liveRoom.localParticipant.setCameraEnabled(false); } catch {}
    cameraEnabled = false;
    const preview = document.querySelector('.camera-preview'); preview.srcObject = null; preview.hidden = true;
    const result = await send(payload, false);
    await cleanupLive();
    endingLive = false;
    if (result) notice = '';
    sync();
    if (result) { if (lastReply) { if (!speak(lastReply)) chime(); } else chime(); }
    else if (statusText.textContent) speak(statusText.textContent, false);
    return result;
  }
  async function fallbackLive(reason) {
    if ((!liveRoom && !liveStarting) || fallbackRequested || disposed || endingLive) return;
    const previewLocally = phase === 'roleplay' && (cameraEnabled || liveStarting && !videoUsed);
    fallbackRequested = true; notice = 'Try again'; sync(); announce(reason); await cleanupLive();
    const result = await send({action:'fallback'});
    if (result && previewLocally && !disposed && !localCamera) toggleCamera();
  }
  async function startLive(live) {
    if (disposed || liveRoom || liveStarting || recording || liveDisconnecting) return;
    fallbackRequested = false; liveStarting = true; livePurpose = phase === 'roleplay' ? 'roleplay' : 'setup'; liveAgentState = ''; sync();
    const sdk = window.LivekitClient;
    if (!sdk?.Room || !live?.url || !live?.token) {
      await fallbackLive('Live connection unavailable.'); return;
    }
    const room = new sdk.Room(); liveRoom = room;
    const events = sdk.RoomEvent;
    room.on(events.ParticipantAttributesChanged, (changes, participant) => {
      if (liveRoom !== room || !participant.identity.startsWith('rehearsal-agent-')) return;
      const state = changes['lk.agent.state'];
      if (state) {
        const previous = liveAgentState; liveAgentState = state; sync();
        if (previous === 'speaking' && state === 'listening' && !room.localParticipant.isSpeaking && !endingLive) chime();
      }
    });
    room.on(events.TrackSubscribed, (track, _publication, participant) => { if (liveRoom === room) attachAudio(track, participant); });
    room.on(events.TrackUnsubscribed, track => { if (liveRoom === room) detachAudio(track); });
    room.on(events.ParticipantDisconnected, () => { if (liveRoom === room) fallbackLive('Live roleplay ended.'); });
    room.on(events.Disconnected, () => { if (liveRoom === room) fallbackLive('Live connection lost.'); });
    liveTimer = setTimeout(() => fallbackLive('Live connection timed out.'), 20000);
    try {
      await room.connect(live.url, live.token);
      if (disposed || liveRoom !== room) return;
      attachExistingAudio(room);
      await room.localParticipant.setMicrophoneEnabled(true);
      if (disposed || liveRoom !== room) return;
      liveMuted = false; liveMode = true;
      if (livePurpose === 'setup') {
        await waitForAgentAudio(room);
        if (disposed || liveRoom !== room) return;
        liveAgentState = 'thinking';
        await room.localParticipant.publishData(new TextEncoder().encode('ready'), {reliable:true, topic:'rehearsal.ready'});
      } else {
        await toggleCamera();
        if (disposed || liveRoom !== room) return;
      }
      if (disposed || liveRoom !== room) return;
      liveStarting = false; sync(); announce(livePurpose === 'setup' ? 'Live setup' : 'Live roleplay');
      if (livePurpose === 'roleplay') chime();
    } catch { fallbackLive('Live connection failed.'); }
  }
  function audioType() {
    return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
      .find(type => MediaRecorder.isTypeSupported(type)) || '';
  }
  async function beginRecording() {
    if (busy || recording || liveRoom || liveStarting || liveMode || liveDisconnecting || fallbackRequested) return;
    stopSpeech(); notice = '';
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      notice = 'Mic unavailable'; sync();
      announce('Microphone recording unavailable'); speak('Microphone recording is unavailable in this browser.', false); return;
    }
    busy = true; sync(); announce('Requesting microphone');
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (disposed || !busy) { stream.getTracks().forEach(track => track.stop()); return; }
      const type = audioType();
      recorder = new MediaRecorder(stream, type ? {mimeType:type} : undefined);
      chunks = []; recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunks, {type:recorder.mimeType || type || 'application/octet-stream'});
        stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; recording = false; chunks = []; busy = false; sync();
        if (blob.size) sendRequest('/audio', {method:'POST', headers:{'Content-Type':blob.type, 'Content-Language':'en-US'}, body:blob});
        else { notice = 'Try again'; sync(); announce('No audio captured'); speak('No audio captured. Try again.', false); }
      };
      recorder.onerror = () => failRecording('Recording failed. Try again.');
      recorder.start(); recording = true; busy = false; sync(); announce('Recording');
    } catch (error) {
      notice = error.name === 'NotAllowedError' ? 'Allow microphone' : 'Try again';
      stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; recording = false; busy = false; sync();
      const message = error.name === 'NotAllowedError' ? 'Microphone permission denied.' : 'Microphone could not start.';
      announce(message); speak(message, false);
    }
  }
  function failRecording(message) {
    notice = 'Try again';
    if (recorder) {
      recorder.onstop = null; recorder.onerror = null;
      if (recorder.state === 'recording') recorder.stop();
    }
    stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; chunks = []; recording = false; busy = false; sync(); announce(message); speak(message, false);
  }
  buttons.mic.addEventListener('click', async () => {
    closeTextEntry();
    notice = '';
    if (liveMode) {
      liveMuted = !liveMuted;
      try { await liveRoom.localParticipant.setMicrophoneEnabled(!liveMuted); sync(); announce(liveMuted ? 'Microphone muted' : 'Microphone on'); }
      catch { fallbackLive('Live microphone failed.'); }
      return;
    }
    if (recording && recorder) {
      recording = false; busy = true; sync(); announce('Sending recording');
      try { recorder.stop(); } catch { failRecording('Recording failed. Try again.'); }
    }
    else if (!busy && liveAvailable && !localMicFallback && ['prepare', 'ready'].includes(phase)) {
      notice = 'Connecting'; sync(); send({action:'voice'});
    }
    else beginRecording();
  });
  buttons.preview.addEventListener('click', () => { closeTextEntry(); stopSpeech(); sync(); previewDialog.showModal(); });
  previewDialog.addEventListener('close', () => {
    delete previewDialog.dataset.playing;
    if (previewSpeechFrame) cancelAnimationFrame(previewSpeechFrame);
    previewSpeechFrame = 0; setPortraitLevel(0); setScene(sceneName); stopTimer();
    window.practice?.stop(); previewChoices.hidden = false; previewLine.textContent = '';
    previewStart.hidden = false; previewNext.hidden = true; previewNext.textContent = 'Next question';
  });
  previewChoices.addEventListener('change', () => window.portrait?.scene?.(previewDialog.querySelector('[name="preview-scene"]:checked').value));
  previewStart.addEventListener('click', () => {
    previewChoices.hidden = true; previewStart.hidden = true; previewNext.hidden = false;
    const mode = previewDialog.querySelector('[name="preview-scene"]:checked').value;
    window.portrait?.scene?.(mode);
    previewDialog.dataset.playing = 'true'; startTimer();
    if (!reduced && !previewSpeechFrame) previewSpeechFrame = requestAnimationFrame(animatePreviewSpeech);
    window.practice.start({mode, source:null, stream:null,
      onStatus: state => { if (state === 'last') previewNext.textContent = 'Finish preview'; },
      onLine: (_speaker, text) => { previewLine.textContent = text; }
    });
  });
  previewNext.addEventListener('click', () => {
    if (previewNext.textContent === 'Close preview') { previewDialog.close(); return; }
    if (previewNext.textContent === 'Finish preview') {
      stopTimer();
      const feedback = window.practice.feedback(); previewLine.textContent = feedback.tip;
      previewNext.textContent = 'Close preview'; return;
    }
    window.practice.next();
  });
  buttons.research.addEventListener('click', () => { closeTextEntry(); researchDialog.showModal(); });
  async function searchSources(query, remove = false) {
    if (researchPending || (!query && !remove)) return;
    const id = ++researchGeneration;
    notice = ''; researchPending = true; sync();
    const searchButton = researchDialog.querySelector('[data-research-search]');
    searchButton.textContent = 'Searching'; searchButton.setAttribute('aria-busy','true'); researchDialog.querySelector('.research-status').textContent = 'Searching';
    try {
      const response = await fetch('/api', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:'research', query:remove ? '' : query})});
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Search failed.');
      if (id !== researchGeneration) return;
      setSources(Array.isArray(data.sources) ? data.sources : []);
      researchDialog.querySelector('.research-status').textContent = sources.length ? 'Sources linked to this scene.' : 'No sources linked.';
      if (!remove) chime();
    } catch (error) {
      if (id === researchGeneration) {
        const message = error.message || 'Search failed.';
        researchDialog.querySelector('.research-status').textContent = message;
        speak(message, false);
      }
    } finally {
      if (id === researchGeneration) { researchPending = false; searchButton.textContent = 'Search'; searchButton.removeAttribute('aria-busy'); sync(); }
    }
  }
  researchDialog.querySelector('[data-research-search]').addEventListener('click', () => searchSources(researchQuery.value.trim()));
  researchDialog.querySelector('[data-research-remove]').addEventListener('click', () => { researchQuery.value = ''; searchSources('', true); });
  researchQuery.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); searchSources(researchQuery.value.trim()); } });
  function stopLocalCamera() {
    localCamera?.getTracks().forEach(track => track.stop());
    localCamera = null;
    cameraEnabled = false;
    cameraPreview.srcObject = null;
    cameraPreview.hidden = true;
  }
  async function toggleCamera() {
    if (phase !== 'roleplay' || cameraPending || endingLive || liveDisconnecting) return;
    notice = ''; cameraPending = true; sync();
    try {
      if (!liveMode) {
        if (localCamera) return stopLocalCamera();
        localCamera = await navigator.mediaDevices.getUserMedia({video:{height:{ideal:360}}, audio:false});
        if (disposed || phase !== 'roleplay' || liveMode) return stopLocalCamera();
        cameraPreview.srcObject = localCamera;
        cameraPreview.hidden = false;
        cameraEnabled = true;
        return;
      }
      if (!liveRoom) return;
      const options = window.LivekitClient?.VideoPresets?.h360 ? {resolution:window.LivekitClient.VideoPresets.h360.resolution} : undefined;
      await liveRoom.localParticipant.setCameraEnabled(!cameraEnabled, options);
      cameraEnabled = !cameraEnabled;
      if (cameraEnabled) {
        const track = liveRoom.localParticipant.getTrackPublication(window.LivekitClient.Track.Source.Camera)?.track;
        if (track) { track.attach(document.querySelector('.camera-preview')); document.querySelector('.camera-preview').hidden = false; videoUsed = true; }
        else { await liveRoom.localParticipant.setCameraEnabled(false); cameraEnabled = false; }
      } else {
        const video = document.querySelector('.camera-preview'); video.srcObject = null; video.hidden = true;
      }
    } catch {
      cameraEnabled = false; notice = 'Camera unavailable'; sync(); announce('Camera unavailable.');
      setTimeout(() => { if (notice === 'Camera unavailable') { notice = ''; sync(); } }, 2500);
      try { await liveRoom?.localParticipant.setCameraEnabled(false); } catch {}
    } finally { cameraPending = false; sync(); }
  }
  buttons.camera.addEventListener('click', toggleCamera);
  buttons.phase.addEventListener('click', async () => {
    closeTextEntry();
    if (liveMode && livePurpose === 'setup') return finishLiveSession({action:'finishVoice'}, 'Preparing scene');
    if (phase === 'roleplay') {
      if (liveMode && liveRoom) return finishLiveSession({action:'turn', text:'End rehearsal', ...(videoUsed ? {video:true} : {})}, 'Preparing feedback');
      else { stopTimer(); send({action:'turn', text:'End rehearsal'}); }
    }
    else send({action:'turn', text:'Start'});
  });
  buttons.replay.addEventListener('click', () => { closeTextEntry(); speak(lastReply, false); });
  buttons.new.addEventListener('click', () => { closeTextEntry(); fallbackRequested = false; setSources([]); videoUsed = false; send({action:'new'}); });
  buttons.retry.addEventListener('click', () => { closeTextEntry(); send({action:'retry'}); });
  addEventListener('pagehide', () => {
    stopTimer();
    if (previewDialog.open) window.practice?.stop();
    if (localCamera) stopLocalCamera();
    disposed = true; stopSpeech(); cleanupLive();
    if (recorder) { recorder.onstop = null; recorder.onerror = null; if (recorder.state === 'recording') recorder.stop(); }
    stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; recording = false; chunks = [];
  });

  send({action:'status'}, false);
})();
