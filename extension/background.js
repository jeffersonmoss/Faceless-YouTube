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
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  const { blackOnly = false, auto = false } = await chrome.storage.local.get(['blackOnly', 'auto']);
  const mac = (await chrome.runtime.getPlatformInfo()).os === 'mac';
  const toggle = mac ? 'Cmd+Shift+X' : 'Ctrl+Shift+X';
  const scope = mac ? 'Option+Shift+X' : 'Alt+Shift+X';
  chrome.contextMenus.create({ id: 'dim-toggle', title: 'Toggle dimming (' + toggle + ')', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'dim-scope', title: 'Switch player / page (' + scope + ')', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'dim-level', title: 'Dimming level', contexts: ['action'] });
  for (let percent = 10; percent <= 90; percent += 10) {
    chrome.contextMenus.create({
      id: 'dim-' + percent, parentId: 'dim-level', title: percent + '% dimmer', contexts: ['action'],
    });
  }
  for (const [parentId, title, items] of groups) {
    chrome.contextMenus.create({ id: parentId, title, contexts: ['action'] });
    for (const [id, label] of items) {
      const item = { id, parentId, title: label, contexts: ['action'] };
      if (parentId !== 'channel') {
        item.type = 'radio';
        item.checked = parentId === 'picture'
          ? id === (blackOnly ? 'black' : 'replay')
          : id === (auto ? 'on' : 'off');
      }
      chrome.contextMenus.create(item);
    }
  }
});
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
