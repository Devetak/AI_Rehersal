(() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/livekit-client@2.26.3/dist/livekit-client.umd.min.js';
  let sdk, session;
  const encoder = new TextEncoder();
  function load(url = '/livekit.js') {
    if (sdk) return Promise.resolve(sdk);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.crossOrigin = 'anonymous';
      script.onload = () => window.LivekitClient ? resolve(sdk = window.LivekitClient) : reject(Error('LiveKit client failed to load'));
      script.onerror = () => url === CDN ? reject(Error('Could not load LiveKit client')) : resolve(load(CDN));
      document.head.append(script);
    });
  }
  async function stop() {
    const s = session;
    if (!s) return;
    session = null;
    s.abort.abort();
    clearTimeout(s.timer);
    clearInterval(s.meter); s.meter = null;
    window.portrait?.speak(0);
    s.audio.forEach(el => { el.pause(); el.remove(); });
    try { await s.room?.disconnect(); } catch {}
  }
  async function start({mode, role, research, stream, onStatus = () => {}, onLine = () => {}, onError = () => {}}) {
    await stop();
    const s = {room:null, audio:new Set(), timer:null, onStatus, abort:new AbortController()};
    session = s;
    const fail = e => {
      if (session !== s) return;
      onError(e?.message || 'Rehearsal connection failed');
      stop();
    };
    try {
      if (!stream?.getAudioTracks().length || !stream?.getVideoTracks().length) throw Error('Camera and microphone are required');
      const response = await fetch('/session', {
        method:'POST', signal:s.abort.signal, headers:{'Content-Type':'application/json'},
        body:JSON.stringify({mode, role:mode === 'custom' ? role : '', research})
      });
      const data = await response.json();
      if (!response.ok || data.error || !data.url || !data.token) throw Error(data.error || 'Could not start rehearsal session');
      if (session !== s) return;
      s.timer = setTimeout(() => fail(Error('Percept-1 did not join. Check your keys and retry.')), 45000);
      const lk = await load();
      if (session !== s) return;
      const room = s.room = new lk.Room();
      room.on(lk.RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (session !== s || track.kind !== 'audio') return;
        clearInterval(s.meter);
        const el = track.attach(); el.autoplay = true; document.body.append(el); s.audio.add(el);
        el.play().then(() => onStatus('audible')).catch(() => onStatus('muted'));
        s.meter = setInterval(() => {
          if (session === s) window.portrait?.speak(participant.audioLevel || (participant.isSpeaking ? 0.45 : 0));
        }, 100);
      });
      room.on(lk.RoomEvent.TrackUnsubscribed, track => {
        track.detach().forEach(el => { s.audio.delete(el); el.remove(); });
        clearInterval(s.meter); s.meter = null; window.portrait?.speak(0);
      });
      room.on(lk.RoomEvent.Disconnected, () => { if (session === s) fail(Error('Rehearsal disconnected')); });
      room.on(lk.RoomEvent.DataReceived, (payload, participant, kind, topic) => {
        if (session !== s || topic !== 'rehearsal.status') return;
        const msg = new TextDecoder().decode(payload);
        if (msg === 'ready' || msg === 'feedback') { if (msg === 'ready') clearTimeout(s.timer); onStatus(msg); }
        else if (msg === 'error') fail(Error('Rehearsal session reported an error'));
      });
      room.registerTextStreamHandler('lk.transcription', async (reader, participant) => {
        try {
          let text = ''; for await (const chunk of reader) text += chunk;
          if (session !== s || reader.info?.attributes?.['lk.transcription_final'] !== 'true') return;
          onLine(participant?.identity === 'speaker' ? 'you' : 'partner', text);
        } catch {}
      });
      await room.connect(data.url, data.token);
      if (session !== s) { await room.disconnect(); return; }
      for (const track of [...stream.getAudioTracks(), ...stream.getVideoTracks()]) {
        const options = track.kind === 'audio'
          ? {source:lk.Track.Source.Microphone}
          : {source:lk.Track.Source.Camera, videoEncoding:{maxBitrate:500000,maxFramerate:24}};
        await room.localParticipant.publishTrack(track, options);
        if (session !== s) return;
      }
    } catch (e) { fail(e); }
  }
  async function feedback() {
    if (!session?.room) throw Error('Rehearsal is not connected');
    await session.room.localParticipant.publishData(encoder.encode('feedback'), {reliable:true, topic:'rehearsal.feedback'});
  }
  async function enableAudio() {
    if (!session) return;
    try { await session.room.startAudio(); session.onStatus('audible'); } catch { session.onStatus('muted'); }
  }
  window.liveRehearsal = {start, feedback, stop, enableAudio};
})();
