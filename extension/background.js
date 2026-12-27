if (typeof importScripts === 'function') importScripts('core.js');
const api = globalThis.browser || chrome;
const {
  DEFAULT_SUBFOLDER, safe, title, validRange,
  normalizeDestination, sanitizeFilename, buildBrowserPath, formatDownloadError, displayDestination
} = globalThis.AtlasCore;
const HOST = 'org.atlasrush.bridge';
const nativeJobs = new Map();
const state = api.storage.session;
const guide = () => api.runtime.openOptionsPage();
const DEFAULT_SETTINGS = { destinationMode: 'default', customPath: '', downloadsDir: '' };

function isExtensionPage(sender) {
  const prefix = api.runtime.getURL('');
  return typeof sender.url === 'string' && sender.url.startsWith(prefix);
}

api.runtime.onInstalled.addListener(async () => {
  await api.contextMenus.removeAll();
  api.contextMenus.create({id: 'atlas', title: 'Open in AtlasRush', contexts: ['video', 'audio', 'image', 'link', 'page']});
  ensureFolderIcon();
});

async function open(tab, target = '', hint = {}) {
  if (!tab?.id || !safe(tab.url)) return guide();
  try {
    const destination = {tabId: tab.id};
    const details = {title: title(hint.title || ''), poster: safe(hint.poster || '')};
    await api.scripting.executeScript({target: destination, files: ['core.js','style.js','badge.js','face.js','overlay.js']});
    await api.scripting.executeScript({target: destination, func: (url, info) => globalThis.atlasShow(url, info), args: [safe(target), details]});
  } catch { await guide(); }
}
api.action.onClicked.addListener(tab => open(tab));
api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'atlas') open(tab, info.srcUrl || info.linkUrl);
});

function bridgeRequest(payload, timeoutMs = 6000) {
  return new Promise(resolve => {
    let port, done = false;
    function finish(answer) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { port?.disconnect(); } catch {}
      resolve(answer);
    }
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      port = api.runtime.connectNative(HOST);
      port.onDisconnect.addListener(() => { void api.runtime.lastError; finish(null); });
      port.onMessage.addListener(answer => finish(answer));
      port.postMessage(payload);
    } catch { finish(null); }
  });
}

async function getSettings() {
  const stored = (await api.storage.local.get('settings')).settings || {};
  const mode = ['default', 'custom', 'ask'].includes(stored.destinationMode) ? stored.destinationMode : 'default';
  const customPath = typeof stored.customPath === 'string' ? stored.customPath : '';
  const downloadsDir = typeof stored.downloadsDir === 'string' ? stored.downloadsDir : '';
  const settings = { destinationMode: mode, customPath, downloadsDir };
  return { ...settings, display: displayDestination(settings) };
}

async function setSettings(next) {
  const current = await getSettings();
  const mode = ['default', 'custom', 'ask'].includes(next.destinationMode) ? next.destinationMode : 'default';
  let customPath = typeof next.customPath === 'string' ? next.customPath.trim() : '';
  const downloadsDir = current.downloadsDir || '';
  if (mode === 'custom') {
    if (!customPath) throw Error('Enter a folder name or path, or choose Default.');
    const parsed = normalizeDestination(customPath, downloadsDir);
    if (!parsed.valid) throw Error(parsed.error);
    customPath = parsed.value || DEFAULT_SUBFOLDER;
    const bridgeReply = await bridgeRequest({ action: 'validate_destination', destination: customPath }, 5000);
    if (bridgeReply && bridgeReply.status === 'failed') {
      throw Error(bridgeReply.error || bridgeReply.detail || 'Destination folder is invalid.');
    }
    if (!bridgeReply && parsed.kind === 'absolute' && !parsed.browserSubfolder) {
      // Allow saving, but caller can inform the user that browser downloads will prompt.
    }
  } else {
    customPath = mode === 'default' ? '' : current.customPath;
  }
  const saved = { destinationMode: mode, customPath, downloadsDir };
  await api.storage.local.set({ settings: saved });
  if (mode === 'default') ensureFolderIcon();
  else if (mode === 'custom') ensureFolderIcon(customPath);
  return { ...saved, display: displayDestination(saved) };
}

async function checkBridge() {
  const answer = await bridgeRequest({ action: 'check' }, 6000);
  if (!answer?.ready) return null;
  if (typeof answer.downloadsDir === 'string' && answer.downloadsDir) {
    const current = (await api.storage.local.get('settings')).settings || DEFAULT_SETTINGS;
    if (current.downloadsDir !== answer.downloadsDir) {
      await api.storage.local.set({ settings: { ...DEFAULT_SETTINGS, ...current, downloadsDir: answer.downloadsDir } });
    }
  }
  return answer;
}

