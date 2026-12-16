import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/policy.js';
import '../extension/replay.js';
const { Gate, channelKey, enabled, assessFace, multiplePeople } = globalThis.ReplayRules;
const face = { direct: true, prominent: true, x: .48, y: .43, size: .36 };
const hit = (g, t, props = {}) => g.update(t, { face, ...props });

test('one glimpse does not start a replay', () => {
  const g = new Gate();
  assert.equal(hit(g, 1), 'maybe');
  assert.equal(g.update(1.2, {}), 'clear');
});
test('two consistent observations start early exclusion, tolerate a blink and pad return', () => {
  const g = new Gate();
  assert.equal(hit(g, 5), 'maybe');
  assert.equal(hit(g, 5.19), 'host');
  assert.ok(g.since < 4.6);
  assert.equal(hit(g, 5.4, { face: { ...face, direct: false } }), 'host');
  assert.equal(g.update(5.6, {}), 'tail');
  assert.equal(g.update(5.8, {}), 'tail');
  assert.equal(g.update(6.1, {}), 'clear');
});
test('a second person vetoes the host immediately', () => {
  const g = new Gate();
  hit(g, 0);
  hit(g, .2);
  assert.equal(hit(g, .3, { group: true }), 'group');
  assert.equal(g.host, false);
  assert.equal(hit(g, .51), 'clear');
});
test('a cut or moving face resets first observation', () => {
  const g = new Gate();
  hit(g, 1);
  assert.equal(hit(g, 1.2, { cut: true }), 'maybe');
  assert.equal(hit(g, 1.4, { face: { ...face, x: .75 } }), 'maybe');
});
test('separate body counts, duplicate boxes do not', () => {
  const b = { originX: 135, originY: 40, width: 130, height: 160 };
  const other = { ...b, originX: 8, width: 110 };
  assert.equal(multiplePeople([b, b], face, 400, 225), false);
  assert.equal(multiplePeople([b, other], face, 400, 225), true);
  assert.equal(multiplePeople([other], face, 400, 225), true);
});
test('iris or head turned aside is insufficient, blink is inconclusive', () => {
  const p = Array.from({ length: 478 }, () => ({ x: .5, y: .5 }));
  const set = (i, x, y) => p[i] = { x, y };
  set(10, .5, .15);
  set(152, .5, .8);
  set(1, .5, .5);
  for (const [a, b, c, d, i, x] of [[33, 133, 159, 145, 468, .405], [362, 263, 386, 374, 473, .595]]) {
    set(a, x - .05, .4);
    set(b, x + .05, .4);
    set(c, x, .38);
    set(d, x, .42);
    set(i, x, .40);
  }
  const direct = () => assessFace(p, 320, 180).direct;
  assert.equal(direct(), true);
  p[468].x += .026;
  p[473].x += .026;
  assert.equal(direct(), false);
  p[468].x -= .026;
  p[473].x -= .026;
  p[1].x = .65;
  assert.equal(direct(), false);
  p[1].x = .5;
  p[145].y = .38;
  assert.equal(direct(), false);
});
test('only current YouTube owner paths are channel keys', () => {
  assert.equal(channelKey('/@HeatCheck/videos'), '@heatcheck');
  assert.equal(channelKey('/channel/UCabc123'), 'channel/UCabc123');
  assert.equal(channelKey('https://example.com/@heatcheck'), '');
  assert.equal(channelKey('/watch?v=x'), '');
});
test('manual activation, Heat Check exception, saved channel and per-video overrides', () => {
  assert.equal(enabled({}, '@a'), false);
  assert.equal(enabled({ auto: true }, '@a'), true);
  assert.equal(enabled({ auto: true }, '@heatcheck'), false);
  assert.equal(enabled({ auto: true }, 'channel/UCmwxBk7Af9OnnloGZzp6JnQ'), false);
  assert.equal(enabled({ 'channel:@a': 'allow' }, '@a'), true);
  assert.equal(enabled({ auto: true, 'channel:@a': 'exclude' }, '@a'), false);
  assert.equal(enabled({ auto: true, 'channel:@a': 'exclude' }, '@a', true), true);
});
function record(history, start, count, size = 1000) {
  const codec = { codec: 'vp8' };
  for (let i = 0; i < count; i++) {
    history.accept({
      t: start + i / 10,
      codec,
      restart: i === 0,
      chunk: { type: i % 10 === 0 ? 'key' : 'delta', byteLength: size },
    });
  }
}
test('play newest interval from its beginning, then go backwards through full intervals', () => {
  const h = new ReplayVideo.History();
  record(h, 0, 21);
  h.seal();
  record(h, 50, 11);
  h.seal();
  record(h, 300, 9);
  h.trim(300.5);
  const order = () => h.playlist().map((c) => [c.start, c.end]);
  const expected = [[300, 300.5], [50, 51], [0, 2]];
  assert.deepEqual(order(), expected);
  h.seal();
  assert.deepEqual(order(), expected);
  assert.equal(h.bytes, 38000);
});
test('a long current interval keeps space for older footage and eviction preserves key frames', () => {
  const h = new ReplayVideo.History();
  record(h, 0, 210, 120000);
  h.seal();
  record(h, 100, 500, 120000);
  assert.ok(h.bytes <= 36 * 1024 * 1024 && h.current.bytes <= 24 * 1024 * 1024);
  assert.equal(h.playlist().length, 2);
  for (const c of h.playlist()) assert.equal(c.frames[0].chunk.type, 'key');
  assert.equal(h.count * 120000, h.bytes);
});
test('a small face needs a sustained, stable look', () => {
  const g = new Gate(), small = { face: { ...face, size: .14 } };
  assert.equal(hit(g, 2, small), 'maybe');
  assert.equal(hit(g, 2.14, small), 'maybe');
  assert.equal(hit(g, 2.28, small), 'host');
});
test('a blink on the first frame of a cut cannot alone start a replay', () => {
  const g = new Gate(), blink = { face: { ...face, direct: false, frontal: true, open: false } };
  assert.equal(hit(g, 2, { cut: true, ...blink }), 'maybe');
  assert.equal(hit(g, 2.12, blink), 'clear');
  assert.equal(g.host, false);
});

test('90% counts as finished for pause and suspension, including end screens', () => {
  const done = ReplayRules.finished;
  assert.equal(done({ currentTime: 89.99, duration: 100 }), false);
  assert.equal(done({ currentTime: 90, duration: 100 }), true);
  assert.equal(done({ currentTime: 99, duration: Infinity }), false);
  assert.equal(done({ currentTime: 0, duration: 0 }), false);
  assert.equal(done({ ended: true }), true);
});
test('the entire memory bank expires after one day including prior intervals', () => {
  const h = new ReplayVideo.History(), start = Date.now();
  record(h, 0, 5);
  h.seal();
  record(h, 5, 10);
  assert.equal(h.expired(start + 23 * 3600000), false);
  assert.equal(h.expired(start + 24 * 3600000), true);
  h.clear();
  assert.deepEqual([h.bytes, h.count, h.playlist().length], [0, 0, 0]);
});
