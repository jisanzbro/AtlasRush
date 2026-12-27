const api = globalThis.browser || chrome;
const check = document.querySelector('#check');
async function statusCheck() {
  const status = document.querySelector('#status');
  check.disabled = true;
  status.textContent = 'Checking connection…';
  try {
    const reply = await api.runtime.sendMessage({action:'check'});
    status.textContent = reply?.value?.ready ?
      'Connected on this device.' + (reply.value.node ? '' : ' Some sites also need Node.js.') :
      'Bridge unavailable. Install the helper or run setup again.';
  } catch { status.textContent = 'Reload the extension and try again.'; }
  check.disabled = false;
}
check.addEventListener('click',statusCheck);
statusCheck();
