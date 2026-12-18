(() => {
  const root = document.querySelector('.studio');
  const statusText = document.querySelector('[role="status"]');
  const textEntry = document.querySelector('.text-entry');
  const stateLabel = document.querySelector('.state-label');
  const cameraPreview = document.querySelector('.camera-preview');
  const previewDialog = document.querySelector('[data-dialog="preview"]');
  const scenarioDialog = document.querySelector('[data-dialog="scenarios"]');
  const scenarioList = scenarioDialog.querySelector('.scenario-list');
  const scenarioStatus = scenarioDialog.querySelector('.scenario-status');
  const researchDialog = document.querySelector('[data-dialog="research"]');
  const feedbackDialog = document.querySelector('[data-dialog="feedback"]');
  const feedbackText = feedbackDialog.querySelector('.feedback-text');
  const feedbackStatus = feedbackDialog.querySelector('.feedback-status');
  const listen = feedbackDialog.querySelector('[data-listen]');
  const switchFeedback = feedbackDialog.querySelector('[data-original]');
  const previewLine = previewDialog.querySelector('.preview-line');
  const previewChoices = previewDialog.querySelector('.choice-list');
  const previewStart = previewDialog.querySelector('[data-preview-start]');
  const previewNext = previewDialog.querySelector('[data-preview-next]');
  const researchQuery = researchDialog.querySelector('#research-query');
  const sourceResults = researchDialog.querySelector('.source-results');
  const buttons = Object.fromEntries([...document.querySelectorAll('[data-action]')].map(b => [b.dataset.action, b]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let choosing = true, loaded = false, questions = false;
  let feedback = '';
  let phase = 'prepare', busy = false, recording = false, liveStarting = false, liveMode = false, liveMuted = false;
  let liveAvailable = false, livePurpose = '';
  let liveAgentState = '', liveDisconnecting = false, endingLive = false, cameraPending = false, videoUsed = false;
  let disconnectPending = false, researchPending = false, disposed = false, recorder, stream, chunks = [], liveRoom, liveTimer, liveCleanup;
  let researchGeneration = 0, speechGeneration = 0, audioContext, chimeUntil = 0, sources = [], speaking = false, lastReply = '';
  let notice = '', sceneName = 'custom', speechFrame = 0, previewSpeechFrame = 0, timerFrame = 0, timerStarted = 0, portraitMeter = 0;
  let feedbackWait;
  const liveTracks = new Map();
  let agentAudioWaiter, liveMicrophone, cameraTrack;

  function announce(text) { statusText.textContent = text; }
  function setScene(scene) {
    if (!['pitch', 'car', 'custom', 'vienna'].includes(scene)) return;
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
  const timerElement = document.querySelector('#timer');
  const stageText = document.querySelector('#stage-text');
  let elapsed = 0;
  function startTimer() {
    timerStarted = performance.now();
    timerElement.hidden = false;
    const update = () => {
      const total = Math.floor((elapsed + performance.now() - timerStarted) / 1000);
      const seconds = sceneName === 'vienna' ? Math.max(0, 120 - total) : total;
      timerElement.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    };
    update(); timerFrame = setInterval(update, 1000);
  }
  function stopTimer() {
    if (timerFrame) elapsed += performance.now() - timerStarted;
    clearInterval(timerFrame); timerFrame = 0;
    timerElement.hidden = true;
  }
  setScene('custom');
  function sync() {
    root.dataset.phase = phase;
    const rehearsing = phase === 'roleplay' && liveMode && !liveStarting && !endingLive && !disconnectPending;
    const timing = rehearsing && !questions;
    if (timing && !timerFrame) startTimer();
    if (!timing && timerFrame) stopTimer();
    if (phase !== 'roleplay') elapsed = 0;
    root.dataset.rehearsing = String(rehearsing);
    const stage = stageLabel(rehearsing);
    if (stageText.textContent !== stage) stageText.textContent = stage;
    const pending = busy || liveStarting || liveDisconnecting || endingLive || disconnectPending || researchPending;
    const locked = pending || recording || liveMode;
    const practice = loaded && phase === 'ready';
    const pitching = rehearsing && sceneName === 'vienna' && !questions;
    root.toggleAttribute('data-choosing', choosing);
    root.toggleAttribute('data-practice', practice);
    buttons.create.disabled = buttons.load.disabled = locked;
    buttons.home.hidden = choosing || locked || !['prepare', 'ready'].includes(phase);
    buttons.questions.hidden = !pitching;
    buttons.questions.disabled = pending;
    buttons.settings.disabled = liveMode || recording || disposed;
    const waiting = pending || liveAgentState === 'thinking';
    root.dataset.waiting = String(waiting);
    buttons.mic.dataset.waiting = String(waiting);
    buttons.mic.dataset.agentState = liveAgentState;
    const toolsHidden = liveMode || liveStarting || liveDisconnecting;
    buttons.preview.hidden = phase !== 'prepare' || toolsHidden;
    buttons.research.hidden = phase !== 'ready' || toolsHidden;
    buttons.research.dataset.linked = String(sources.length > 0);
    const cameraEnabled = Boolean(cameraTrack);
    buttons.camera.disabled = pending || cameraPending;
    buttons.camera.hidden = phase !== 'roleplay' || !liveMode;
    buttons.camera.setAttribute('aria-label', `${cameraEnabled ? 'Turn camera off' : 'Turn camera on'}. Video is shared with Percept-1.`);
    buttons.camera.setAttribute('aria-pressed', String(cameraEnabled));
    buttons.camera.dataset.listening = String(cameraEnabled);
    buttons.mic.dataset.listening = String(recording || liveMode && !liveMuted);
    buttons.mic.setAttribute('aria-label', liveMode ? liveMuted ? 'Unmute microphone' : 'Mute microphone'
      : recording ? 'Stop and send recording'
      : phase === 'feedback' ? 'Record a feedback question'
      : liveAvailable ? 'Tap to start or reconnect live voice' : 'Set up live voice in Settings');
    buttons.mic.querySelector('svg').innerHTML = liveMode && liveMuted
      ? '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8M4 4l16 16"/>'
      : recording ? '<rect x="6" y="6" width="12" height="12" rx="2"/>'
      : '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8"/>';
    buttons.mic.hidden = practice || livePurpose === 'feedback';
    buttons.mic.disabled = pending || choosing || buttons.mic.hidden;
    buttons.replay.hidden = pitching || phase === 'feedback';
    buttons.replay.disabled = locked || !lastReply;
    buttons.read.hidden = phase !== 'feedback' || !feedback;
    buttons.read.disabled = locked;
    listen.disabled = pending || !liveAvailable;
    listen.textContent = liveStarting ? 'Connecting…' : liveMode ? 'Stop listening' : 'Listen with Percept-1';
    switchFeedback.disabled = locked;
    buttons.phase.hidden = phase === 'feedback' || phase === 'prepare' && !(liveMode && livePurpose === 'setup');
    buttons.phase.disabled = buttons.phase.hidden || pending || recording || speaking;
    const finishVoice = liveMode && livePurpose === 'setup';
    buttons.phase.setAttribute('aria-label', finishVoice ? 'Finish live voice' : phase === 'roleplay' ? 'End rehearsal' : 'Start rehearsal');
    buttons.phase.title = buttons.phase.getAttribute('aria-label');
    buttons.phase.querySelector('.end-caption').hidden = phase !== 'roleplay';
    buttons.phase.querySelector('svg').innerHTML = phase === 'roleplay' || finishVoice
      ? '<rect x="6" y="6" width="12" height="12" rx="2"/>'
      : '<path d="m9 5 10 7-10 7z"/>';
    buttons.new.hidden = phase !== 'feedback' || toolsHidden;
    buttons.new.disabled = disposed;
    buttons.retry.hidden = phase !== 'feedback' || toolsHidden;
    buttons.retry.disabled = locked;
    buttons.preview.disabled = locked;
    buttons.research.disabled = buttons.preview.disabled;
    researchDialog.querySelector('#research-query').disabled = researchPending;
    researchDialog.querySelector('[data-research-search]').disabled = researchPending;
    researchDialog.querySelector('[data-research-remove]').disabled = researchPending || !sources.length;
    textEntry.disabled = choosing || practice || locked || phase === 'roleplay';
    stateLabel.textContent = textEntry.hidden ? statusLabel(waiting) : '';
  }
  function stageLabel(rehearsing) {
    if (choosing) return 'Choose a scenario';
    if (liveStarting && livePurpose === 'roleplay') return 'Starting rehearsal…';
    if (notice === 'Preparing feedback' || notice === 'Preparing scene') return notice;
    if (rehearsing && sceneName === 'vienna') return questions ? 'Judge Q&A' : 'Pitching';
    if (phase === 'roleplay') return rehearsing ? 'Rehearsing' : 'Rehearsal paused';
    if (phase === 'feedback') return 'Feedback';
    if (phase === 'ready') {
      if (liveMode || liveStarting) return 'Correcting scene';
      if (!loaded) return 'Scenario saved';
      return sceneName === 'vienna' ? 'Vienna · 2 min pitch' : 'Ready to rehearse';
    }
    return 'Setting up';
  }
  root.addEventListener('settingssaved', event => {
    liveAvailable = event.detail.liveAvailable;
    sync();
    buttons.settings.setAttribute('aria-label', liveAvailable ? 'Settings' : 'Set up live voice in Settings');
    buttons.settings.title = liveAvailable ? 'Settings' : 'Set up live voice';
  });
  function statusLabel(waiting) {
    if (feedbackWait?.stage) return `${feedbackWait.stage} · ${Math.floor((performance.now() - feedbackWait.start) / 1000)}s`;
    if (notice && notice === stageText.textContent) return '';
    if (notice) return notice;
    if (choosing) return '';
    if (recording) return 'Recording';
    if (liveStarting) return 'Connecting';
    if (researchPending) return 'Searching';
    if (liveMode && sceneName === 'vienna' && !questions && !busy) return liveMuted ? 'Muted' : 'Listening';
    if (waiting) return 'Thinking';
    if (liveMode) {
      if (speaking || liveAgentState === 'speaking') return 'Speaking';
      if (liveMuted) return 'Muted';
      return 'Listening';
    }
    if (speaking) return 'Speaking';
    if (liveMuted) return 'Muted';
    if (phase === 'ready') {
      if (!liveAvailable) return 'Set up live';
      return sceneName === 'vienna' ? 'Play to pitch AI Rehearsal' : 'Press Play to rehearse';
    }
    if (phase === 'feedback') return 'Ask a question';
    if (phase === 'roleplay') return liveAvailable ? 'Reconnect' : 'Set up live';
    if (phase === 'prepare') return liveAvailable ? 'Speak or type your scene' : 'Type or set up live';
    return 'Speak or type';
  }
  function pollFeedbackProgress(wait) {
    setTimeout(async () => {
      if (wait !== feedbackWait) return;
      try {
        const response = await fetch('/api', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{"action":"status"}'});
        if (!response.ok) throw Error();
        const {feedbackStage} = await response.json();
        if (wait !== feedbackWait) return;
        if (feedbackStage && wait.stage !== feedbackStage) announce(feedbackStage);
        wait.stage = feedbackStage;
        sync();
      } catch {}
      if (wait === feedbackWait) pollFeedbackProgress(wait);
    }, 1000);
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
  window.speechSynthesis?.getVoices();
  function speak(text, cue = true) {
    if (phase === 'feedback') return false;
    if (disposed || !text || !('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return false;
    const id = ++speechGeneration;
    if (speaking) speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices().filter(v => v.localService && /^en/i.test(v.lang));
    const voice = ['Daniel', 'Alex', 'Aaron', 'Tom', 'David', 'James', 'Lee', 'Fred']
      .map(name => voices.find(v => v.name.split(' ')[0] === name)).find(Boolean);
    if (!voice) { notice = 'Enable Daniel'; sync(); return false; }
    utterance.voice = voice;
    utterance.lang = voice.lang;
    speaking = true;
    utterance.onstart = () => { if (id === speechGeneration && !reduced) { if (speechFrame) cancelAnimationFrame(speechFrame); speechFrame = requestAnimationFrame(animateReply); } };
    utterance.onend = () => { if (id === speechGeneration) { speaking = false; if (speechFrame) cancelAnimationFrame(speechFrame); speechFrame = 0; setPortraitLevel(0); sync(); if (cue) chime(); } };
    utterance.onerror = () => { if (id === speechGeneration) { speaking = false; if (speechFrame) cancelAnimationFrame(speechFrame); speechFrame = 0; setPortraitLevel(0); sync(); } };
    speechSynthesis.speak(utterance);
    sync(); return true;
  }
  function showFeedback(text) {
    const original = text === feedback;
    feedbackDialog.querySelector('h2').textContent = original ? 'Your feedback' : 'Your answer';
    feedbackText.textContent = text;
    feedbackText.scrollTop = 0;
    switchFeedback.hidden = lastReply === feedback;
    switchFeedback.textContent = original ? 'Show latest answer' : 'Show original feedback';
    feedbackStatus.textContent = liveAvailable ? '' : 'Set up live voice in Settings to listen.';
    if (!feedbackDialog.open) feedbackDialog.showModal();
  }
  function presentReply() {
    if (phase === 'feedback') showFeedback(lastReply);
    else if (!speak(lastReply)) chime();
  }
  buttons.read.addEventListener('click', () => { closeTextEntry(); showFeedback(feedback); });
  switchFeedback.addEventListener('click', () => showFeedback(feedbackText.textContent === feedback ? lastReply : feedback));
  listen.addEventListener('click', () => {
    if (liveMode) return disconnectLive('');
    feedbackStatus.textContent = '';
    requestLive({action:feedbackText.textContent === feedback ? 'readFeedback' : 'readAnswer'});
  });
  feedbackDialog.addEventListener('close', () => {
    if (livePurpose === 'feedback' && !busy) disconnectLive('');
    feedbackText.textContent = '';
  });
  async function sendRequest(url, options, recover = true, request = {}) {
    if (disposed || busy) return;
    const command = request.text?.trim().toLowerCase();
    const waitsForFeedback = phase === 'roleplay' && command === 'end rehearsal';
    if (!endingLive) {
      notice = request.action === 'voice' ? 'Connecting' : '';
      if (phase === 'ready' && command === 'start') notice = 'Connecting';
      if (waitsForFeedback) notice = 'Preparing feedback';
      if (request.action === 'retry') notice = 'Connecting';
    }
    busy = true;
    if (waitsForFeedback) {
      feedbackWait = {start:performance.now()};
      pollFeedbackProgress(feedbackWait);
    }
    stopSpeech(); sync(); announce(notice || 'Thinking');
    try {
      const response = await fetch(url, options);
      const data = await response.json();
      if (disposed) return;
      feedbackWait = null;
      if (!response.ok) throw Error(data.error || 'The rehearsal could not continue.');
      if (request.action === 'status' && data.busy) {
        notice = 'Working'; sync();
        setTimeout(() => { busy = false; send({action:'status'}, false); }, 1000);
        return;
      }
      if (typeof data.liveAvailable === 'boolean') liveAvailable = data.liveAvailable;
      setScene(data.scene);
      if (request.action === 'status' || request.action === 'new') choosing = data.canLoad;
      if (request.action === 'loadScenario') choosing = false;
      loaded = data.loaded;
      questions = data.questions;
      const previousPhase = phase;
      if (['prepare','ready','roleplay','feedback'].includes(data.phase)) phase = data.phase;
      setSources(data.sources);
      if (request.action === 'new' || previousPhase === 'ready' && data.phase === 'ready' && ['turn','finishVoice'].includes(request.action)) { researchQuery.value = ''; researchDialog.querySelector('.research-status').textContent = ''; }
      lastReply = typeof data.reply === 'string' ? data.reply : '';
      feedback = data.feedback || '';
      busy = false; if (!endingLive) notice = ''; sync();
      announce(phase === 'feedback' ? 'Feedback ready' : lastReply || 'Ready');
      if (data.live && !endingLive) await requestLive(null, data.live);
      else if (!endingLive && recover && lastReply) presentReply();
      if (request.action === 'status' && data.liveActive) return send({action:'disconnect'}, false);
      return data;
    } catch (error) {
      if (disposed) return;
      feedbackWait = null;
      busy = false;
      const message = error.message || 'Connection failed. Try again.';
      notice = message.includes('Percept session limit') ? 'Percept limit (5)'
        : message.includes('Percept could not connect') ? 'Percept unavailable'
        : message.includes('finish this turn') ? 'Busy · Reset' : 'Try again';
      sync(); announce(message);
      return null;
    }
  }
  function send(payload, recover = true) {
    return sendRequest('/api', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }, recover, payload);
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
  buttons.home.addEventListener('click', () => { closeTextEntry(); send({action:'new'}, false); });
  buttons.create.addEventListener('click', () => {
    buttons.create.blur();
    choosing = false; notice = ''; sync(); announce('Describe your situation by voice or text.');
  });
  buttons.load.addEventListener('click', async () => {
    scenarioList.replaceChildren();
    scenarioStatus.textContent = 'Loading…';
    scenarioDialog.showModal();
    const data = await send({action:'scenarios'}, false);
    if (!scenarioDialog.open) return;
    scenarioStatus.textContent = data ? '' : statusText.textContent;
    for (const {id, counterpart, goal} of data?.scenarios || []) {
      const button = document.createElement('button');
      const title = document.createElement('strong'), detail = document.createElement('span');
      button.type = 'button';
      if (id === 'vienna') {
        button.dataset.demo = '';
        title.textContent = 'Grok Build Hackathon Vienna';
        detail.textContent = 'Demo · 2 min pitch · Elon Musk (simulated judge)';
      } else {
        title.textContent = goal;
        detail.textContent = `${counterpart} · ${id.slice(0, 10)} ${id.slice(11, 13)}:${id.slice(13, 15)}`;
      }
      button.append(title, detail);
      button.addEventListener('click', async () => {
        if (busy) return;
        scenarioStatus.textContent = '';
        if (await send({action:'loadScenario', id}, false)) scenarioDialog.close();
        else scenarioStatus.textContent = statusText.textContent;
      });
      scenarioList.append(button);
    }
  });
  addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || textEntry.disabled) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === ' ' || event.key.length !== 1) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (phase !== 'feedback' && event.target.closest?.('button')) return;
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
    const isAgent = !!participant?.identity.startsWith('rehearsal-agent-');
    if (livePurpose === 'feedback' && !isAgent) return;
    const element = track.attach();
    liveTracks.set(track, {element, isAgent});
    element.autoplay = true; element.playsInline = true; document.body.appendChild(element);
    element.play().catch(() => disconnectLive('Live audio could not start. Tap the microphone to reconnect.'));
    if (isAgent) {
      if (agentAudioWaiter?.room === liveRoom) agentAudioWaiter.resolve();
      clearInterval(portraitMeter);
      if (!reduced && !endingLive && livePurpose !== 'feedback') portraitMeter = setInterval(() => {
        setPortraitLevel(participant.audioLevel || (participant.isSpeaking ? .45 : 0));
      }, 80);
    }
  }
  function detachAudio(track) {
    const attached = liveTracks.get(track);
    if (!attached) return;
    track.detach(attached.element); attached.element.remove(); liveTracks.delete(track);
    if (attached.isAgent) { clearInterval(portraitMeter); setPortraitLevel(0); }
  }
  function subscribeToReader(publication, participant) {
    if (publication.kind === 'audio' && participant.identity.startsWith('rehearsal-agent-')) publication.setSubscribed(true);
  }
  function attachExistingAudio(room) {
    for (const participant of room.remoteParticipants.values()) {
      for (const publication of participant.trackPublications.values()) {
        if (publication.track) attachAudio(publication.track, participant);
        else if (livePurpose === 'feedback') subscribeToReader(publication, participant);
      }
    }
  }
  function waitForAgentAudio(room) {
    if ([...liveTracks.values()].some(track => track.isAgent)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { agentAudioWaiter = null; reject(Error('Live audio did not start.')); }, 9000);
      agentAudioWaiter = {room, resolve:() => { clearTimeout(timer); agentAudioWaiter = null; resolve(); }, reject:error => { clearTimeout(timer); agentAudioWaiter = null; reject(error); }};
    });
  }
  function stopCamera() {
    cameraTrack?.stop();
    cameraTrack = null;
    cameraPreview.srcObject = null; cameraPreview.hidden = true;
  }
  function stopLocalTracks() {
    liveMicrophone?.then(track => track?.stop());
    liveMicrophone = null;
    stopCamera();
  }
  function cleanupLive() {
    if (liveCleanup) return liveCleanup;
    clearTimeout(liveTimer); liveTimer = null; clearInterval(portraitMeter); portraitMeter = 0; setPortraitLevel(0);
    const room = liveRoom; liveRoom = null; liveMode = false; liveStarting = false; liveMuted = false; liveDisconnecting = true;
    stopLocalTracks();
    cameraPending = false;
    sync();
    liveCleanup = Promise.resolve().then(async () => {
      try {
        for (const [track, attached] of liveTracks) { try { track.detach(attached.element); } catch {} attached.element.remove(); }
        liveTracks.clear(); liveAgentState = ''; videoUsed = false; livePurpose = '';
        setPortraitLevel(0);
        if (room) {
          if (agentAudioWaiter?.room === room) agentAudioWaiter.reject(Error('Live session closed.'));
          try { await room.disconnect(); } catch {}
        }
      } finally { liveDisconnecting = false; liveCleanup = null; sync(); }
    });
    return liveCleanup;
  }
  async function finishLiveSession(payload, label) {
    if (!liveRoom) return null;
    clearInterval(portraitMeter); portraitMeter = 0;
    endingLive = true; notice = label; sync();
    setPortraitLevel(0);
    for (const attached of liveTracks.values()) { attached.element.muted = true; attached.element.pause(); }
    stopLocalTracks();
    const result = await send(payload, false);
    await cleanupLive();
    const error = statusText.textContent;
    if (!result) await send({action:'disconnect'}, false);
    endingLive = false;
    notice = result ? '' : 'Try again';
    sync();
    if (result) presentReply();
    else announce(error);
    return result;
  }
  async function disconnectLive(reason) {
    if ((!liveRoom && !liveStarting) || disconnectPending || disposed || endingLive || liveDisconnecting) return;
    const reading = livePurpose === 'feedback';
    if (reading && reason) reason = 'Percept-1 could not finish reading. Try again.';
    disconnectPending = true; notice = 'Disconnecting'; sync(); announce(reason);
    await cleanupLive();
    await send({action:'disconnect'}, false);
    disconnectPending = false; notice = reason.startsWith('Allow microphone') ? 'Allow microphone' : '';
    if (reading) feedbackStatus.textContent = reason;
    sync(); announce(reason);
  }
  async function requestLive(payload, live) {
    if (!liveAvailable) return buttons.settings.click();
    if (disposed || busy || liveRoom || liveStarting || recording || liveDisconnecting) return;
    const next = payload?.action === 'turn' ? 'start' : payload?.action;
    const reading = next === 'readFeedback' || next === 'readAnswer';
    const sdk = window.LivekitClient;
    if (!sdk?.Room) {
      notice = 'Live voice unavailable';
      if (reading) feedbackStatus.textContent = notice;
      sync(); return;
    }
    livePurpose = reading ? 'feedback' : next === 'voice' && phase !== 'roleplay' ? 'setup' : 'roleplay';
    liveStarting = true; liveAgentState = ''; notice = 'Connecting'; stopSpeech(); sync();
    const started = performance.now();
    const timing = step => console.info(`[timing] ${step} ${Math.round(performance.now() - started)}ms`);
    const room = new sdk.Room(); liveRoom = room;
    // Capture locally on the click. Only publish once the agent is ready.
    liveMicrophone = reading ? null : sdk.createLocalAudioTrack().then(track => {
      timing('mic ready');
      return track;
    }).catch(() => null);
    try {
      if (!live) {
        const response = await fetch('/api', {method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({action:'prepareLive', next})});
        const prepared = await response.json();
        if (liveRoom !== room) return;
        if (!response.ok) throw Error(prepared.error || 'Live connection unavailable.');
        timing('room reserved');
        live = prepared.live;
        payload = {...payload, ticket:prepared.ticket};
      }
      const joining = room.connect(live.url, live.token, {autoSubscribe:!reading}).then(() => {
        timing('browser joined');
        if (liveRoom !== room) return room.disconnect();
        return true;
      }).catch(() => false);
      if (payload) {
        const result = await send(payload, false);
        if (liveRoom !== room) return;
        if (!result?.liveActive) {
          if (reading) feedbackStatus.textContent = statusText.textContent;
          return cleanupLive();
        }
        if (reading && !feedbackDialog.open) return disconnectLive('');
        timing('agent ready');
      }
      liveTimer = setTimeout(() => {
        if (liveRoom === room) disconnectLive('Live connection timed out. Tap the microphone to reconnect.');
      }, 20000);
      if (!await joining || liveRoom !== room || room.state === 'disconnected') throw Error('Live connection failed.');
      listenToRoom(room);
      attachExistingAudio(room);
      if (!reading) {
        const mic = await liveMicrophone;
        if (liveRoom !== room) return;
        if (!mic) throw Error('Allow microphone access and try again.');
        await room.localParticipant.publishTrack(mic);
        if (liveRoom !== room) return;
        timing('mic published');
      }
      await waitForAgentAudio(room);
      if (liveRoom !== room) return;
      if (livePurpose === 'setup' || reading) {
        liveAgentState = 'thinking';
        await room.localParticipant.publishData(new TextEncoder().encode('ready'), {reliable:true, topic:'rehearsal.ready'});
        if (liveRoom !== room) return;
      }
      clearTimeout(liveTimer); liveTimer = null;
      liveMuted = false; liveMode = true; liveStarting = false; notice = ''; sync();
      timing('audio ready');
      announce(reading ? 'Percept-1 is reading' : livePurpose === 'setup' ? 'Live setup' : 'Live roleplay');
      if (livePurpose === 'roleplay') { chime(); toggleCamera(); }
    } catch (error) {
      if (liveRoom !== room) return;
      if (payload && !payload.ticket) {
        await cleanupLive();
        if (reading) feedbackStatus.textContent = error.message;
        notice = 'Try again'; sync(); announce(error.message);
      } else {
        await disconnectLive(error.message || 'Live connection failed.');
      }
    }
  }
  function listenToRoom(room) {
    const events = window.LivekitClient.RoomEvent;
    if (livePurpose === 'feedback') {
      room.on(events.TrackPublished, subscribeToReader);
      room.on(events.DataReceived, (data, participant, _kind, topic) => {
        if (liveRoom !== room || topic !== 'rehearsal.feedback' || !participant?.identity.startsWith('rehearsal-agent-')) return;
        disconnectLive(new TextDecoder().decode(data) === 'done' ? '' : 'Reading failed.');
      });
    }
    room.on(events.ParticipantAttributesChanged, (changes, participant) => {
      if (liveRoom !== room || !participant.identity.startsWith('rehearsal-agent-')) return;
      if (sceneName === 'vienna' && livePurpose === 'roleplay' && changes['rehearsal.pitch'] === 'questions') {
        questions = true; sync();
      }
      const state = changes['lk.agent.state'];
      if (state) {
        const previous = liveAgentState; liveAgentState = state; sync();
        if (livePurpose !== 'feedback' && previous === 'speaking' && state === 'listening' && !room.localParticipant.isSpeaking && !endingLive
            && (sceneName !== 'vienna' || questions)) chime();
      }
    });
    room.on(events.TrackSubscribed, (track, _publication, participant) => { if (liveRoom === room) attachAudio(track, participant); });
    room.on(events.TrackUnsubscribed, track => { if (liveRoom === room) detachAudio(track); });
    room.on(events.ParticipantDisconnected, () => { if (liveRoom === room) disconnectLive('Live voice disconnected. Tap the microphone to reconnect.'); });
    room.on(events.Disconnected, () => { if (liveRoom === room) disconnectLive('Live connection lost. Tap the microphone to reconnect.'); });
  }
  function audioType() {
    return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
      .find(type => MediaRecorder.isTypeSupported(type)) || '';
  }
  async function beginRecording() {
    if (busy || recording || liveRoom || liveStarting || liveMode || liveDisconnecting || disconnectPending || phase !== 'feedback') return;
    stopSpeech(); notice = '';
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      notice = 'Mic unavailable'; sync();
      announce('Microphone recording unavailable'); return;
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
        else { notice = 'Try again'; sync(); announce('No audio captured'); }
      };
      recorder.onerror = () => failRecording('Recording failed. Try again.');
      recorder.start(); recording = true; busy = false; sync(); announce('Recording');
    } catch (error) {
      notice = error.name === 'NotAllowedError' ? 'Allow microphone' : 'Try again';
      stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; recording = false; busy = false; sync();
      const message = error.name === 'NotAllowedError' ? 'Microphone permission denied.' : 'Microphone could not start.';
      announce(message);
    }
  }
  function failRecording(message) {
    notice = 'Try again';
    if (recorder) {
      recorder.onstop = null; recorder.onerror = null;
      if (recorder.state === 'recording') recorder.stop();
    }
    stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; chunks = []; recording = false; busy = false; sync(); announce(message);
  }
  buttons.mic.addEventListener('click', async () => {
    closeTextEntry();
    notice = '';
    if (liveMode) {
      liveMuted = !liveMuted;
      try { await liveRoom.localParticipant.setMicrophoneEnabled(!liveMuted); sync(); announce(liveMuted ? 'Microphone muted' : 'Microphone on'); }
      catch { disconnectLive('Live microphone failed. Tap the microphone to reconnect.'); }
      return;
    }
    if (phase !== 'feedback') return requestLive({action:'voice'});
    if (recording && recorder) {
      recording = false; busy = true; sync(); announce('Sending recording');
      try { recorder.stop(); } catch { failRecording('Recording failed. Try again.'); }
    }
    else beginRecording();
  });
  buttons.preview.addEventListener('click', () => { closeTextEntry(); stopSpeech(); sync(); previewDialog.showModal(); });
  previewDialog.addEventListener('close', () => {
    delete previewDialog.dataset.playing;
    if (previewSpeechFrame) cancelAnimationFrame(previewSpeechFrame);
    previewSpeechFrame = 0; setPortraitLevel(0); setScene(sceneName); stopTimer(); sync();
    window.practice?.stop(); previewChoices.hidden = false; previewLine.textContent = '';
    previewStart.hidden = false; previewNext.hidden = true; previewNext.textContent = 'Next question';
  });
  previewChoices.addEventListener('change', () => window.portrait?.scene?.(previewDialog.querySelector('[name="preview-scene"]:checked').value));
  previewStart.addEventListener('click', () => {
    previewChoices.hidden = true; previewStart.hidden = true; previewNext.hidden = false;
    const mode = previewDialog.querySelector('[name="preview-scene"]:checked').value;
    window.portrait?.scene?.(mode);
    previewDialog.dataset.playing = 'true'; stageText.textContent = 'Preview'; startTimer();
    if (!reduced && !previewSpeechFrame) previewSpeechFrame = requestAnimationFrame(animatePreviewSpeech);
    window.practice.start({mode,
      onStatus: state => { if (state === 'last') previewNext.textContent = 'Finish preview'; },
      onLine: (_speaker, text) => { previewLine.textContent = text; }
    });
  });
  previewNext.addEventListener('click', () => {
    if (previewNext.textContent === 'Close preview') { previewDialog.close(); return; }
    if (previewNext.textContent === 'Finish preview') {
      stopTimer(); stageText.textContent = 'Preview finished';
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
      }
    } finally {
      if (id === researchGeneration) { researchPending = false; searchButton.textContent = 'Search'; searchButton.removeAttribute('aria-busy'); sync(); }
    }
  }
  researchDialog.querySelector('[data-research-search]').addEventListener('click', () => searchSources(researchQuery.value.trim()));
  researchDialog.querySelector('[data-research-remove]').addEventListener('click', () => { researchQuery.value = ''; searchSources('', true); });
  researchQuery.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); searchSources(researchQuery.value.trim()); } });
  async function toggleCamera() {
    if (phase !== 'roleplay' || !liveRoom || !liveMode || cameraPending || endingLive || liveDisconnecting) return;
    notice = ''; cameraPending = true; sync();
    const room = liveRoom;
    try {
      if (cameraTrack) {
        const previous = cameraTrack;
        stopCamera();
        sync();
        await room.localParticipant.unpublishTrack(previous);
      } else {
        const sdk = window.LivekitClient;
        const track = await sdk.createLocalVideoTrack({resolution:sdk.VideoPresets.h360.resolution});
        // A permission prompt can outlast the call.
        if (liveRoom !== room || endingLive) return track.stop();
        cameraTrack = track;
        await room.localParticipant.publishTrack(track);
        if (liveRoom !== room || endingLive) {
          track.stop();
          await room.localParticipant.unpublishTrack(track);
          return;
        }
        track.attach(cameraPreview); cameraPreview.hidden = false;
        videoUsed = true;
      }
    } catch {
      if (liveRoom !== room || endingLive) return;
      stopCamera(); notice = 'Camera unavailable'; sync(); announce('Camera unavailable.');
      setTimeout(() => { if (notice === 'Camera unavailable') { notice = ''; sync(); } }, 2500);
    } finally {
      if (liveRoom === room) { cameraPending = false; sync(); }
    }
  }
  buttons.camera.addEventListener('click', toggleCamera);
  buttons.questions.addEventListener('click', () => send({action:'questions'}, false));
  buttons.phase.addEventListener('click', async () => {
    closeTextEntry();
    if (liveMode && livePurpose === 'setup') return finishLiveSession({action:'finishVoice'}, 'Preparing scene');
    if (phase === 'roleplay') {
      if (liveMode && liveRoom) return finishLiveSession({action:'turn', text:'End rehearsal', ...(videoUsed ? {video:true} : {})}, 'Preparing feedback');
      else send({action:'turn', text:'End rehearsal'});
    }
    else requestLive({action:'turn', text:'Start'});
  });
  buttons.replay.addEventListener('click', () => { closeTextEntry(); speak(lastReply, false); });

  buttons.retry.addEventListener('click', () => { closeTextEntry(); requestLive({action:'retry'}); });
  function releaseDevices() {
    disposed = true;
    feedbackWait = null;
    researchGeneration++;
    stopTimer();
    if (previewDialog.open) window.practice?.stop();
    stopSpeech(); cleanupLive();
    if (recorder) { recorder.onstop = null; recorder.onerror = null; if (recorder.state === 'recording') recorder.stop(); }
    stream?.getTracks().forEach(track => track.stop()); stream = null; recorder = null; recording = false; chunks = [];
  }
  addEventListener('pagehide', releaseDevices);

  async function resetRehearsal() {
    if (buttons.reset.disabled) return;
    buttons.reset.disabled = true;
    document.querySelector('dialog[open]')?.close();
    closeTextEntry();
    notice = 'Resetting';
    releaseDevices();
    try {
      // Reset bypasses the busy turn. Reload drops every stale callback from that turn.
      const response = await fetch('/api', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:'new'})
      });
      if (!response.ok) throw Error();
      location.reload();
    } catch {
      buttons.reset.disabled = false;
      disposed = false; notice = 'Reset failed'; sync(); announce(notice);
    }
  }
  buttons.reset.addEventListener('click', resetRehearsal);
  buttons.new.addEventListener('click', resetRehearsal);
  document.querySelector('[data-reset]').addEventListener('click', resetRehearsal);

  send({action:'status'}, false);
})();
