(() => {
  'use strict';
  const rules = globalThis.ReplayRules;
  let prefs = {},
    currentId = '',
    channel = '',
    override,
    session = null,
    suspended = null,
    blocked = '',
    lastStatus = '',
    navigating = false;
  const getId = () =>
    location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') || '' : '';
  const readChannel = () =>
    rules.channelKey(
      document.querySelector(
        'ytd-watch-metadata #owner ytd-channel-name a[href],ytd-video-owner-renderer #channel-name a[href],#owner #channel-name a[href],#owner a[href^="/@"],#owner a[href^="/channel/"]',
      )?.getAttribute('href'),
    );
  function status(badge, title) {
    const text = badge + title;
    if (text === lastStatus) return;
    lastStatus = text;
    try {
      chrome.runtime.sendMessage({ type: 'status', badge, title }).catch(() => {});
    } catch {}
  }
  function dropSuspended() {
    suspended?.history.clear();
    suspended = null;
  }
  function close(keepHistory = false) {
    if (!keepHistory) dropSuspended();
    if (!session) return;
    const { video, player, history } = session;
    const done = ad(player) ? session.nearEnd : rules.finished(video);
    if (keepHistory && !session.blackOnly && history.count && !history.expired() && !done) {
      session.bank?.stopAt(session.lastTime - rules.PAD);
      suspended = { id: session.id, history };
    } else {
      history.clear();
    }
    session.dispose();
    session = null;
  }
  function fail(error) {
    console.warn('[Faceless]', String(error));
    blocked = String(error).slice(0, 90);
    close();
    status('!', blocked + ' • Click to retry.');
  }
  const ad = (p) => p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting');
  function sync() {
    if (!chrome.runtime?.id) {
      close();
      return;
    }
    const id = getId();
    if (id !== currentId) {
      close();
      override = undefined;
      currentId = id;
      channel = '';
      blocked = '';
    }
    if (navigating || !id) {
      close();
      status('', 'Open a YouTube watch page.');
      return;
    }
    const next = readChannel();
    if (next) channel = next;
    if (blocked) {
      status('!', blocked + ' • Click to retry.');
      return;
    }
    if (!rules.enabled(prefs, channel, override)) {
      close();
      status('', 'Off • Click for this video. Right-click for channel settings.');
      return;
    }
    const p = document.getElementById('movie_player');
    const v = p?.querySelector('video.html5-main-video') || p?.querySelector('video');
    if (v?.error && p && !ad(p)) {
      close();
      status('…', 'Waiting for YouTube to restore playback.');
      return;
    }
    if (suspended && (suspended.history.expired() ||
        (p && !ad(p) && rules.finished(v) && (v.paused || document.hidden || v.ended)))) {
      dropSuspended();
    }
    if (!p || !v || ad(p) || document.hidden || document.pictureInPictureElement || v.ended) {
      close(!v?.ended || !!p && ad(p));
      status('…', 'Waiting for visible video.');
      return;
    }
    if (
      session?.video !== v || session?.player !== p || !session?.frame?.isConnected ||
      !session?.output?.isConnected || session.blackOnly !== !!prefs.blackOnly
    ) {
      const previous = suspended?.id === id && !prefs.blackOnly ? suspended.history : null;
      if (previous) suspended = null;
      close();
      try {
        session = new Session(v, p, id, previous);
        session.open();
      } catch (e) {
        fail(e);
      }
    } else if (session.history.expired() ||
        (v.paused && rules.finished(v) && session.history.count)) {
      session.purge();
    }
  }
  class Session {
    constructor(video, player, id, previous) {
      this.history = previous || new ReplayVideo.History();
      this.blackOnly = !!prefs.blackOnly;
      this.codecFailed = false;
      this.faceOnly = false;
      this.lastTime = -1;
      this.video = video;
      this.player = player;
      this.id = id;
      this.abort = new AbortController();
      this.series = 0;
      this.serial = 0;
      this.busy = false;
      this.ready = false;
      this.output = document.createElement('canvas');
      this.output.className = 'replay-cut-picture';
      this.output.setAttribute('aria-hidden', 'true');
      this.output.style.cssText =
        'position:absolute;pointer-events:none;display:none;z-index:1;object-fit:contain;background:black;';
      this.nearEnd = rules.finished(video);
      this.renderHandle = null;
      this.sample = new OffscreenCanvas(384, 216);
      this.still = new OffscreenCanvas(384, 216);
      this.pendingStill = new OffscreenCanvas(384, 216);
      this.gate = new rules.Gate();
    }
    open() {
      const v = this.video, signal = this.abort.signal;
      status('…', 'Starting the local detectors.');
      v.insertAdjacentElement('afterend', this.output);
      this.place();
      this.black('starting');
      const frame = document.createElement('iframe');
      this.frame = frame;
      frame.hidden = true;
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('tabindex', '-1');
      frame.style.cssText = 'display:none!important';
      frame.src = chrome.runtime.getURL('detector.html');
      const origin = new URL(frame.src).origin;
      const { port1, port2 } = new MessageChannel();
      this.port = port1;
      const problem = (e) => {
        if (session === this) fail(e);
      };
      port1.onmessage = ({ data }) => {
        if (session !== this) return;
        try {
          if (data.error) return problem(data.error);
          if (data.ready) {
            this.ready = true;
            clearTimeout(this.watch);
            this.reset(true);
            this.checkCurrentPicture();
            this.schedule();
            return;
          }
          if (data.serial !== this.serial) return;
          if (data.candidate) {
            if (!this.replacing && !this.verifying) {
              this.verifying = true;
              this.cover('checking');
            }
            return;
          }
          this.busy = false;
          clearTimeout(this.watch);
          if (!data.probeOnly) this.verdict(data);
        } catch (e) {
          problem(e);
        }
      };
      frame.addEventListener('load', () => {
        if (session === this) frame.contentWindow.postMessage('replay-cut-connect', origin, [port2]);
      }, { once: true, signal });
      window.addEventListener('message', (e) => {
        if (e.origin === origin && e.source === frame.contentWindow && e.data?.replayCutError) {
          problem(e.data.replayCutError);
        }
      }, { signal });
      this.watch = setTimeout(() => problem('Local detector did not initialize'), 18000);
      document.documentElement.appendChild(frame);
      for (const name of ['seeking', 'emptied', 'loadedmetadata']) {
        v.addEventListener(name, () => {
          if (ad(this.player)) {
            sync();
            return;
          }
          if (this.ready) this.reset();
          else this.history = new ReplayVideo.History();
        }, { signal });
      }
      v.addEventListener('ended', () => sync(), { signal });
      v.addEventListener('pause', () => {
        if (!ad(this.player) && rules.finished(v)) this.purge();
      }, { signal });
      for (const name of ['seeked', 'loadeddata', 'pause']) {
        v.addEventListener(name, () => {
          if (this.ready) this.checkCurrentPicture();
        }, { signal });
      }
      this.observer = new MutationObserver(() => {
        if (ad(this.player)) sync();
      });
      this.observer.observe(this.player, { attributes: true, attributeFilter: ['class'] });
      this.sizer = new ResizeObserver(() => this.place());
      this.sizer.observe(v);
      this.sizer.observe(this.player);
      for (const name of ['fullscreenchange', 'resize']) {
        window.addEventListener(name, () => this.place(), { signal });
      }
    }
    place() {
      const c = this.output, v = this.video;
      // Same positioning parent as the native picture. Captions and controls stay above it.
      c.style.width = v.offsetWidth + 'px';
      c.style.height = v.offsetHeight + 'px';
      c.style.left = v.offsetLeft + 'px';
      c.style.top = v.offsetTop + 'px';
    }

    purge() {
      this.stopReplay();
      this.bank?.stopAt(Infinity);
      this.history.clear();
      // Release the two small candidate pictures along with compressed clips.
      for (const c of [this.still, this.pendingStill]) c.width = c.width;
      this.lastStill = -Infinity;
      if (this.replacing || this.verifying) {
        this.black(this.blackOnly ? 'black' : 'waiting');
        status('BLK', 'Covering the presenter. Replay buffer cleared.');
      }
    }
    stopReplay() {
      if (this.renderHandle != null) cancelAnimationFrame(this.renderHandle);
      this.renderHandle = null;
      this.replay?.close();
      this.replay = null;
    }
    reset(keepHistory = false) {
      this.series++;
      this.serial++;
      this.busy = false;
      clearTimeout(this.watch);
      this.bank?.close();
      this.bank = null;
      this.stopReplay();
      if (!keepHistory) this.history.clear();
      this.gate.reset();
      this.replacing = false;
      this.lastTime = -1;
      this.lastSent = -Infinity;
      this.cacheAfter = -Infinity;
      this.lastStill = -Infinity;
      this.verifying = false;
      this.prepared = false;
      this.black('checking');
      status('…', 'Checking the picture.');
    }
    checkCurrentPicture() {
      if (session !== this || this.video.readyState < 2 || this.video.seeking) return;
      try {
        this.tick(this.video.currentTime);
      } catch (e) {
        fail(e);
      }
    }
    schedule() {
      if (session !== this) return;
      this.handle = this.video.requestVideoFrameCallback((_now, meta) => {
        if (session !== this) return;
        try {
          this.tick(meta.mediaTime);
          this.schedule();
        } catch (e) {
          fail(e);
        }
      });
    }
    reportLive() {
      const message = this.blackOnly
        ? 'Black screen during presenter shots'
        : this.codecFailed
        ? 'Replay unavailable. Presenter shots will be black'
        : 'Watching for a presenter';
      status('ON', message + (this.faceOnly ? ' • Faces only' : '') + ' • Click to turn off.');
    }
    // A platform-specific video codec failure must never take down the face detector.
    loseReplay(error) {
      if (session !== this || this.codecFailed) return;
      this.codecFailed = true;
      console.warn('[Faceless] Switching to black during presenter shots:', String(error));
      this.stopReplay();
      this.bank?.close();
      this.bank = null;
      this.history.clear();
      if (this.replacing || this.verifying) {
        this.black('black');
        status('BLK', 'Replay unavailable • Covering the presenter.');
      } else this.reportLive();
    }
    prepare() {
      const v = this.video;
      this.prepared = true;
      if (!this.blackOnly && !this.codecFailed) {
        const unavailable = (e) => {
          if (this.bank === bank) this.loseReplay(e);
        };
        const bank = this.bank = new ReplayVideo.Memory(unavailable, this.history);
        bank.start(v.videoWidth, v.videoHeight).catch(unavailable);
      }
      const ratio = v.videoHeight / v.videoWidth;
      for (const canvas of [this.sample, this.still, this.pendingStill]) {
        canvas.height = Math.max(48, Math.min(512, Math.round(canvas.width * ratio)));
      }
      this.place();
    }
    markCover(state) {
      const c = this.output;
      c.dataset.state = state;
      // A negative outline offset stays inside the picture. It takes no layout
      // space, never changes the decoding scale and doesn't catch mouse input.
      c.style.outlineOffset = '-4px';
      c.style.outline = this.verifying || this.replacing ? '4px solid red' : 'none';
    }
    black(state) {
      const c = this.output;
      this.place();
      const ctx = c.getContext('2d', { alpha: false });
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, c.width, c.height);
      c.style.display = 'block';
      this.markCover(state);
    }
    cover(state) {
      const c = this.output;
      if (c.style.display === 'none') {
        this.place();
        if (Number.isFinite(this.lastStill)) {
          c.width = this.still.width;
          c.height = this.still.height;
          c.getContext('2d', { alpha: false }).drawImage(this.still, 0, 0);
          c.style.display = 'block';
        } else this.black(state);
      }
      this.markCover(state);
    }
    live() {
      if (this.output.style.display !== 'none') {
        this.output.style.display = 'none';
        this.output.dataset.state = 'live';
        this.output.style.outline = 'none';
      }
      this.stopReplay();
      this.replacing = false;
      this.reportLive();
    }
    inspect(t, spacing) {
      const c = this.sample;
      c.getContext('2d', { alpha: false }).drawImage(this.video, 0, 0, c.width, c.height);
      // A held picture is eligible only after the detector approves this exact sample.
      this.pendingStill.getContext('2d', { alpha: false }).drawImage(c, 0, 0);
      const image = c.transferToImageBitmap();
      this.busy = true;
      this.lastSent = t;
      this.port.postMessage({ image, t, spacing, serial: ++this.serial, series: this.series }, [image]);
      this.watch = setTimeout(() => {
        if (session === this) fail('Detector stopped responding');
      }, 4500);
    }
    tryReplay() {
      if (this.replay || this.blackOnly || this.codecFailed) return;
      const preview = new ReplayVideo.Player(this.history, this.output, (e) => {
        if (this.replay === preview) this.loseReplay(e);
      });
      if (!preview.available) {
        preview.close();
        return;
      }
      this.replay = preview;
      // The source may be a static presenter shot with very few callbacks. Paint
      // the replay at display cadence without pausing or seeking the YouTube player.
      const render = () => {
        if (session !== this || this.replay !== preview) return;
        if (document.hidden || this.video.ended || ad(this.player)) {
          sync();
          return;
        }
        if (this.history.expired()) {
          this.purge();
          return;
        }
        try {
          preview.tick(this.video.currentTime);
          if (this.replay === preview) this.renderHandle = requestAnimationFrame(render);
        } catch (e) {
          this.loseReplay(e);
        }
      };
      render();
    }
    verdict(data) {
      this.faceOnly = data.faceOnly;
      const stage = this.gate.update(data.t, data);
      const closeup = !data.group && data.face?.prominent;
      if (!this.replacing && closeup) {
        this.bank?.stopAt(data.t - rules.PAD);
        this.cacheAfter = data.t + .32;
      }
      this.verifying = stage === 'maybe';
      if (this.verifying) {
        this.cover('checking');
        if (closeup && data.face.size >= .17) this.tryReplay();
        return;
      }
      if (stage === 'host' || stage === 'tail') {
        if (!this.replacing) {
          // Seal only once per confirmed presenter, never on ordinary shot changes.
          this.bank?.stopAt(this.gate.since);
          this.history.seal();
          this.replacing = true;
          this.tryReplay();
          if (this.replay) {
            this.cover('replay');
            status('R', 'Replaying earlier footage • Original audio continues.');
          } else {
            this.black(this.blackOnly || this.codecFailed ? 'black' : 'waiting');
            status(
              'BLK',
              this.blackOnly
                ? 'Covering the presenter.'
                : this.codecFailed
                ? 'Replay unavailable • Covering the presenter.'
                : 'No usable footage yet • Covering the presenter.',
            );
          }
        }
        return;
      }
      if (!closeup) {
        [this.still, this.pendingStill] = [this.pendingStill, this.still];
        this.lastStill = data.t;
      }
      this.live();
    }
    tick(t) {
      const v = this.video;
      if (
        !v.isConnected || getId() !== this.id || ad(this.player) || document.hidden ||
        document.pictureInPictureElement
      ) {
        sync();
        return;
      }
      if (v.seeking || !v.videoWidth || !v.videoHeight || v.readyState < 2 || !Number.isFinite(t)) {
        return;
      }
      if (this.lastTime >= 0 && t < this.lastTime - .15) this.reset();
      if (this.lastTime >= 0 && t - this.lastTime > 1.35) {
        // A slow laptop may miss callbacks. An actual seek has its own reset
        // event. Preserve earlier intervals across a dropped stretch of video.
        this.bank?.stopAt(this.lastTime - rules.PAD);
        this.reset(true);
      }
      if (t <= this.lastTime) return;
      this.lastTime = t;
      if (!this.prepared) this.prepare();
      this.nearEnd = rules.finished(v);
      if (this.history.expired()) this.purge();
      // Check cuts at up to 30 fps on live footage. There is only one
      // outstanding request, even on a laptop that can't keep up.
      const spacing = this.verifying ? .095 : this.replacing ? .195 : .145;
      const interval = this.verifying || this.replacing ? spacing : .032;
      if (!this.busy && t - this.lastSent >= interval) this.inspect(t, spacing);
      try {
        if (!v.paused && !v.ended && !this.replay && !this.replacing &&
            !this.verifying && t >= this.cacheAfter) this.bank?.add(v, t, false);
      } catch (e) {
        this.loseReplay(e);
      }
    }
    dispose() {
      this.abort.abort();
      clearTimeout(this.watch);
      this.observer?.disconnect();
      this.sizer?.disconnect();
      if (this.handle != null) this.video.cancelVideoFrameCallback(this.handle);
      this.stopReplay();
      this.bank?.close();
      this.port?.close();
      this.output.remove();
      this.frame?.remove();
    }
  }
  chrome.runtime.onMessage.addListener(async (msg) => {
    if (!getId()) return;
    sync();
    if (msg.type === 'toggle') {
      override = blocked ? true : !rules.enabled(prefs, channel, override);
      blocked = '';
      sync();
      return;
    }
    if (!['exclude', 'allow', 'reset'].includes(msg.type)) return;
    if (!channel) {
      status('?', 'Wait for the channel name and try again.');
      return;
    }
    override = undefined;
    blocked = '';
    const key = 'channel:' + channel;
    if (msg.type === 'reset') await chrome.storage.local.remove(key);
    else await chrome.storage.local.set({ [key]: msg.type });
    prefs = await chrome.storage.local.get(null);
    sync();
  });
  chrome.storage.onChanged.addListener((updates, area) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(updates)) prefs[key] = change.newValue;
    if ('auto' in updates || ('channel:' + channel) in updates) {
      override = undefined;
      blocked = '';
    }
    if ('blackOnly' in updates) dropSuspended();
    lastStatus = '';
    sync();
    if (session?.ready && !session.replacing && !session.replay) {
      session.reportLive();
    }
  });
  document.addEventListener('yt-navigate-start', () => {
    navigating = true;
    close();
  });
  for (const event of ['yt-navigate-finish', 'yt-navigate-error']) {
    document.addEventListener(event, () => {
      navigating = false;
      sync();
    });
  }
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => close());
  window.addEventListener('pageshow', sync);
  chrome.storage.local.get(null).then((p) => {
    prefs = p;
    sync();
  });
  const monitor = setInterval(() => {
    if (!chrome.runtime?.id) {
      close();
      clearInterval(monitor);
    } else sync();
  }, 800);
})();
