(() => {
  const $ = id => document.getElementById(id);
  const panel = $('research'), topic = $('query'), key = $('olostepKey');
  const note = $('researchNote'), sources = $('sources'), search = $('search');
  const fileOnly = location.protocol === 'file:';
  let mode, generation = 0, contextText = '', hasKey;

  function clearResults() {
    generation++;
    contextText = '';
    sources.replaceChildren();
    $('removeResearch').hidden = true;
    search.disabled = false;
    note.textContent = fileOnly ? 'Open tmp/Start.command to use research. No LiveKit account is needed to search.' : '';
  }
  function update(nextMode, configured) {
    if (mode !== nextMode) {
      mode = nextMode;
      topic.value = '';
      key.value = '';
      panel.open = false;
      panel.hidden = mode === 'car';
      $('researchBody').hidden = fileOnly;
      topic.placeholder = mode === 'pitch' ? 'Seed funding trends in Europe' : 'Public company or industry topic';
      clearResults();
    }
    if (hasKey === undefined && typeof configured === 'boolean') hasKey = configured;
    $('olostepField').hidden = !!hasKey;
  }
  function render(items) {
    const snippets = [];
    for (const item of items) {
      let url;
      try { url = new URL(item.url); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
      const li = document.createElement('li'), a = document.createElement('a'), desc = document.createElement('p');
      a.href = url.href;
      a.textContent = item.title || url.hostname;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      desc.textContent = item.description;
      li.append(a, desc);
      sources.append(li);
      snippets.push(`[${url.hostname}] ${a.textContent} — ${desc.textContent}`);
    }
    contextText = snippets.join('\n').slice(0, 1200);
    $('removeResearch').hidden = !contextText;
  }

  search.addEventListener('click', async () => {
    if (fileOnly || mode === 'car' || search.disabled) return;
    if (!topic.value.trim()) { note.textContent = 'Enter a public topic to search.'; topic.focus(); return; }
    if (!hasKey && !key.value.trim()) { note.textContent = 'Enter your Olostep API key first.'; key.focus(); return; }
    clearResults();
    const id = generation;
    search.disabled = true;
    note.textContent = 'Finding sources…';
    try {
      const response = await fetch('/research', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({mode, query: topic.value.trim(), apiKey: key.value.trim()})
      });
      const result = await response.json();
      if (id !== generation) return;
      if (!response.ok) {
        if (/api key/i.test(result.error)) { hasKey = false; $('olostepField').hidden = false; }
        note.textContent = result.error || 'Search failed. You can continue without research.';
        return;
      }
      hasKey = true;
      $('olostepField').hidden = true;
      key.value = '';
      render(result.sources);
      const cost = Number.isFinite(result.credits) ? ` · ${result.credits} credits used` : '';
      note.textContent = (contextText ? 'Sources added to this scene' : 'No useful sources found') + cost;
    } catch {
      if (id === generation) {
        clearResults();
        note.textContent = 'Search unavailable. Try again or continue without research.';
      }
    } finally { if (id === generation) search.disabled = false; }
  });
  topic.addEventListener('input', clearResults);
  topic.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) search.click(); });
  $('role').addEventListener('input', clearResults);
  $('removeResearch').addEventListener('click', clearResults);
  function context() {
    // Never attach a late search result to a session that already started.
    if (search.disabled) clearResults();
    key.value = '';
    return mode === 'car' ? '' : contextText;
  }
  window.sceneResearch = {update, context};
})();
