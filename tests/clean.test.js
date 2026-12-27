const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('../extension/clean-core.js');
const C = globalThis.AtlasClean;

test('read YouTube watch, Shorts, short and embed links', () => {
  assert.deepEqual(C.youtubeId('/watch?v=dQw4w9WgXcQ&list=RD1'), {id: 'dQw4w9WgXcQ', short: false});
  assert.deepEqual(C.youtubeId('/shorts/abcdefghijk'), {id: 'abcdefghijk', short: true});
  assert.deepEqual(C.youtubeId('https://youtu.be/dQw4w9WgXcQ?t=3'), {id: 'dQw4w9WgXcQ', short: false});
  assert.deepEqual(C.youtubeId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), {id: 'dQw4w9WgXcQ', short: false});
  for (const bad of ['/watch?v=short', '/channel/UC123', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', '', null])
    assert.equal(C.youtubeId(bad), null);
  assert.equal(C.watchUrl({id: 'abcdefghijk', short: true}), 'https://www.youtube.com/shorts/abcdefghijk');
});

test('keep a loaded YouTube thumbnail only for the same video', () => {
  const own = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hq720.jpg?sqp=abc';
  assert.equal(C.bestThumb('dQw4w9WgXcQ', own), own);
  assert.equal(C.bestThumb('dQw4w9WgXcQ', 'https://i.ytimg.com/vi/other000000/hq720.jpg'), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  assert.equal(C.bestThumb('dQw4w9WgXcQ', 'https://tracker.example/vi/dQw4w9WgXcQ/x.jpg'), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  assert.equal(C.bestThumb('dQw4w9WgXcQ', ''), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
});

test('turn embedded players and video links into the page a viewer would open', () => {
  assert.equal(C.embed('https://player.vimeo.com/video/76979871?h=1').url, 'https://vimeo.com/76979871');
  assert.equal(C.embed('https://www.youtube.com/embed/dQw4w9WgXcQ').url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(C.embed('https://player.twitch.tv/?channel=some_one&parent=x').url, 'https://www.twitch.tv/some_one');
  assert.equal(C.embed('https://ads.example/embed/1'), null);
  assert.equal(C.videoLink('https://vimeo.com/76979871').source, 'Vimeo');
  assert.equal(C.videoLink('https://www.tiktok.com/@user/video/7300000000000000000').source, 'TikTok');
  assert.equal(C.videoLink('https://vimeo.com/channels/staffpicks'), null);
  assert.equal(C.videoLink('https://example.com/watch?v=dQw4w9WgXcQ'), null);
});

test('show view counts the way YouTube does', () => {
  assert.equal(C.views('49K views'), '49K Views');
  assert.equal(C.views('Enrico Tartarotti • 1,234,567 views • 2 months ago'), '1.2M Views');
  assert.equal(C.views('2.9M views'), '2.9M Views');
  assert.equal(C.views('1 view'), '1 View');
  assert.equal(C.views('1.2K watching'), '1.2K Watching');
  assert.equal(C.views('No views'), 'No Views');
  assert.equal(C.views('The 10 best'), '');
  assert.equal(C.pickViews(['Channel', '', '457K views', '5 days ago']), '457K Views');
  assert.equal(C.compact(999), '999');
  assert.equal(C.compact(1999), '1.9K');
  assert.equal(C.compact(5_560_000), '5.5M');
  assert.equal(C.compact(1_200_000_000), '1.2B');
  assert.equal(C.count('Saved by 12.4K saves', 'saves?'), '12K');
  assert.equal(C.count('8.3K saves', 'saves?'), '8.3K');
});

test('find durations, clean titles and pick readable card text', () => {
  assert.equal(C.pickDuration(['4K', 'NEW', '11:03']), '11:03');
  assert.equal(C.pickDuration(['1:02:33']), '1:02:33');
  assert.equal(C.pickDuration(['live']), 'LIVE');
  assert.equal(C.clock(663), '11:03');
  assert.equal(C.clock(Infinity), '');
  assert.equal(C.clean('  Why \u202eLuxury\n Apps  '), 'Why Luxury Apps');
  assert.equal(C.first(['', '  ', 'Same', 'Next'], ['Same']), 'Next');
  assert.ok(C.light('#f1f1f1'));
  assert.ok(!C.light('#1f1f1f'));
  assert.equal(C.siteName('www.pinterest.co.uk'), 'Pinterest');
  assert.equal(C.siteName('www.youtube.com'), 'YouTube');
  assert.equal(C.siteName('news.example.org'), 'news.example.org');
});

// A page with no video must get no button and no work beyond a cheap check.
test('stay idle on a page without video', () => {
  const added = [];
  const timers = [];
  const node = () => ({append: x => added.push(x), addEventListener() {}, hasAttribute: () => false});
  const document = {
    documentElement: node(), body: node(), baseURI: 'https://news.example.org/a', title: 'News',
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
    createElement() { throw Error('built UI on a page without video'); }
  };
  const window = {addEventListener() {}};
  window.top = window;
  const context = vm.createContext({
    window, document, location: {hostname: 'news.example.org', href: 'https://news.example.org/a'},
    chrome: {storage: {local: {get: async () => ({})}}, runtime: {}},
    setTimeout: (fn, ms) => { timers.push(ms); return timers.length; }, clearTimeout() {},
    matchMedia: () => ({matches: true}), AtlasClean: C, URL
  });
  context.globalThis = context;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../extension/clean.js'), 'utf8'), context);
  assert.equal(added.length, 0);
  assert.equal(timers.length, 1);
  assert.ok(timers[0] >= 1500);
});
