'use strict';
// Pure decision functions, also exercised in Node. All times are source-video seconds.
globalThis.ReplayRules = (() => {
  const PAD = 0.42;
  function channelKey(href) {
    if (!href) return '';
    try {
      const u = new URL(href, 'https://www.youtube.com');
      if (u.hostname !== 'www.youtube.com') return '';
      const p = decodeURIComponent(u.pathname).replace(/\/+$/, '');
      const match = p.match(/^\/(@[^/]+|channel\/[\w-]+|(?:user|c)\/[^/]+)/i);
      if (!match) return '';
      return match[1].startsWith('channel/') ? match[1] : match[1].toLowerCase();
    } catch {
      return '';
    }
  }
  function enabled(settings, channel, override) {
    if (typeof override === 'boolean') return override;
    if (!channel) return false;
    const choice = settings['channel:' + channel];
    if (choice === 'allow' || choice === 'exclude') return choice === 'allow';
    if (
      ['@heatcheck', 'channel/UCmwxBk7Af9OnnloGZzp6JnQ', 'user/heatcheck', 'c/heatcheck'].includes(
        channel,
      )
    ) return false;
    return settings.auto === true;
  }

  // 2-D iris position is a proxy. Combine it with the nose relative to the two
  // cheekbones and eye line. Treat a blink as missing evidence, never gaze.
  function assessFace(points, w, h) {
    const at = (i) => [points[i].x * w, points[i].y * h];
    const delta = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const length = (a) => Math.hypot(...a);
    const project = (a, b, c) => {
      const d = delta(c, b), v = delta(a, b);
      return (v[0] * d[0] + v[1] * d[1]) / Math.max(1, d[0] * d[0] + d[1] * d[1]);
    };
    const left = at(33), right = at(263), nose = at(1);
    const span = length(delta(left, right));
    const size = length(delta(at(10), at(152))) / h;
    const x = (left[0] + right[0]) / (2 * w), y = (left[1] + right[1]) / (2 * h);
    const eyes = [[33, 133, 159, 145, 468], [362, 263, 386, 374, 473]].map(([a, b, c, d, e]) => {
      const aperture = length(delta(at(c), at(d))) / Math.max(1, length(delta(at(a), at(b))));
      return {
        aperture,
        horizontal: project(at(e), at(a), at(b)),
        vertical: project(at(e), at(c), at(d)),
      };
    });
    const yaw = project(nose, left, right) - 0.5;
    const pitch = project(nose, at(10), at(152));
    const gx = (eyes[0].horizontal + eyes[1].horizontal) / 2 - 0.5;
    const gy = (eyes[0].vertical + eyes[1].vertical) / 2;
    const open = eyes.every((e) => e.aperture > 0.095);
    const frontal = Math.abs(yaw) < 0.174 && pitch > 0.41 && pitch < 0.72;
    const centered = Math.abs(gx) < 0.105 && gy > 0.10 && gy < 0.85;
    const prominent = size >= 0.122 && x > 0.095 && x < 0.905 && y > 0.045 && y < 0.86 && span >= 10;
    return {
      x,
      y,
      size,
      yaw,
      pitch,
      gx,
      gy,
      open,
      frontal,
      prominent,
      direct: prominent && open && frontal && centered,
    };
  }
  function multiplePeople(boxes, face, w, h) {
    const people = [];
    for (const b of boxes) {
      if (b.width < 0.026 * w || b.height < 0.085 * h) continue;
      const overlap = people.some((c) => {
        const iw = Math.max(
          0,
          Math.min(c.originX + c.width, b.originX + b.width) - Math.max(c.originX, b.originX),
        );
        const ih = Math.max(
          0,
          Math.min(c.originY + c.height, b.originY + b.height) - Math.max(c.originY, b.originY),
        );
        return iw * ih / (c.width * c.height + b.width * b.height - iw * ih) > 0.62;
      });
      if (!overlap) people.push(b);
    }
    if (people.length >= 2) return true;
    // A person detected elsewhere is evidence of a second subject even when
    // the close-up face has no separate person box.
    if (face && people.length) {
      const a = people[0], x = face.x * w, y = face.y * h;
      return x < a.originX - w * .04 || x > a.originX + a.width + w * .04 ||
        y < a.originY - h * .09 || y > a.originY + a.height + h * .04;
    }
    return false;
  }
  class Gate {
    constructor() {
      this.reset();
    }
    reset() {
      this.host = false;
      this.lastHit = -Infinity;
      this.anchor = null;
      this.first = null;
      this.since = Infinity;
      this.clearAt = null;
      this.lastGroup = -Infinity;
    }
    update(t, { face, group, cut = false }) {
      if (group) {
        this.reset();
        this.lastGroup = t;
        return 'group';
      }
      if (cut) {
        this.anchor = null;
        this.first = null;
        this.lastGroup = -Infinity;
      }
      if (face?.direct && t - this.lastGroup > .35) {
        const prev = this.first;
        const stable = prev && t - prev.t < .74 && Math.abs(face.x - prev.x) < .118 &&
          Math.abs(face.y - prev.y) < .138 &&
          Math.abs(Math.log(face.size / prev.size)) < .34;
        if (!stable) this.first = { t, x: face.x, y: face.y, size: face.size };
        if (stable && t - prev.t >= (face.size < .17 ? .24 : .095)) {
          if (!this.host) this.since = Math.max(0, prev.t - PAD);
          this.host = true;
          this.first = { t, x: face.x, y: face.y, size: face.size };
        }
        this.lastHit = t;
        if (this.host) this.anchor = face;
        this.clearAt = null;
        return this.host ? 'host' : 'maybe';
      }
      // Hold the outgoing picture briefly if the cut lands on a blink.
      if (
        !this.host && face?.prominent && face.frontal && !face.open &&
        (cut || this.first && t - this.first.t < .32)
      ) {
        this.first = null;
        return 'maybe';
      }
      if (this.host) {
        // A blink, glance down or brief lost track inside the same shot.
        // Once established, keep a steady presenter covered while they glance
        // down at notes. A new shot or a second person cancels this extra hold.
        const a = this.anchor;
        const sameShot = a && face?.prominent && Math.abs(face.x - a.x) < .11 &&
          Math.abs(face.y - a.y) < .12 && Math.abs(Math.log(face.size / a.size)) < .27;
        if (!cut && face?.prominent && t - this.lastHit < (sameShot ? 2.5 : 1.15)) {
          this.clearAt = null;
          return 'host';
        }
        if (this.clearAt === null) this.clearAt = t;
        if (t - this.clearAt < PAD) return 'tail';
        this.reset();
      }
      this.first = null;
      return 'clear';
    }
  }
  function finished(video) {
    return !!video && (video.ended || (Number.isFinite(video.duration) &&
      video.duration > 0 && video.currentTime >= video.duration * .9));
  }
  return { PAD, Gate, channelKey, enabled, assessFace, multiplePeople, finished };
})();