function ensureFolderIcon(destination = null) {
  bridgeRequest({ action: 'ensure_folder', destination }, 4000).catch(() => {});
}

function resolveBrowserRouting(settings) {
  if (settings.destinationMode === 'ask') {
    return { subfolder: '', saveAs: true };
  }
  if (settings.destinationMode === 'custom') {
    const parsed = normalizeDestination(settings.customPath, settings.downloadsDir);
    if (!parsed.valid) throw Error(parsed.error || 'Destination folder is invalid. Update it in settings.');
    if (parsed.browserSubfolder) {
      return { subfolder: parsed.browserSubfolder, saveAs: false };
    }
    return { subfolder: '', saveAs: true };
  }
  return { subfolder: DEFAULT_SUBFOLDER, saveAs: false };
}

if (api.downloads.onDeterminingFilename) {
  api.downloads.onDeterminingFilename.addListener((item, suggest) => {
    if (item.byExtensionId !== api.runtime.id) return;
    (async () => {
      try {
        const settings = await getSettings();
        const routing = resolveBrowserRouting(settings);
        if (!routing.subfolder) return suggest();
        const targetName = buildBrowserPath(routing.subfolder, item.filename || DEFAULT_SUBFOLDER);
        suggest({ filename: targetName, conflictAction: 'uniquify' });
      } catch {
        suggest();
      }
    })();
    return true;
  });
}

function fallbackFilename(url, titleText) {
  try {
    const seg = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
    if (seg && seg.includes('.')) return sanitizeFilename(seg);
  } catch {}
  return sanitizeFilename(titleText || DEFAULT_SUBFOLDER);
}

function formatBrowserPath(fullPath, downloadsDir) {
  if (!fullPath) return '';
  const norm = fullPath.replace(/\\/g, '/');
  if (downloadsDir) {
    const base = downloadsDir.replace(/\\/g, '/').replace(/\/+$/, '');
    const win = /^[a-zA-Z]:/.test(base);
    const matches = win ? norm.toLowerCase().startsWith(base.toLowerCase() + '/') : norm.startsWith(base + '/');
    if (matches) return 'Downloads/' + norm.slice(base.length + 1);
  }
  const idx = norm.toLowerCase().lastIndexOf('/downloads/');
  if (idx >= 0) return 'Downloads/' + norm.slice(idx + '/downloads/'.length);
  const parts = norm.split('/').filter(Boolean);
  return parts.length >= 2 ? parts.slice(-2).join('/') : norm;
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
  job.pct = d?.totalBytes > 0 ? Math.floor(100 * d.bytesReceived / d.totalBytes) : (status === 'complete' ? 100 : null);
  job.status = status;
  job.exists = d ? d.exists !== false : false;
  if (status === 'failed') {
    job.detail = formatDownloadError(d?.error);
  } else if (status === 'complete') {
    const settings = await getSettings();
    job.detail = formatBrowserPath(d?.filename, settings.downloadsDir) || 'Saved';
  } else if (status === 'canceled') {
    job.detail = 'Canceled';
  } else if (status === 'paused') {
    job.detail = 'Paused';
  } else {
    job.detail = job.saveAs ? 'Saving…' : 'Downloading…';
  }
  await saveJob(job);
  return job;
}
api.downloads.onChanged.addListener(async delta => {
  if (!delta.state && !delta.paused && !delta.filename && !delta.exists) return;
  const key = 'job-b' + delta.id;
  const job = (await state.get(key))[key];
  if (job) { await updateBrowser(job); await badge(); }
});

