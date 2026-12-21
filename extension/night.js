// YouTube watch-page and player brightness. Independent of the presenter detector, replay and media clock.
(() => {
  'use strict';
  const KEY = 'nightBrightness', PAGE = 'nightWholePage';
  const POSITION = 'nightPanelPosition';
  let position = { x: 1, y: 0 }, positionChanged = false;
  function restorePosition(value) {
    if (![value?.x, value?.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return;
    position = value;
    panel?.place();
  }
  const LAST = 'nightLastBrightness';
  const BLUE = 'nightBlueRemaining';
  let blue = 100, bluePending = false, blueChanged = false;
  let whole = false, scopeChanged = false, last = 50;
  const clamp = n => Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 100;
  let level = 100, panel, navigating = false, changed = false;
  const life = new AbortController();
  const watch = () => !navigating && location.pathname === '/watch' &&
    !!new URLSearchParams(location.search).get('v');
  const receive = value => {
    level = clamp(value);
    panel?.paint();
  };
  // Commit a drag on release rather than writing a preference for every pointer sample.
  let pending = false;
  function save() {
    if (!chrome.runtime?.id) return;
    if (bluePending) {
      bluePending = false;
      chrome.storage.local.set({ [BLUE]: blue }).catch(() => {});
    }
    if (!pending) return;
    pending = false;
    const values = { [KEY]: level };
    // When updating an older install, retain its current dim level on the first toggle off.
    if (level === 100) values[LAST] = last;
    if (level < 100) values[LAST] = last = level;
    chrome.storage.local.set(values).catch(() => {});
  }
  function update(value, defer = false) {
    const next = clamp(value);
    if (next === level) return;
    changed = true;
    receive(next);
    pending = true;
    if (!defer) save();
  }
  function mount(player, parent) {
    const scope = new AbortController();
    const on = (target, name, fn, capture = false) =>
      target.addEventListener(name, fn, { signal: scope.signal, capture });
    const host = document.createElement('div');
    host.className = 'faceless-night';
    // Remain in the player's fullscreen subtree. Never alter the source video or canvas.
    host.style.cssText = 'all:initial;position:absolute;inset:0;z-index:2147483647;' +
      'display:block;overflow:hidden;pointer-events:none;isolation:isolate;direction:ltr;';
    if (whole || parent === document.fullscreenElement) host.style.position = 'fixed';
    // A sibling can blend with the video, replay and page behind the isolated controls.
    // Multiplying by (1, 1, blue) preserves red and green. Black shading follows it.
    const tint = document.createElement('div');
    tint.setAttribute('aria-hidden', 'true');
    tint.style.cssText = host.style.cssText + 'isolation:auto;mix-blend-mode:multiply;';
    // Keep controls independent of the player's clipping and stacking context.
    const controls = document.createElement('div');
    controls.className = 'faceless-controls';
    controls.style.cssText = 'all:initial;position:fixed;inset:4px;z-index:2147483647;' +
      'display:block;pointer-events:none;direction:ltr;';
    const root = controls.attachShadow({ mode: 'open' });
    const tracks = new CSSStyleSheet();
    tracks.replaceSync(`
      @media (forced-colors: none) {
        input[type=range] { appearance: none; background: transparent; }
        input[type=range]::-webkit-slider-runnable-track {
          height: 6px; border-radius: 3px; background: var(--track, white);
        }
        input[type=range]::-webkit-slider-thumb {
          appearance: none; width: 16px; height: 16px; margin-top: -5px;
          border-radius: 50%; background: gray; border: 1px solid black;
          box-shadow: 0 0 0 1px white;
        }
        input[type=range]:focus-visible { outline: 2px solid white; outline-offset: -2px; }
      }
    `);
    root.adoptedStyleSheets = [tracks];
    const shade = document.createElement('div');
    shade.setAttribute('aria-hidden', 'true');
    shade.style.cssText = 'position:absolute;inset:0;background:#000;pointer-events:none;';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;touch-action:none;user-select:none;' +
      'box-sizing:border-box;width:min(290px,96%);padding:2px 8px;display:grid;grid-template-columns:auto minmax(0,1fr) 5ch;column-gap:8px;' +
      'align-items:center;background:black;color:white;border:1px solid currentColor;' +
      'border-radius:8px;font:14px/1.4 system-ui;opacity:0;pointer-events:none;cursor:grab;';
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) box.style.transition = 'opacity 180ms';
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.step = '1';
    range.setAttribute('aria-keyshortcuts', 'Alt+Shift+D');
    range.style.cssText = 'min-width:0;flex:1;height:24px;margin:0;cursor:pointer;';
    const number = document.createElement('span');
    number.style.cssText = 'width:5ch;text-align:right;font-variant-numeric:tabular-nums;';
    function handle(path, title) {
      const grip = document.createElement('span');
      grip.style.cssText = 'display:grid;place-items:center;width:24px;height:24px;';
      grip.title = title + ' · Drag to move controls';
      grip.setAttribute('aria-hidden', 'true');
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.style.cssText = 'width:18px;height:18px;fill:currentColor;pointer-events:none;';
      const shape = document.createElementNS(ns, 'path');
      shape.setAttribute('d', path);
      svg.append(shape);
      grip.append(svg);
      return grip;
    }
    const sun = handle('M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M11 1h2v4h-2z M11 19h2v4h-2z ' +
      'M1 11h4v2H1z M19 11h4v2h-4z M4 3l3 3-1 1-3-3z M17 18l1-1 3 3-1 1z ' +
      'M3 20l3-3 1 1-3 3z M17 6l3-3 1 1-3 3z', 'Brightness');
    const moon = handle('M14 2a10 10 0 1 0 8 14A9 9 0 0 1 14 2Z', 'Night');
    number.title = 'Drag to move controls';
    const night = range.cloneNode();
    night.removeAttribute('aria-keyshortcuts');
    night.setAttribute('aria-label', 'Night, blue remaining');
    night.title = 'Left reduces blue, right restores blue';
    const blueNumber = number.cloneNode();
    box.append(sun, range, number, moon, night, blueNumber);
    const hint = document.createElement('div');
    hint.setAttribute('role', 'status');
    hint.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);' +
      'font:16px/1.5 system-ui;text-align:center;color:white;background:black;padding:8px 14px;' +
      'width:max-content;max-width:85%;border-radius:8px;pointer-events:none;display:none;';
    host.attachShadow({ mode: 'closed' }).append(shade);
    root.append(box, hint);
    let hintTimer;
    function dismiss() {
      clearTimeout(hintTimer);
      hint.style.display = 'none';
    }
    function notify() {
      dismiss();
      hint.style.display = 'block';
      hint.textContent = navigator.platform.startsWith('Mac')
        ? 'Option+Shift+↑ / ↓ to adjust brightness · Cmd+Shift+X to toggle'
        : 'Ctrl+Shift+↑ / ↓ to adjust brightness · Ctrl+Shift+X to toggle';
      hintTimer = setTimeout(dismiss, 3200);
    }
    let timer, dragging = false, invoker;
    function paint() {
      if (level === 0 || level === 100) dismiss();
      tint.style.display = blue === 100 || level === 0 ? 'none' : 'block';
      tint.style.backgroundColor = 'rgb(255 255 ' + Math.round(255 * blue / 100) + ')';
      // Night reports blue remaining. Change the entire track as the thumb moves.
      night.style.setProperty('--track', 'color-mix(in srgb, dodgerblue ' + blue + '%, orange)');
      // Keep the controls readable even when the content is completely black.
      const intensity = Math.max(0.30, level / 100);
      box.style.filter = hint.style.filter = 'brightness(' + intensity + ')';
      night.value = String(blue);
      night.setAttribute('aria-valuetext', blue + '% blue remaining');
      blueNumber.textContent = blue + '%';
      const label = whole ? 'Page brightness' : 'Player brightness';
      sun.title = label + ' · Drag to move controls';
      range.setAttribute('aria-label', label);
      shade.style.opacity = String((100 - level) / 100);
      range.value = String(level);
      range.setAttribute('aria-valuetext', level === 0 ? '0%, black' : level + '%');
      number.textContent = level + '%';
    }
    function hide() {
      clearTimeout(timer);
      box.style.opacity = '0';
      box.style.pointerEvents = 'none';
      // A hidden slider must not keep stealing arrows or YouTube's playback keys.
      if (root.activeElement) {
        root.activeElement.blur();
        if (invoker?.isConnected && invoker !== document.body) invoker.focus({ preventScroll: true });
      }
    }
    function reveal() {
      clearTimeout(timer);
      box.style.opacity = '1';
      box.style.pointerEvents = 'auto';
      if (!dragging) timer = setTimeout(hide, 1700);
    }
    // Percentages of available travel keep the same edge anchors after resize.
    let grab = null;
    // Fullscreen gets a temporary position. Never overwrite the watch-page location.
    const fullscreen = !!document.fullscreenElement;
    let corner = { x: 1, y: 0 };
    function place() {
      const point = fullscreen ? corner : position;
      const x = point.x * 100, y = point.y * 100;
      box.style.left = x + '%';
      box.style.top = y + '%';
      box.style.transform = 'translate(' + -x + '%, ' + -y + '%)';
    }
    place();
    on(window, 'pointermove', e => {
      if (!e.isTrusted || !chrome.runtime?.id) return;
      if (grab && grab.id === e.pointerId) {
        const bounds = controls.getBoundingClientRect();
        const fraction = (v, span) => Math.min(1, Math.max(0, v / Math.max(1, span)));
        const next = {
          x: fraction(e.clientX - bounds.left - grab.dx, bounds.width - box.offsetWidth),
          y: fraction(e.clientY - bounds.top - grab.dy, bounds.height - box.offsetHeight),
        };
        if (fullscreen) corner = next;
        else {
          position = next;
          positionChanged = true;
        }
        place();
        return;
      }
      if (dragging || e.buttons || e.pointerType === 'touch') return;
      // Hidden controls are click-through. Only the exact panel rectangle wakes them.
      const r = box.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX < r.right &&
          e.clientY >= r.top && e.clientY < r.bottom) reveal();
    }, true);
    on(box, 'pointerleave', () => {
      if (dragging || root.activeElement || box.style.opacity !== '1') return;
      clearTimeout(timer);
      timer = setTimeout(hide, 350);
    });
    on(box, 'pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      dragging = true;
      reveal();
      if (e.target === range || e.target === night) return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      grab = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
      box.setPointerCapture(e.pointerId);
      box.style.cursor = 'grabbing';
    });
    function finish(e) {
      if (!dragging || (grab && e.pointerId != null && grab.id !== e.pointerId)) return;
      if (grab) {
        grab = null;
        box.style.cursor = 'grab';
        if (!fullscreen) chrome.storage.local.set({ [POSITION]: position }).catch(() => {});
      }
      dragging = false;
      save();
      reveal();
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(window, type, finish, true);
    on(window, 'blur', finish);
    for (const type of ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup',
      'touchstart', 'touchend', 'input', 'change']) on(box, type, e => e.stopPropagation());
    on(range, 'input', e => {
      if (!e.isTrusted) return;
      update(range.valueAsNumber, dragging);
      reveal();
    });
    on(night, 'input', e => {
      if (!e.isTrusted) return;
      blue = clamp(night.valueAsNumber);
      blueChanged = bluePending = true;
      paint();
      if (!dragging) save();
      reveal();
    });
    for (const slider of [range, night]) {
      on(slider, 'change', save);
      on(slider, 'focus', e => {
        if (!box.contains(e.relatedTarget)) invoker = e.relatedTarget;
        reveal();
      });
      on(slider, 'blur', e => {
        save();
        if (!dragging && !box.contains(e.relatedTarget)) hide();
      });
    }
    function keys(e) {
      if (!e.isTrusted || e.defaultPrevented || e.isComposing || !watch() ||
          !host.isConnected || !host.getClientRects().length || document.hidden) return;
      const path = e.composedPath(), own = path.includes(range) || path.includes(night);
      if (!own && (document.designMode === 'on' || path.some(el => el instanceof Element &&
        (el.isContentEditable || el.matches('textarea,input,select,[role="textbox"],' +
          '[role="searchbox"],[role="combobox"],[role="spinbutton"],[role="slider"],' +
          '[role="dialog"],[aria-modal="true"]'))))) return;
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
      const altShift = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey;
      const delta = e.key === 'ArrowUp' ? 10 : e.key === 'ArrowDown' ? -10 : 0;
      const focusKey = altShift && e.code === 'KeyD';
      const toggleScope = altShift && e.code === 'KeyX';
      const command = e.metaKey && !e.altKey && !e.ctrlKey && navigator.platform.startsWith('Mac');
      const toggleLight = (ctrl || command) && e.shiftKey && e.code === 'KeyX';
      if (toggleScope || toggleLight || focusKey || (delta && (ctrl || altShift))) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === 'keydown') {
          if (toggleScope || toggleLight) {
            if (!e.repeat) control(toggleScope ? 'dim-scope' : 'dim-toggle', false);
            return;
          }
          if (focusKey) range.focus({ preventScroll: true });
          else update(level + delta);
          reveal();
        }
      } else if (own && !e.metaKey && !e.altKey && !e.ctrlKey) {
        // Preserve the native range's arrows, Home/End and Tab, without seeking or changing volume.
        e.stopPropagation();
        if (e.type !== 'keydown') return;
        if (e.key === 'Escape') {
          e.preventDefault();
          hide();
        } else reveal();
      }
    }
    on(window, 'keydown', keys, true);
    on(window, 'keyup', keys, true);
    paint();
    parent.append(tint, host);
    (document.fullscreenElement || document.documentElement).append(controls);
    return { player, host, tint, controls, fullscreen, place, paint, reveal, notify, remove() {
      dismiss();
      clearTimeout(timer);
      scope.abort();
      controls.remove();
      tint.remove();
      host.remove();
    } };
  }
  function unmount() {
    save();
    panel?.remove();
    panel = null;
  }
  function sync() {
    if (!chrome.runtime?.id) {
      unmount();
      clearInterval(poll);
      life.abort();
      return;
    }
    const player = watch() && document.getElementById('movie_player');
    const video = player && player.querySelector('video');
    if (!video) return unmount();
    const full = document.fullscreenElement;
    // YouTube can fullscreen a wrapper wider than #movie_player, including black bars.
    if (full && (full === video || !full.contains(video))) return unmount();
    const parent = full || (whole ? document.documentElement : player);
    if (panel?.player === player && panel.fullscreen === !!full && panel.host.parentNode === parent && panel.tint.parentNode === parent &&
        panel.controls.parentNode === (full || document.documentElement) &&
        panel.host.style.position === (full || whole ? 'fixed' : 'absolute')) return;
    unmount();
    panel = mount(player, parent);
  }
  // Menu percentages describe how much light is removed. The slider shows brightness.
  function control(type, fromMenu) {
    if (!watch()) return;
    sync();
    if (!panel) return;
    if (type === 'dim-scope') {
      scopeChanged = true;
      whole = !whole;
      chrome.storage.local.set({ [PAGE]: whole }).catch(() => {});
      sync();
      panel?.paint();
      panel?.reveal();
      return;
    }
    const next = type === 'dim-toggle'
      ? (level < 100 ? 100 : last)
      : 100 - Number(type.slice(4));
    const enabling = level === 100 && next < 100;
    update(next);
    panel.reveal();
    if (fromMenu && enabling) panel.notify();
  }
  chrome.runtime.onMessage.addListener(message => {
    if (/^dim-(toggle|scope|[1-9]0)$/.test(message?.type)) control(message.type, true);
  });
  function remember(value) {
    if (Number.isInteger(value) && value >= 0 && value < 100) last = value;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (POSITION in changes) {
      positionChanged = true;
      restorePosition(changes[POSITION].newValue);
    }
    if (!bluePending && BLUE in changes) {
      blueChanged = true;
      blue = clamp(changes[BLUE].newValue);
      panel?.paint();
    }
    if (LAST in changes) remember(changes[LAST].newValue);
    if (PAGE in changes) {
      scopeChanged = true;
      whole = changes[PAGE].newValue === true;
      sync();
      panel?.paint();
    }
    if (!pending && KEY in changes) {
      changed = true;
      receive(changes[KEY].newValue);
    }
  });
  chrome.storage.local.get([KEY, PAGE, LAST, BLUE, POSITION]).then(data => {
    if (!positionChanged) restorePosition(data[POSITION]);
    if (!blueChanged) {
      blue = clamp(data[BLUE]);
      panel?.paint();
    }
    if (!changed) remember(data[LAST] ?? data[KEY]);
    if (!scopeChanged) {
      whole = data[PAGE] === true;
      sync();
      panel?.paint();
    }
    if (!changed) receive(data[KEY]);
  }).catch(() => {});
  const events = { signal: life.signal, capture: true };
  document.addEventListener('yt-navigate-start', () => {
    navigating = true;
    unmount();
  }, events);
  for (const name of ['yt-navigate-finish', 'yt-navigate-error', 'pageshow', 'popstate']) {
    window.addEventListener(name, () => { navigating = false; sync(); }, events);
  }
  window.addEventListener('pagehide', unmount, events);
  document.addEventListener('fullscreenchange', sync, events);
  document.addEventListener('loadedmetadata', sync, events);
  const poll = setInterval(sync, 700);
  sync();
})();
