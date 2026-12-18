(() => {
  const $ = id => document.getElementById(id);
  const picker = $('picker'), sessionView = $('session'), alertBox = $('alert');
  const radios = name => [...document.querySelectorAll(`input[name="${name}"]`)];
  const value = name => radios(name).find(input => input.checked)?.value;
  let devices = null, active = false, mode = 'pitch', liveSession = false, timerId, requestId = 0, status = {};
  let speechTimer, previewIndex = 0, previewStarted = 0, previewQuestions = [];
  const questions = {
    pitch: ['What problem are you solving, and who needs it most?', 'What have you learned from customers so far?', 'What are you asking for next?'],
    car: ['Hey, you wanted to talk? Is everything okay?', 'What happened to the car?', 'What should we do about repairs?'],
    custom: ['Thanks for speaking with me. What would you like to discuss?', 'What matters most to you here?', 'What would a good outcome look like?']
  };
  const fileOnly = location.protocol === 'file:';

  function error(message) { alertBox.textContent = message; alertBox.hidden = false; }
  function clearError() { alertBox.textContent = ''; alertBox.hidden = true; }
  function updateMode() {
    $('roleField').hidden = value('mode') !== 'custom';
    window.portrait?.scene(value('mode'));
    updateStart();
  }
  function updateStart() {
    const live = value('engine') === 'live';
    window.sceneResearch?.update(value('mode'), status.olostep);
    if (fileOnly) {
      $('research').hidden = value('mode') === 'car';
      $('researchNote').textContent = 'Open tmp_2/Start.command to search with Olostep.';
      $('researchBody').hidden = true;
      document.body.classList.add('offline');
    }
    $('start').textContent = live ? (status.configured ? 'Start live session' : 'Set up live') : 'Start preview';
    $('hint').textContent = live
      ? 'LiveKit sends your camera and microphone to Mazed. Live calls use credits.'
      : value('mode') === 'custom'
        ? 'The preview uses general questions. Choose Percept-1 live to play your character.'
        : 'Free scripted questions. Camera and microphone stay off.';
    $('mazedField').hidden = !!status.mazed;
    const key = $('settings').elements.namedItem('MAZED_API_KEY');
    if (key) key.disabled = !!status.mazed;
  }
  async function getStatus() {
    if (fileOnly) return;
    try { const response = await fetch('/status'); status = response.ok ? await response.json() : {}; }
    catch { status = {}; }
    $('setupButton').textContent = status.configured ? 'Live settings' : 'Set up live';
    updateStart();
  }
  function showPicker() {
    $('sessionSources').querySelector('ol').replaceChildren();
    picker.hidden = false; sessionView.hidden = true; $('review').hidden = true;
    document.body.removeAttribute('data-state'); $('setupButton').disabled = false;
    $('stageCaption').textContent = 'Ready when you are'; $('timer').textContent = '00:00';
  }
  function startTimer() {
    const started = Date.now(); clearInterval(timerId);
    timerId = setInterval(() => {
      const n = Math.floor((Date.now() - started) / 1000);
      $('timer').textContent = `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
    }, 250);
  }
  async function stopAll() {
    ++requestId; active = false; clearInterval(timerId); timerId = null;
    clearInterval(speechTimer);
    window.portrait?.speak(0);
    window.speechSynthesis?.cancel();
    devices?.getTracks().forEach(track => track.stop()); devices = null;
    $('camera').srcObject = null; $('stage').classList.remove('streaming'); $('cameraLabel').textContent = 'Camera off';
    $('sound').hidden = true;
    await window.liveRehearsal.stop();
  }
  async function end() { await stopAll(); showPicker(); }
  function beginView() {
    clearError(); picker.hidden = true; $('review').hidden = true; sessionView.hidden = false;
    $('setupButton').disabled = true; document.body.dataset.state = 'session';
    $('sessionTag').textContent = liveSession ? 'Percept-1' : 'Scripted preview';
    $('stageCaption').textContent = liveSession ? 'Percept-1 live' : 'Scripted preview';
    $('partner').textContent = mode === 'pitch' ? 'Seed investor' : mode === 'car' ? 'Your friend' : 'Custom scene';
    $('line').textContent = liveSession ? 'Preparing Percept-1… The first launch installs its dependencies and can take a few minutes.' : 'Starting practice…';
    $('next').hidden = true; $('feedback').disabled = true;
    $('feedback').textContent = liveSession ? 'Ask for feedback' : 'Finish practice';
    $('timer').textContent = '00:00'; startTimer();
    window.portrait?.scene(mode);
  }
  async function start(live) {
    if (active) return;
    clearError(); mode = value('mode') || 'pitch'; liveSession = live;
    if (live && !status.configured) return openSetup();
    if (live && mode === 'custom' && !$('role').value.trim()) {
      error('Describe your character and situation before starting.');
      $('role').focus();
      return;
    }
    const research = window.sceneResearch?.context() || '';
    const references = $('sessionSources');
    references.hidden = !research;
    references.open = false;
    if (research) references.querySelector('ol').replaceChildren(...Array.from($('sources').children, li => li.cloneNode(true)));
    active = true; const id = ++requestId; beginView();
    try {
      if (live) {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera and microphone access is unavailable in this browser.');
        const stream = await navigator.mediaDevices.getUserMedia({video:{width:640,height:360}, audio:true});
        if (!active || id !== requestId) { stream.getTracks().forEach(track => track.stop()); return; }
        devices = stream;
        $('camera').srcObject = devices; $('stage').classList.add('streaming'); $('cameraLabel').textContent = 'Camera on';
        await window.liveRehearsal.start({mode, role:$('role').value, research, stream:devices,
          onStatus: state => {
            if (!active || id !== requestId) return;
            if (state === 'ready') { $('line').textContent = 'Your partner is ready. Start speaking.'; $('feedback').disabled = false; }
            if (state === 'feedback') {
              $('partner').textContent = 'Coach';
              $('line').textContent = 'Listen to your feedback. You can ask follow-up questions before you end the session.';
            }
            if (state === 'muted') $('sound').hidden = false;
            if (state === 'audible') $('sound').hidden = true;
          },
          onLine: (speaker, text) => { if (active && id === requestId && speaker === 'partner') $('line').textContent = text; },
          onError: message => { if (active && id === requestId) { error(message); end(); } }
        });
      } else {
        previewQuestions = [...questions[mode]];
        if (research) previewQuestions[1] = `How does the evidence from ${references.querySelector('a')?.hostname || 'your source'} support your point?`;
        previewIndex = 0; previewStarted = Date.now(); $('next').hidden = false;
        showQuestion(id);
      }
    } catch (e) {
      if (id === requestId) {
        error(e.name === 'NotAllowedError' ? 'Allow camera and microphone access to start live voice.' : e.message || 'Could not start rehearsal.');
        await end();
      }
    }
  }
  function animatePrompt(text) {
    clearInterval(speechTimer);
    window.speechSynthesis?.cancel();
    window.portrait.speak(0);
    const voices = window.speechSynthesis?.getVoices() || [];
    const voice = voices.find(item => item.localService && /^en(?:-|$)/i.test(item.lang || '') && /^(Daniel|Alex|Aaron|Fred)$/i.test(item.name))
      || voices.find(item => item.localService && /^en(?:-|$)/i.test(item.lang || ''));
    if (voice) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      window.speechSynthesis.speak(utterance);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // If no local English voice is available, animate the caption for its reading time.
    const started = performance.now(), duration = Math.max(1400, text.length * 52);
    let heard = false;
    speechTimer = setInterval(() => {
      const t = performance.now() - started;
      const synth = window.speechSynthesis;
      if (synth?.speaking) heard = true;
      if ((!synth?.speaking && (heard || t >= duration)) || t > 30000) {
        clearInterval(speechTimer);
        window.portrait.speak(0);
        return;
      }
      const level = Math.abs(Math.sin(t / 77)) * (.67 + .33 * Math.sin(t / 185));
      window.portrait.speak(synth?.paused ? 0 : level);
    }, 70);
  }
  function showQuestion(id = requestId) {
    if (!active || id !== requestId) return;
    const text = previewQuestions[previewIndex++];
    $('line').textContent = text; animatePrompt(text);
    $('next').hidden = previewIndex >= previewQuestions.length; $('feedback').disabled = false;
  }
  async function finish() {
    if (liveSession) {
      try { await window.liveRehearsal.feedback(); $('feedback').disabled = true; }
      catch (e) { error(e.message || 'Could not request feedback.'); }
      return;
    }
    const seconds = Math.max(1, Math.round((Date.now() - previewStarted) / 1000));
    $('reviewTitle').textContent = 'Preview complete'; $('detail').textContent = `You rehearsed for about ${seconds} seconds. This scripted preview does not assess your answers.`;
    $('tip').textContent = mode === 'pitch' ? 'Try opening with one clear problem, then support your point with a specific customer example.' : mode === 'car' ? 'State what happened plainly, acknowledge the impact, and suggest one concrete next step.' : 'Lead with the outcome you want, then give one specific reason it matters.';
    await stopAll(); showPicker(); $('review').hidden = false; picker.hidden = true;
  }

  radios('mode').forEach(input => input.addEventListener('change', updateMode));
  radios('engine').forEach(input => input.addEventListener('change', updateStart));
  function openSetup() {
    if (fileOnly) {
      $('settings').querySelectorAll('label, .primary').forEach(el => el.hidden = true);
      $('settings').querySelector('.muted').textContent = 'Double-click Start.command, then choose Set up live in the window it opens.';
    }
    $('setup').showModal();
  }
  $('setupButton').addEventListener('click', openSetup);
  $('closeSetup').addEventListener('click', () => $('setup').close());
  $('setup').addEventListener('close', () => { $('settings').reset(); $('setupError').textContent = ''; $('setupError').hidden = true; });
  $('settings').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget; const formData = new FormData(form);
    $('setupError').textContent = ''; $('setupError').hidden = true;
    try {
      const response = await fetch('/setup', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(Object.fromEntries(formData))});
      const result = await response.json();
      if (!response.ok || result.error) throw Error(result.error || 'Could not save settings.');
      form.reset(); $('setup').close(); radios('engine').find(input => input.value === 'live').checked = true; await getStatus();
    } catch (e) { $('setupError').textContent = e.message; $('setupError').hidden = false; }
  });
  function chooseScene(live) {
    document.body.classList.remove('portrait-only');
    radios('engine').find(input => input.value === (live ? 'live' : 'practice')).checked = true;
    updateStart();
    radios('mode').find(input => input.checked).focus({preventScroll:true});
  }
  $('choose').addEventListener('click', () => chooseScene(false));
  $('configureLive').addEventListener('click', () => chooseScene(true));
  $('play').addEventListener('click', () => {
    document.body.classList.remove('portrait-only');
    start(false);
    $('next').focus({preventScroll:true});
  });
  $('start').addEventListener('click', () => start(value('engine') === 'live'));
  $('next').addEventListener('click', () => showQuestion());
  $('feedback').addEventListener('click', finish);
  $('sound').addEventListener('click', () => window.liveRehearsal?.enableAudio());
  $('end').addEventListener('click', end);
  $('again').addEventListener('click', showPicker);
  window.addEventListener('pagehide', stopAll);
  updateMode(); showPicker();
  if (!fileOnly) Promise.all([import('../../tmp/web/research.js'), import('../../tmp/web/dictate.js')])
    .then(() => window.sceneResearch?.update(value('mode'), status.olostep)).catch(() => {});
  getStatus();
})();
