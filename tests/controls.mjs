import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = (file) => readFileSync(new URL('../extension/' + file, import.meta.url), 'utf8');
function launch(saved = {}, os = "win") {
  const handlers = {}, menus = [], messages = [];
  const event = (name) => ({ addListener: (fn) => handlers[name] = fn });
  const chrome = {
    action: { onClicked: event('button') },
    runtime: { getPlatformInfo: async () => ({ os }), onInstalled: event('install'), onMessage: event('status') },
    contextMenus: {
      removeAll: async () => {
        menus.length = 0;
      },
      create: (item) => menus.push(item),
      onClicked: event('menu'),
    },
    storage: { local: { get: async () => saved, set: async (update) => Object.assign(saved, update) } },
    tabs: { sendMessage: async (tabId, data) => messages.push([tabId, data.type]) },
  };
  vm.runInNewContext(read('background.js'), { chrome });
  return { handlers, menus, messages };
}
test('native controls fit Chrome action menu limits and restore saved choices', async () => {
  const { handlers, menus } = launch({ auto: true, blackOnly: true });
  await handlers.install();
  const top = menus.filter((item) => !item.parentId);
  assert.ok(top.length > 0 && top.length <= 6);
  for (const menu of menus.filter((m) => m.parentId)) assert.ok(top.some((p) => p.id === menu.parentId));
  assert.equal(new Set(menus.map((m) => m.id)).size, menus.length);
  assert.deepEqual(menus.filter((item) => item.checked).map((item) => item.id), ['on', 'black']);
});
test('default controls, per-video toolbar action, channel choices and black-only mode', async () => {
  const settings = {};
  const { handlers, menus, messages } = launch(settings);
  await handlers.install();
  assert.deepEqual(menus.filter((m) => m.checked).map((m) => m.id), ['off', 'replay']);
  await handlers.button({ id: 123 });
  for (const id of ['allow', 'exclude', 'reset', 'on', 'black']) {
    await handlers.menu({ menuItemId: id }, { id: 123 });
  }
  assert.deepEqual(messages, [[123, 'toggle'], [123, 'allow'], [123, 'exclude'], [123, 'reset']]);
  assert.deepEqual(settings, { auto: true, blackOnly: true });
});
test('dimming actions target only the active tab and leave presenter preferences alone', async () => {
  const saved = { auto: true, 'channel:@example': 'allow' };
  const { handlers, menus, messages } = launch(saved);
  await handlers.install();
  const ids = menus.filter(m => m.parentId === 'dim-level').map(m => m.id);
  assert.deepEqual(ids, Array.from({ length: 9 }, (_, i) => 'dim-' + (i + 1) * 10));
  assert.ok(menus.some(m => m.id === 'dim-toggle' && m.title === 'Toggle dimming (Ctrl+Shift+X)'));
  const mac = launch({}, 'mac');
  await mac.handlers.install();
  assert.ok(mac.menus.some(m => m.title === 'Toggle dimming (Cmd+Shift+X)'));
  assert.ok(menus.some(m => m.id === 'dim-scope' && m.title.includes('Alt+Shift+X')));
  assert.ok(menus.some(m => m.id === 'dim-level' && m.title === 'Dimming level'));
  for (const id of ['dim-toggle', 'dim-scope', ...ids, 'dim-100', 'dim-0']) {
    await handlers.menu({ menuItemId: id }, { id: 42 });
  }
  assert.deepEqual(messages, ['dim-toggle', 'dim-scope', ...ids].map(id => [42, id]));
  assert.deepEqual(saved, { auto: true, 'channel:@example': 'allow' });
});
test('only YouTube watch context is targeted and vision assets stay offline', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.deepEqual(m.permissions, ['storage', 'contextMenus']);
  assert.deepEqual(m.content_scripts[0].matches, ['https://www.youtube.com/*']);
  assert.equal(m.content_security_policy.extension_pages.includes("connect-src 'self';"), true);
  assert.ok(!read('vision/vision_bundle.mjs').includes('odml.pa.googleapis.com'));
  assert.deepEqual(m.web_accessible_resources[0].resources, ['detector.html']);
});
