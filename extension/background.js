'use strict';
// Only Chrome's built-in toolbar action, badge and native context menu are used.
// Chrome ignores action-menu entries after the sixth top-level item.
const groups = [
  ['channel', 'This channel', [
    ['allow', 'Always run'],
    ['exclude', 'Skip this channel'],
    ['reset', 'Use the default'],
  ]],
  ['default', 'Other channels', [
    ['on', 'On by default'],
    ['off', 'Off by default'],
  ]],
  ['picture', 'During presenter shots', [
    ['replay', 'Replay earlier footage'],
    ['black', 'Show black only (less processing)'],
  ]],
];
// Chrome can deliver overlapping installation events while reloading an unpacked extension.
let building;
chrome.runtime.onInstalled.addListener(() => {
  if (!building) building = rebuildMenus().finally(() => { building = null; });
  return building;
});
async function rebuildMenus() {
  const menus = [];
  const { blackOnly = false, auto = false } = await chrome.storage.local.get(['blackOnly', 'auto']);
  const mac = (await chrome.runtime.getPlatformInfo()).os === 'mac';
  const toggle = mac ? 'Cmd+Shift+X' : 'Ctrl+Shift+X';
  const scope = mac ? 'Option+Shift+X' : 'Alt+Shift+X';
  menus.push({ id: 'dim-toggle', title: 'Toggle dimming (' + toggle + ')', contexts: ['action'] });
  menus.push({ id: 'dim-scope', title: 'Switch player / page (' + scope + ')', contexts: ['action'] });
  menus.push({ id: 'dim-level', title: 'Dimming level', contexts: ['action'] });
  for (let percent = 10; percent <= 90; percent += 10) {
    menus.push({
      id: 'dim-' + percent, parentId: 'dim-level', title: percent + '% dimmer', contexts: ['action'],
    });
  }
  for (const [parentId, title, items] of groups) {
    menus.push({ id: parentId, title, contexts: ['action'] });
    for (const [id, label] of items) {
      const item = { id, parentId, title: label, contexts: ['action'] };
      if (parentId !== 'channel') {
        item.type = 'radio';
        item.checked = parentId === 'picture'
          ? id === (blackOnly ? 'black' : 'replay')
          : id === (auto ? 'on' : 'off');
      }
      menus.push(item);
    }
  }
  // Wait for actual completion even on Chrome versions with callback-only menu APIs.
  await menuCall('removeAll');
  for (const { id, ...properties } of menus) {
    try {
      await menuCall('create', { id, ...properties });
    } catch (error) {
      // A restored menu can arrive during startup. Reconcile the existing item.
      if (error.message !== 'Cannot create item with duplicate id ' + id) throw error;
      await menuCall('update', id, properties);
    }
  }
}
function menuCall(method, ...args) {
  return new Promise((resolve, reject) => {
    chrome.contextMenus[method](...args, () => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}
async function send(tab, type) {
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type });
  } catch {
    await chrome.action.setTitle({
      tabId: tab.id,
      title: 'Open a YouTube watch page, or refresh an already open one.',
    }).catch(() => {});
  }
}
chrome.action.onClicked.addListener((tab) => send(tab, 'toggle'));
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const type = info.menuItemId;
  if (/^dim-(toggle|scope|[1-9]0)$/.test(type)) return send(tab, type);
  if (['on', 'off'].includes(type)) await chrome.storage.local.set({ auto: type === 'on' });
  else if (['replay', 'black'].includes(type)) {
    await chrome.storage.local.set({ blackOnly: type === 'black' });
  } else if (['allow', 'exclude', 'reset'].includes(type)) await send(tab, type);
});
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'status' || !sender.tab?.id || sender.frameId !== 0) return;
  const tabId = sender.tab.id;
  chrome.action.setBadgeText({ tabId, text: msg.badge.slice(0, 4) }).catch(() => {});
  chrome.action.setTitle({ tabId, title: 'Faceless • ' + msg.title.slice(0, 180) }).catch(() => {});
});
