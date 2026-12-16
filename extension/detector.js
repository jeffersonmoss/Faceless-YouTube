'use strict';
// Transfer the private port once. The page never receives decoded frames or landmarks.
function connect(event) {
  if (
    event.origin !== 'https://www.youtube.com' || event.source !== parent ||
    event.data !== 'replay-cut-connect' || !event.ports[0]
  ) return;
  removeEventListener('message', connect);
  const port = event.ports[0];
  const worker = new Worker('vision-worker.js', { type: 'module' });
  worker.onerror = (e) =>
    parent.postMessage({ replayCutError: e.message || 'Worker startup failed' }, event.origin);
  worker.postMessage(null, [port]);
  addEventListener('pagehide', () => worker.terminate(), { once: true });
}
addEventListener('message', connect);
