const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../extension/core.js');
const {
  parse, clock, validRange, safe, kind, title,
  normalizeDestination, sanitizeFilename, buildBrowserPath, formatDownloadError, displayDestination
} = globalThis.AtlasCore;

test('accept seconds, mm:ss and hh:mm:ss, including subsecond cuts', () => {
  for (const t of [0,1,34.6,60,274.07,3600.101,64002]) assert.equal(parse(clock(t,true)),t);
  assert.equal(parse('72:55.9'),4375.9);
  assert.equal(parse('90.5'),90.5);
  for (const t of ['1:65','1:01:70','-1','Infinity','0.1234','1e6','3:','']) assert.ok(Number.isNaN(parse(t)));
});

test('cannot request an inverted, overflowing or empty range', () => {
  assert.ok(validRange(1,1.5,2));
  for (const args of [[1,1],[0,0.05],[1,3,2],[-1,1],[0,Infinity],[0,86401],[3,2]]) assert.ok(!validRange(...args));
});

test('classify signed media URLs without changing the query', () => {
  const url = 'https://cdn.example.org/motion.MP4?a=b&v=abc%2F%3D';
  assert.equal(safe(url),url);
  assert.equal(kind(url),'video');
  assert.equal(kind('https://cdn.example.org/content/master.m3u8?token=123'),'stream');
  assert.equal(kind('https://example.org/a/file.zip'),'file');
  assert.equal(safe('../file.webm','https://example.org/a/index'),'https://example.org/file.webm');
});

test('refuse local schemes, credentials, executable URLs and control characters in titles', () => {
  for (const s of ['javascript:alert(1)','file:///etc/passwd','chrome://extensions/','https://a:b@example.org','data:,x','blob:https://a/b']) assert.equal(safe(s),'');
  assert.equal(title('title\u202etxt.exe'),'title txt.exe');
});

test('normalize default, relative, and absolute destinations', () => {
  for (const raw of ['', '   ', null, undefined, 'AtlasRush', 'Downloads/AtlasRush', '~/Downloads/AtlasRush']) {
    const res = normalizeDestination(raw);
    assert.equal(res.valid, true);
    assert.equal(res.browserSubfolder, 'AtlasRush');
    assert.equal(res.display, 'Downloads/AtlasRush');
  }

  const sub = normalizeDestination('Videos/Clips');
  assert.equal(sub.valid, true);
  assert.equal(sub.kind, 'relative');
  assert.equal(sub.browserSubfolder, 'Videos/Clips');
  assert.equal(sub.display, 'Downloads/Videos/Clips');

  const dlPrefix = normalizeDestination('Downloads/My Clips');
  assert.equal(dlPrefix.valid, true);
  assert.equal(dlPrefix.browserSubfolder, 'My Clips');
  assert.equal(dlPrefix.display, 'Downloads/My Clips');

  const absInside = normalizeDestination('C:\\Users\\Alice\\Downloads\\Clips\\2026', 'C:\\Users\\Alice\\Downloads');
  assert.equal(absInside.valid, true);
  assert.equal(absInside.kind, 'absolute');
  assert.equal(absInside.browserSubfolder, 'Clips/2026');
  assert.equal(absInside.display, 'Downloads/Clips/2026');

  const absOutside = normalizeDestination('D:\\Media\\AtlasRush', 'C:\\Users\\Alice\\Downloads');
  assert.equal(absOutside.valid, true);
  assert.equal(absOutside.kind, 'absolute');
  assert.equal(absOutside.browserSubfolder, '');
  assert.equal(absOutside.display, 'D:\\Media\\AtlasRush');
});

test('reject invalid, traversal, reserved, and network destinations', () => {
  const bad = [
    '../Outside', 'Clips/../../Windows', './dot', 'CON', 'a/NUL/b', 'COM1', 'LPT9',
    'bad<name>', 'bad|name', 'bad?name', 'bad*name', 'trailing.', 'dir /sub',
    '\\\\server\\share\\clips', '//server/share', 'C:relative', 'a\x00b', 'a\u202eb',
    'a'.repeat(245)
  ];
  for (const input of bad) {
    const res = normalizeDestination(input);
    assert.equal(res.valid, false, `Expected invalid destination for: ${JSON.stringify(input)}`);
    assert.ok(res.error.length > 0);
  }
});

test('build safe browser download paths without altering extensions', () => {
  assert.equal(buildBrowserPath('', 'sample.mp4'), 'AtlasRush/sample.mp4');
  assert.equal(buildBrowserPath('Videos/Clips', 'dir/../movie.mp4'), 'Videos/Clips/movie.mp4');
  assert.equal(buildBrowserPath('../evil', 'video.webm'), 'AtlasRush/video.webm');
  assert.equal(sanitizeFilename('CON'), 'AtlasRush');
  const longName = 'a'.repeat(140) + '.mp4';
  const cleaned = sanitizeFilename(longName);
  assert.ok(cleaned.endsWith('.mp4'));
  assert.ok(cleaned.length <= 120);
});

test('format Chrome download interrupt codes and destination labels cleanly', () => {
  assert.match(formatDownloadError('FILE_ACCESS_DENIED'), /access denied/i);
  assert.match(formatDownloadError('FILE_NO_SPACE'), /disk space/i);
  assert.match(formatDownloadError('NETWORK_FAILED'), /network/i);
  assert.match(formatDownloadError('SERVER_FORBIDDEN'), /403/);
  assert.equal(formatDownloadError('USER_CANCELED'), 'Canceled');
  assert.equal(formatDownloadError('CUSTOM_ERR'), 'Download failed (CUSTOM_ERR).');
  assert.equal(displayDestination({ destinationMode: 'default' }), 'Downloads/AtlasRush');
  assert.equal(displayDestination({ destinationMode: 'ask' }), 'Ask every time');
  assert.equal(displayDestination({ destinationMode: 'custom', customPath: 'Clips' }), 'Downloads/Clips');
});
