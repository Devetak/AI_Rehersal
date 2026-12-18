(() => {
  const studio = document.querySelector('.studio');
  const dialog = document.querySelector('[data-dialog="settings"]');
  const form = dialog.querySelector('#settings-form');
  const error = dialog.querySelector('.settings-error');
  const save = form.querySelector('[type="submit"]');

  async function request(payload) {
    const response = await fetch('/api', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Settings unavailable.');
    return data;
  }

  document.querySelector('[data-action="settings"]').addEventListener('click', async () => {
    dialog.showModal();
    save.disabled = true;
    try {
      const {configuredKeys, busy, liveActive} = await request({action:'status'});
      for (const field of form.querySelectorAll('input[name]')) {
        field.placeholder = configuredKeys.includes(field.name) ? 'Configured' : 'Not set';
      }
      save.disabled = busy || liveActive;
      if (save.disabled) {
        error.hidden = false;
        error.textContent = 'Busy. Reset to cancel.';
      }
    } catch (e) {
      error.hidden = false;
      error.textContent = e.message;
    }
  });
  dialog.querySelector('[data-close-settings]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    form.reset();
    error.textContent = '';
    error.hidden = true;
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    const values = {};
    for (const [name, value] of new FormData(form)) {
      if (value.trim()) values[name] = value.trim();
    }
    if (!Object.keys(values).length) return dialog.close();
    save.disabled = true;
    try {
      const data = await request({action:'settings', values});
      studio.dispatchEvent(new CustomEvent('settingssaved', {detail:data}));
      dialog.close();
    } catch (e) {
      error.hidden = false;
      error.textContent = e.message;
    } finally { save.disabled = false; }
  });
})();
