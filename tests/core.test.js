const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../extension/core.js');
const {parse, clock, validRange, safe, kind, title} = globalThis.AtlasCore;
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
