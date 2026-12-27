if (typeof importScripts === 'function') importScripts('core.js');
const api = globalThis.browser || chrome;
const {safe, title, validRange} = globalThis.AtlasCore;
const HOST = 'org.atlasrush.bridge';
const nativeJobs = new Map();
const state = api.storage.session;
const guide = () => api.runtime.openOptionsPage();

api.runtime.onInstalled.addListener(async () => {
  await api.contextMenus.removeAll();
  api.contextMenus.create({id: 'atlas', title: 'Open in AtlasRush', contexts: ['video', 'audio', 'image', 'link', 'page']});
});
async function open(tab, target = '') {
  if (!tab?.id || !safe(tab.url)) return guide();
  try {
    const destination = {tabId: tab.id};
    await api.scripting.executeScript({target: destination, files: ['core.js','style.js','badge.js','face.js','overlay.js']});
    await api.scripting.executeScript({target: destination, func: url => globalThis.atlasShow(url), args: [safe(target)]});
  } catch { await guide(); }
}
api.action.onClicked.addListener(tab => open(tab));
api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'atlas') open(tab, info.srcUrl || info.linkUrl);
});

function checkBridge() {
  return new Promise(resolve => {
    let port, done = false;
    function finish(status) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      port?.disconnect();
      resolve(status);
    }
    const timer = setTimeout(() => finish(null), 6000);
    try {
      port = api.runtime.connectNative(HOST);
      port.onDisconnect.addListener(() => { void api.runtime.lastError; finish(null); });
      port.onMessage.addListener(answer => finish(answer.ready ? answer : null));
      port.postMessage({action:'check'});
    } catch { finish(null); }
  });
}

// One key per transfer avoids lost updates from concurrent tabs.
const saveJob = job => state.set({['job-' + job.id]: job});
async function allJobs() {
  const data = await state.get(null);
  return Object.entries(data).filter(([key]) => key.startsWith('job-')).map(([, value]) => value)
    .sort((a,b) => b.created - a.created);
}
async function badge() {
  const jobs = await allJobs();
  const n = jobs.filter(job => ['running','paused'].includes(job.status)).length;
  await api.action.setBadgeBackgroundColor({color:'#ff939f'});
  await api.action.setBadgeText({text: n ? String(n) : ''});
  const expired = jobs.filter(job => !['running','paused'].includes(job.status)).slice(40);
  if (expired.length) await state.remove(expired.map(job => 'job-' + job.id));
}
async function updateBrowser(job) {
  const [d] = await api.downloads.search({id: job.downloadId});
  const status = !d ? 'removed' : d.state === 'complete' ? 'complete' :
    d.state === 'interrupted' ? (d.error === 'USER_CANCELED' ? 'canceled' : 'failed') :
    d.paused ? 'paused' : 'running';
  job.pct = d?.totalBytes > 0 ? Math.floor(100 * d.bytesReceived / d.totalBytes) : null;
  job.status = status;
  job.detail = d?.error && status === 'failed' ? d.error : '';
  await saveJob(job);
  return job;
}
api.downloads.onChanged.addListener(async delta => {
  if (!delta.state && !delta.paused) return;
  const key = 'job-b' + delta.id;
  const job = (await state.get(key))[key];
  if (job) { await updateBrowser(job); await badge(); }
});
async function transfer(m) {
  const url = safe(m.url);
  if (!url) throw Error('Use a valid HTTP or HTTPS link.');
  const job = {created:Date.now(), status:'running', title:title(m.title), pct:null, native:!!m.native};
  if (!m.native) {
    const id = await api.downloads.download({url, conflictAction:'uniquify'});
    job.id = 'b' + id;
    job.downloadId = id;
    await updateBrowser(job);
  } else {
    if (nativeJobs.size >= 3) throw Error('Three media jobs are running. Wait for one to finish.');
    if (m.clip && !validRange(m.start, m.end, m.duration)) throw Error('Invalid clip range.');
    job.id = crypto.randomUUID();
    job.detail = 'Connecting to Bridge…';
    await saveJob(job);
    const port = api.runtime.connectNative(HOST);
    nativeJobs.set(job.id, port);
    function update(status, detail, pct = null) {
      if (!nativeJobs.has(job.id)) return;
      Object.assign(job, {status, detail, pct});
      const terminal = status !== 'running';
      if (terminal) { nativeJobs.delete(job.id); port.disconnect(); }
      saveJob(job).then(() => terminal && badge());
    }
    port.onMessage.addListener(info => update(info.status, info.detail, info.pct));
    port.onDisconnect.addListener(() => {
      void api.runtime.lastError;
      update('failed', 'Bridge disconnected. Check extension options.');
    });
    port.postMessage({action:'save', url, title:job.title, format:m.format, direct:m.direct,
      range:m.clip ? [m.start, m.end] : null});
  }
  await badge();
  return job;
}

let libraryWrite = Promise.resolve();
const library = async () => (await api.storage.local.get('collection')).collection || [];
async function handle(m, sender) {
  if (sender.id !== api.runtime.id) throw Error('Invalid sender');
  if (m.action === 'check') return checkBridge();
  if (m.action === 'guide') { await guide(); return true; }
  if (!sender.tab || !safe(sender.url) || sender.frameId !== 0) throw Error('Open AtlasRush on a web page.');
  switch (m.action) {
    case 'save': return transfer(m);
    case 'collection': return library();
    case 'toggle': {
      const url = safe(m.url);
      if (!url) throw Error('Invalid link.');
      libraryWrite = libraryWrite.catch(() => {}).then(async () => {
        const list = await library();
        const next = list.some(x => x.url === url) ? list.filter(x => x.url !== url) :
          [{url, title:title(m.title), kind:m.kind}, ...list];
        if (next.length > 500) throw Error('Remove a saved link before adding another.');
        await api.storage.local.set({collection:next});
        return next;
      });
      return libraryWrite;
    }
    case 'jobs': {
      const jobs = await allJobs();
      for (const job of jobs) {
        if (!['running','paused'].includes(job.status)) continue;
        if (!job.native) await updateBrowser(job);
        else if (!nativeJobs.has(job.id)) {
          job.status = 'interrupted';
          await saveJob(job);
        }
      }
      return jobs;
    }
    case 'control': {
      const key = 'job-' + m.id;
      const job = (await state.get(key))[key];
      if (!job) throw Error('Transfer no longer available.');
      if (job.native) {
        if (m.command === 'cancel') nativeJobs.get(job.id)?.postMessage({action:'cancel'});
      } else if (['pause','resume','cancel','show'].includes(m.command)) {
        await api.downloads[m.command](job.downloadId);
        await updateBrowser(job);
      }
      await badge();
      return true;
    }
    case 'clear': {
      const done = (await allJobs()).filter(j => !['running','paused'].includes(j.status));
      await state.remove(done.map(j => 'job-' + j.id));
      return true;
    }
    default: throw Error('Unknown action.');
  }
}
api.runtime.onMessage.addListener((message, sender, respond) => {
  handle(message, sender).then(value => respond({value}), error => respond({error:error.message}));
  return true;
});
