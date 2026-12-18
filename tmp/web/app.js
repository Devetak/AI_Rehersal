(() => {
  const $ = id => document.getElementById(id);
  const picker = $('picker'), sessionView = $('session'), alertBox = $('alert');
  const radios = name => [...document.querySelectorAll(`input[name="${name}"]`)];
  const value = name => radios(name).find(input => input.checked)?.value;
  let devices = null, active = false, mode = 'pitch', liveSession = false, timerId, requestId = 0, status = {};
  const fileOnly = location.protocol === 'file:';

  function error(message) { alertBox.textContent = message; alertBox.hidden = false; }
  function clearError() { alertBox.textContent = ''; alertBox.hidden = true; }
  function updateMode() {
    $('roleField').hidden = value('mode') !== 'custom';
    updateStart();
  }
  function updateStart() {
    const live = value('engine') === 'live';
    window.sceneResearch.update(value('mode'), status.olostep);
    $('start').textContent = live ? (status.configured ? 'Start live session' : 'Set up live') : 'Start preview';
    $('hint').textContent = live
      ? 'LiveKit sends your camera and microphone to Mazed. Live calls use credits.'
      : value('mode') === 'custom'
        ? 'The preview uses general questions. Choose Percept-1 live to play your character.'
        : 'Practice with scripted questions and a mic timer. Camera and mic stay on this device.';
    $('read').hidden = live;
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
    window.practice.stop();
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
  }
  async function start(live, useDevices) {
    if (active) return;
    clearError(); mode = value('mode') || 'pitch'; liveSession = live;
    if (live && !status.configured) return openSetup();
    if (live && mode === 'custom' && !$('role').value.trim()) {
      error('Describe your character and situation before starting.');
      $('role').focus();
      return;
    }
    const research = window.sceneResearch.context();
    const references = $('sessionSources');
    references.hidden = !research;
    references.open = false;
    if (research) references.querySelector('ol').replaceChildren(...Array.from($('sources').children, li => li.cloneNode(true)));
    active = true; const id = ++requestId; beginView();
    try {
      if (useDevices) {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera and microphone access is unavailable in this browser.');
        const stream = await navigator.mediaDevices.getUserMedia({video:{width:640,height:360}, audio:true});
        if (!active || id !== requestId) { stream.getTracks().forEach(track => track.stop()); return; }
        devices = stream;
        $('camera').srcObject = devices; $('stage').classList.add('streaming'); $('cameraLabel').textContent = 'Camera on';
      }
      if (live) {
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
        const source = references.querySelector('a')?.hostname;
        window.practice.start({mode, source, stream:devices,
          onStatus: state => {
            if (!active || id !== requestId) return;
            if (state === 'ready') { $('feedback').disabled = false; $('next').hidden = false; }
            if (state === 'last') $('next').hidden = true;
          },
          onLine: (speaker, text) => { if (active && id === requestId) $('line').textContent = text; }
        });
      }
    } catch (e) {
      if (id === requestId) {
        error(e.name === 'NotAllowedError' ? 'Allow camera and microphone access, or choose Local preview and Practice without devices.' : e.message || 'Could not start rehearsal.');
        await end();
      }
    }
  }
  async function finish() {
    if (liveSession) {
      try { await window.liveRehearsal.feedback(); $('feedback').disabled = true; }
      catch (e) { error(e.message || 'Could not request feedback.'); }
      return;
    }
    const result = window.practice.feedback();
    $('reviewTitle').textContent = result.headline; $('detail').textContent = result.detail; $('tip').textContent = result.tip;
    await stopAll(); showPicker(); $('review').hidden = false; picker.hidden = true;
  }

  radios('mode').forEach(input => input.addEventListener('change', updateMode));
  radios('engine').forEach(input => input.addEventListener('change', updateStart));
  function openSetup() {
    if (fileOnly) {
      $('settings').querySelectorAll('label, .primary').forEach(el => el.hidden = true);
      $('settings').querySelector('.muted').textContent = 'This tab is the offline preview. Double-click Start.command in the tmp folder, then choose Set up live in the window it opens.';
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
  $('start').addEventListener('click', () => start(value('engine') === 'live', true));
  $('read').addEventListener('click', () => start(false, false));
  $('next').addEventListener('click', () => window.practice?.next());
  $('feedback').addEventListener('click', finish);
  $('sound').addEventListener('click', () => window.liveRehearsal?.enableAudio());
  $('end').addEventListener('click', end);
  $('again').addEventListener('click', showPicker);
  window.addEventListener('pagehide', () => { clearInterval(timerId); window.practice?.stop(); window.liveRehearsal?.stop(); devices?.getTracks().forEach(track => track.stop()); });
  updateMode(); showPicker(); getStatus();
})();
