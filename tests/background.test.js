const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness({ bridgeResponse = null, downloadError = null } = {}) {
  const localStore = new Map();
  const sessionStore = new Map();
  const downloads = new Map();
  let nextDownloadId = 1;
  let onMessageListener = null;
  let onDeterminingFilenameListener = null;
  let onChangedListener = null;
  const downloadCalls = [];

  const makeStorage = store => ({
    async get(keys) {
      if (keys == null) return Object.fromEntries(store.entries());
      if (typeof keys === 'string') return { [keys]: store.get(keys) };
      const out = {};
      for (const k of keys) out[k] = store.get(k);
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) store.set(k, v);
    },
    async remove(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    }
  });

  const chrome = {
    runtime: {
      id: 'ext-test-id',
      lastError: null,
      getURL: p => 'chrome-extension://ext-test-id/' + (p || ''),
      openOptionsPage: async () => {},
      onInstalled: { addListener: () => {} },
      onMessage: { addListener: fn => { onMessageListener = fn; } },
      connectNative: () => {
        const msgListeners = [];
        const discListeners = [];
        return {
          onMessage: { addListener: fn => msgListeners.push(fn) },
          onDisconnect: { addListener: fn => discListeners.push(fn) },
          disconnect: () => {},
          postMessage: payload => {
            queueMicrotask(() => {
              if (bridgeResponse) {
                const reply = typeof bridgeResponse === 'function' ? bridgeResponse(payload) : bridgeResponse;
                if (reply) msgListeners.forEach(fn => fn(reply));
                else discListeners.forEach(fn => fn());
              } else {
                discListeners.forEach(fn => fn());
              }
            });
          }
        };
      }
    },
    contextMenus: { removeAll: async () => {}, create: () => {}, onClicked: { addListener: () => {} } },
    action: { onClicked: { addListener: () => {} }, setBadgeBackgroundColor: async () => {}, setBadgeText: async () => {} },
    scripting: { executeScript: async () => {} },
    storage: { local: makeStorage(localStore), session: makeStorage(sessionStore) },
    downloads: {
      onDeterminingFilename: { addListener: fn => { onDeterminingFilenameListener = fn; } },
      onChanged: { addListener: fn => { onChangedListener = fn; } },
      showDefaultFolder: () => {},
      async download(opts) {
        downloadCalls.push(opts);
        if (downloadError) throw new Error(downloadError);
        const id = nextDownloadId++;
        downloads.set(id, {
          id, url: opts.url, state: 'in_progress', paused: false,
          bytesReceived: 0, totalBytes: 100, exists: true, filename: ''
        });
        return id;
      },
      async search({ id }) {
        return downloads.has(id) ? [downloads.get(id)] : [];
      }
    }
  };

  const sandbox = {
    chrome,
    globalThis: null,
    URL,
    crypto: require('node:crypto'),
    setTimeout,
    clearTimeout,
    Promise,
    Map,
    Object,
    Array,
    Error,
    Number,
    String,
    Boolean,
    importScripts: () => {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const extDir = path.resolve(__dirname, '../extension');
  vm.runInContext(fs.readFileSync(path.join(extDir, 'core.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(extDir, 'background.js'), 'utf8'), sandbox);

  const sendMessage = (msg, sender = { id: 'ext-test-id', tab: { id: 1 }, url: 'https://example.org/watch', frameId: 0 }) =>
    new Promise(resolve => {
      onMessageListener(msg, sender, resolve);
    });

  const determineFilename = item =>
    new Promise(resolve => {
      let called = false;
      const asyncFlag = onDeterminingFilenameListener(item, suggestion => {
        called = true;
        resolve(suggestion);
      });
      if (!asyncFlag && !called) resolve(undefined);
    });

  return { sendMessage, determineFilename, downloads, downloadCalls, get onChanged() { return onChangedListener; } };
}

test('routes AtlasRush browser downloads to Downloads/AtlasRush by default and ignores other downloads', async () => {
  const h = createHarness();
  const suggestion = await h.determineFilename({ byExtensionId: 'ext-test-id', filename: 'clip.mp4' });
  assert.deepEqual({ ...suggestion }, { filename: 'AtlasRush/clip.mp4', conflictAction: 'uniquify' });

  const other = await h.determineFilename({ byExtensionId: 'other-ext', filename: 'other.pdf' });
  assert.equal(other, undefined);
});

test('supports custom subfolder and ask-every-time modes and rejects invalid destinations', async () => {
  const h = createHarness();
  const extSender = { id: 'ext-test-id', url: 'chrome-extension://ext-test-id/guide.html' };

  const invalid = await h.sendMessage({ action: 'setSettings', destinationMode: 'custom', customPath: '../System32' }, extSender);
  assert.ok(invalid.error);

  const updated = await h.sendMessage({ action: 'setSettings', destinationMode: 'custom', customPath: 'Videos/MyClips' }, extSender);
  assert.equal(updated.value.display, 'Downloads/Videos/MyClips');

  const suggestion = await h.determineFilename({ byExtensionId: 'ext-test-id', filename: 'movie.mp4' });
  assert.deepEqual({ ...suggestion }, { filename: 'Videos/MyClips/movie.mp4', conflictAction: 'uniquify' });

  const ask = await h.sendMessage({ action: 'setSettings', destinationMode: 'ask' }, extSender);
  assert.equal(ask.value.display, 'Ask every time');
  const askSuggestion = await h.determineFilename({ byExtensionId: 'ext-test-id', filename: 'movie.mp4' });
  assert.equal(askSuggestion, undefined);

  const saveRes = await h.sendMessage({ action: 'save', url: 'https://example.org/movie.mp4', title: 'Movie', native: false });
  assert.equal(saveRes.error, undefined);
  assert.equal(h.downloadCalls[0].saveAs, true);
});

test('handles download errors cleanly and maps Chrome interrupt codes to friendly messages', async () => {
  const failing = createHarness({ downloadError: 'Invalid filename' });
  const errRes = await failing.sendMessage({ action: 'save', url: 'https://example.org/file.mp4', title: 'File', native: false });
  assert.match(errRes.error, /Could not start download/i);

  const h = createHarness();
  const res = await h.sendMessage({ action: 'save', url: 'https://example.org/file.mp4', title: 'File', native: false });
  assert.equal(res.value.status, 'running');

  const item = h.downloads.get(1);
  item.state = 'interrupted';
  item.error = 'FILE_ACCESS_DENIED';
  await h.onChanged({ id: 1, state: { current: 'interrupted' } });

  const jobs = await h.sendMessage({ action: 'jobs' });
  assert.equal(jobs.value[0].status, 'failed');
  assert.match(jobs.value[0].detail, /access denied/i);
});