async function transfer(m) {
  const url = safe(m.url);
  if (!url) throw Error('Use a valid HTTP or HTTPS link.');
  const settings = await getSettings();
  const cleanTitle = title(m.title);
  const request = {
    url, title: cleanTitle, native: !!m.native, direct: !!m.direct,
    format: m.format || 'best', clip: !!m.clip, start: m.start, end: m.end, duration: m.duration
  };
  const job = {created: Date.now(), status: 'running', title: cleanTitle, pct: null, native: !!m.native, request};

  if (!m.native) {
    const routing = resolveBrowserRouting(settings);
    if (routing.subfolder) ensureFolderIcon(routing.subfolder === DEFAULT_SUBFOLDER ? null : routing.subfolder);
    const options = { url, conflictAction: 'uniquify', saveAs: routing.saveAs };
    if (!api.downloads.onDeterminingFilename && routing.subfolder) {
      options.filename = buildBrowserPath(routing.subfolder, fallbackFilename(url, cleanTitle));
    }
    let id;
    try {
      id = await api.downloads.download(options);
    } catch (err) {
      throw Error(err?.message ? `Could not start download: ${err.message}` : 'Could not start download. Check the link and destination folder.');
    }
    job.id = 'b' + id;
    job.downloadId = id;
    job.saveAs = routing.saveAs;
    await updateBrowser(job);
  } else {
    if (nativeJobs.size >= 3) throw Error('Three media jobs are running. Wait for one to finish.');
    if (m.clip && !validRange(m.start, m.end, m.duration)) throw Error('Invalid clip range.');
    let destination = null;
    if (settings.destinationMode === 'custom') {
      const parsed = normalizeDestination(settings.customPath, settings.downloadsDir);
      if (!parsed.valid) throw Error(parsed.error || 'Destination folder is invalid. Update it in settings.');
      destination = settings.customPath;
    } else if (settings.destinationMode === 'ask') {
      const picked = await bridgeRequest({ action: 'pick_folder', initial: settings.customPath || '' }, 185000);
      if (!picked) throw Error('Bridge unavailable. Check extension options.');
      if (picked.status === 'failed') throw Error(picked.error || picked.detail || 'Could not open folder picker.');
      if (picked.canceled) return { canceled: true };
      destination = picked.path;
    }
    job.id = crypto.randomUUID();
    job.detail = 'Connecting to Bridge…';
    await saveJob(job);
    const port = api.runtime.connectNative(HOST);
    nativeJobs.set(job.id, port);
    function update(status, detail, pct = null, path = null) {
      if (!nativeJobs.has(job.id)) return;
      Object.assign(job, {status, detail, pct});
      if (path) job.path = path;
      const terminal = status !== 'running';
      if (terminal) { nativeJobs.delete(job.id); try { port.disconnect(); } catch {} }
      saveJob(job).then(() => terminal && badge()).catch(() => {});
    }
    port.onMessage.addListener(info => update(info.status, info.detail || info.error || '', info.pct ?? null, info.path || null));
    port.onDisconnect.addListener(() => {
      void api.runtime.lastError;
      update('failed', 'Bridge disconnected. Check extension options.');
    });
    try {
      port.postMessage({
        action: 'save', url, title: job.title, format: m.format, direct: m.direct,
        range: m.clip ? [m.start, m.end] : null, destination
      });
    } catch {
      update('failed', 'Could not send transfer to Bridge.');
      throw Error('Could not send transfer to Bridge.');
    }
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

  const fromPage = Boolean(sender.tab && safe(sender.url) && sender.frameId === 0);
  const fromExt = isExtensionPage(sender);
  if (!fromPage && !fromExt) throw Error('Open AtlasRush on a web page.');

  switch (m.action) {
    case 'getSettings': return getSettings();
    case 'setSettings': return setSettings(m);
    case 'pickFolder': {
      const settings = await getSettings();
      const picked = await bridgeRequest({ action: 'pick_folder', initial: settings.customPath || '' }, 185000);
      if (!picked) throw Error('Install and connect AtlasRush Bridge to browse folders, or type a subfolder name.');
      if (picked.status === 'failed') throw Error(picked.error || picked.detail || 'Could not choose folder.');
      if (picked.canceled) return { canceled: true };
      const updated = await setSettings({ destinationMode: 'custom', customPath: picked.path });
      return { canceled: false, settings: updated };
    }
    case 'openFolder': {
      const settings = await getSettings();
      const dest = settings.destinationMode === 'custom' ? settings.customPath : null;
      const reply = await bridgeRequest({ action: 'open_folder', destination: dest }, 5000);
      if (reply?.ok) return true;
      if (reply?.status === 'failed') throw Error(reply.error || reply.detail || 'Could not open destination folder.');
      if (api.downloads.showDefaultFolder) {
        api.downloads.showDefaultFolder();
        return true;
      }
      throw Error('Install AtlasRush Bridge to open custom folders directly.');
    }
  }

  if (!fromPage) throw Error('Open AtlasRush on a web page.');
  switch (m.action) {
    case 'save': return transfer(m);
    case 'retry': {
      const key = 'job-' + m.id;
      const job = (await state.get(key))[key];
      if (!job?.request) throw Error('Transfer details are no longer available.');
      return transfer(job.request);
    }
    case 'collection': return library();
    // From the clean view's card: open the AtlasRush editor focused on that video.
    case 'openAtlas': {
      const url = safe(m.url);
      if (!url) throw Error('Invalid link.');
      await open(sender.tab, url, {title: m.title, poster: m.poster});
      return true;
    }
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
          job.detail = 'Interrupted when the extension reloaded.';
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
        else if (m.command === 'show' && job.path) {
          const reply = await bridgeRequest({ action: 'reveal', path: job.path }, 5000);
          if (!reply?.ok) throw Error(reply?.error || reply?.detail || 'File is no longer available.');
        }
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
  (async () => {
    try {
      const value = await handle(message, sender);
      respond({ value });
    } catch (error) {
      respond({ error: error?.message || 'Unexpected error.' });
    }
  })();
  return true;
});
