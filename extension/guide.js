const api = globalThis.browser || chrome;
const check = document.querySelector('#check');
const activeDest = document.querySelector('#active-dest');
const destStatus = document.querySelector('#dest-status');
const destForm = document.querySelector('#dest-form');
const destInput = document.querySelector('#dest-input');
const browseBtn = document.querySelector('#browse-folder');
const modeButtons = {
  default: document.querySelector('#mode-default'),
  custom: document.querySelector('#mode-custom'),
  ask: document.querySelector('#mode-ask')
};

let bridgeReady = false;
let currentSettings = { destinationMode: 'default', customPath: '', display: 'Downloads/AtlasRush' };

async function send(action, fields = {}) {
  const reply = await api.runtime.sendMessage({ ...fields, action });
  if (!reply || reply.error) throw Error(reply?.error || 'Reload the extension and try again.');
  return reply.value;
}

function setDestStatus(message = '', isError = false) {
  destStatus.textContent = message;
  destStatus.className = isError ? 'error' : '';
}

function renderSettings() {
  const mode = currentSettings.destinationMode || 'default';
  activeDest.textContent = currentSettings.display || 'Downloads/AtlasRush';
  for (const [key, btn] of Object.entries(modeButtons)) {
    btn.setAttribute('aria-pressed', String(key === mode));
  }
  destForm.hidden = mode !== 'custom';
  browseBtn.hidden = !bridgeReady;
  if (mode === 'custom' && document.activeElement !== destInput) {
    destInput.value = currentSettings.customPath || '';
  }
}

async function loadSettings() {
  try {
    currentSettings = await send('getSettings');
    renderSettings();
  } catch (err) {
    setDestStatus(err.message, true);
  }
}

async function statusCheck() {
  const status = document.querySelector('#status');
  check.disabled = true;
  status.textContent = 'Checking connection…';
  try {
    const reply = await api.runtime.sendMessage({ action: 'check' });
    bridgeReady = Boolean(reply?.value?.ready);
    status.textContent = bridgeReady
      ? 'Connected on this device.' + (reply.value.node ? '' : ' Some sites also need Node.js.')
      : 'Bridge unavailable. Install the helper or run setup again.';
  } catch {
    bridgeReady = false;
    status.textContent = 'Reload the extension and try again.';
  }
  renderSettings();
  check.disabled = false;
}

modeButtons.default.addEventListener('click', async () => {
  try {
    currentSettings = await send('setSettings', { destinationMode: 'default', customPath: '' });
    renderSettings();
    setDestStatus('Saved. Downloads go automatically to Downloads/AtlasRush.');
  } catch (err) { setDestStatus(err.message, true); }
});

modeButtons.custom.addEventListener('click', () => {
  currentSettings = { ...currentSettings, destinationMode: 'custom' };
  renderSettings();
  setDestStatus('');
  destInput.focus();
});

modeButtons.ask.addEventListener('click', async () => {
  try {
    currentSettings = await send('setSettings', { destinationMode: 'ask' });
    renderSettings();
    setDestStatus('Saved. AtlasRush will ask where to save each download.');
  } catch (err) { setDestStatus(err.message, true); }
});

destForm.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    currentSettings = await send('setSettings', { destinationMode: 'custom', customPath: destInput.value });
    renderSettings();
    setDestStatus('Saved. Active destination: ' + currentSettings.display);
  } catch (err) { setDestStatus(err.message, true); }
});

browseBtn.addEventListener('click', async () => {
  browseBtn.disabled = true;
  try {
    const res = await send('pickFolder');
    if (res?.settings) {
      currentSettings = res.settings;
      renderSettings();
      setDestStatus('Saved. Active destination: ' + currentSettings.display);
    }
  } catch (err) {
    setDestStatus(err.message, true);
  } finally {
    browseBtn.disabled = false;
  }
});

document.querySelector('#open-folder').addEventListener('click', async () => {
  try {
    await send('openFolder');
  } catch (err) {
    setDestStatus(err.message, true);
  }
});

document.querySelector('#reset-dest').addEventListener('click', async () => {
  try {
    currentSettings = await send('setSettings', { destinationMode: 'default', customPath: '' });
    renderSettings();
    setDestStatus('Reset to Downloads/AtlasRush.');
  } catch (err) {
    setDestStatus(err.message, true);
  }
});

check.addEventListener('click', statusCheck);
loadSettings();
statusCheck();
