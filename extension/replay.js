'use strict';
globalThis.ReplayVideo = (() => {
  // A presenter marks a boundary. Ordinary cuts, missed frames and encoder
  // restarts inside one stretch of footage do not change its playback order.
  const MiB = 1024 * 1024;
  const TOTAL_BYTES = 36 * MiB, TOTAL_FRAMES = 3600;
  const INTERVAL_BYTES = 24 * MiB, INTERVAL_FRAMES = 2400;

  class History {
    constructor() {
      this.clear();
    }
    expired(now = Date.now()) {
      return now >= this.deadline;
    }
    clear() {
      this.deadline = Date.now() + 24 * 60 * 60 * 1000;
      this.past = [];
      this.bytes = 0;
      this.count = 0;
      this.fresh();
    }
    fresh() {
      this.current = { data: [], bytes: 0 };
    }
    remove(interval, fromEnd) {
      const f = fromEnd ? interval.data.pop() : interval.data.shift();
      this.bytes -= f.chunk.byteLength;
      interval.bytes -= f.chunk.byteLength;
      this.count--;
    }
    dropGroup(interval) {
      // The first remaining frame has to decode without earlier references.
      do {
        this.remove(interval, false);
      } while (interval.data.length && interval.data[0].chunk.type !== 'key');
    }
    accept(frame) {
      const interval = this.current;
      if ((!interval.data.length || frame.restart) && frame.chunk.type !== 'key') return;
      interval.data.push(frame);
      interval.bytes += frame.chunk.byteLength;
      this.bytes += frame.chunk.byteLength;
      this.count++;
      // Reserve a third of the budget for earlier footage. The source clock
      // can advance arbitrarily during a presenter without evicting any clips.
      while (interval.bytes > INTERVAL_BYTES || interval.data.length > INTERVAL_FRAMES) {
        this.dropGroup(interval);
      }
      while (this.bytes > TOTAL_BYTES || this.count > TOTAL_FRAMES) {
        const oldest = this.past.at(-1);
        this.dropGroup(oldest);
        if (!oldest.data.length) this.past.pop();
      }
    }
    trim(end) {
      while (this.current.data.length && this.current.data.at(-1).t > end) {
        this.remove(this.current, true);
      }
    }
    seal() {
      if (this.current.data.length) this.past.unshift(this.current);
      this.fresh();
    }
    playlist() {
      const clips = [];
      // Newest interval first. Within each interval play from the beginning
      // in chronological order, even if the original video changed angles.
      for (const interval of [this.current, ...this.past]) {
        let clip;
        for (const f of interval.data) {
          if (!clip || f.restart || f.codec !== clip.codec || f.t - clip.end > .4) {
            clip = null;
            if (f.chunk.type !== 'key') continue;
            clip = { start: f.t, end: f.t, codec: f.codec, frames: [] };
            clips.push(clip);
          }
          clip.frames.push(f);
          clip.end = f.t;
        }
      }
      // Avoid rapid flashes from isolated key frames at a cut.
      return clips.filter((c) => c.frames.length >= 2 && c.end - c.start >= .10);
    }
  }

  class Memory {
    constructor(onError, history = new History()) {
      this.onError = onError;
      this.history = history;
      this.pending = new Map();
      this.nextKey = this.nextFrame = this.last = -Infinity;
      this.restart = true;
      this.closed = false;
      this.encoder = this.codec = null;
    }
    // Preserve previous clips if a GPU advertises support but fails later.
    async start(w, h, from = 0) {
      const scale = Math.min(1, 768 / w, 432 / h);
      const width = Math.max(2, Math.round(w * scale / 2) * 2);
      const height = Math.max(2, Math.round(h * scale / 2) * 2);
      const formats = [
        { codec: 'avc1.42E01F', avc: { format: 'annexb' }, hardwareAcceleration: 'prefer-hardware' },
        { codec: 'avc1.42E01F', avc: { format: 'annexb' } },
        { codec: 'vp8' },
      ];
      if (!globalThis.VideoEncoder || !globalThis.VideoDecoder || !globalThis.VideoFrame) {
        this.onError(Error('Video codecs unavailable'));
        return;
      }
      for (let i = from; i < formats.length && !this.closed; i++) {
        const config = {
          width,
          height,
          bitrate: 1350000,
          framerate: 30,
          latencyMode: 'realtime',
          ...formats[i],
        };
        const codec = {
          codec: config.codec,
          codedWidth: width,
          codedHeight: height,
          optimizeForLatency: true,
        };
        try {
          if (
            !(await VideoEncoder.isConfigSupported(config)).supported ||
            !(await VideoDecoder.isConfigSupported(codec)).supported
          ) continue;
          if (this.closed) return;
          const enc = new VideoEncoder({
            output: (chunk) => {
              if (this.encoder === enc) this.receive(chunk);
            },
            error: (e) => {
              if (this.closed || enc !== this.encoder) return;
              this.stopAt(Infinity);
              this.encoder = null;
              if (i + 1 < formats.length) this.start(w, h, i + 1).catch(this.onError);
              else this.onError(e);
            },
          });
          this.encoder = enc;
          this.codec = codec;
          enc.configure(config);
          return;
        } catch {
          if (this.encoder && this.encoder.state !== 'closed') this.encoder.close();
          this.encoder = null;
        }
      }
      if (!this.closed) this.onError(Error('No supported video codec'));
    }
    add(source, t, cut) {
      if (this.encoder?.state !== 'configured' || this.encoder.encodeQueueSize >= 3) return;
      const restart = this.restart || t - this.last > .35;
      if (!restart && !cut && t + .001 < this.nextFrame) return;
      const timestamp = Math.round(t * 1e6);
      const keyFrame = restart || cut || t >= this.nextKey;
      const frame = new VideoFrame(source, { timestamp });
      try {
        this.pending.set(timestamp, { t, restart, codec: this.codec });
        // An overloaded encoder may drop an input without producing output.
        if (this.pending.size > 24) this.pending.delete(this.pending.keys().next().value);
        this.encoder.encode(frame, { keyFrame });
        if (keyFrame) this.nextKey = t + 1;
        // Match common 24, 25 and 30 fps sources. At 60 fps record every other frame.
        this.nextFrame = t + 1 / 30;
        this.restart = false;
        this.last = t;
      } finally {
        frame.close();
      }
    }
    receive(chunk) {
      const entry = this.pending.get(chunk.timestamp);
      this.pending.delete(chunk.timestamp);
      if (entry && !this.closed) this.history.accept({ ...entry, chunk });
    }
    stopAt(end) {
      this.restart = true;
      this.pending.clear();
      this.history.trim(end);
    }
    close() {
      this.closed = true;
      this.pending.clear();
      if (this.encoder && this.encoder.state !== 'closed') this.encoder.close();
      this.encoder = null;
    }
  }

  // Replay has its own forward-only timeline. A clip always starts on a key frame,
  // so the next pass can already be decoded before the current pass runs out.
  class Player {
    constructor(history, canvas, onError) {
      this.canvas = canvas;
      this.error = onError;
      this.clips = history.playlist();
      this.available = this.clips.length > 0;
      this.clip = null;
      this.ready = [];
      this.starts = [];
      this.closed = false;
      this.drawn = this.loops = this.queued = 0;
      this.index = this.nextClip = 0;
      this.cursor = this.playhead = 0;
      this.last = this.waitSince = null;
      this.ctx = canvas.getContext('2d', { alpha: false });
    }
    configure(codec) {
      if (!this.decoder) {
        const dec = new VideoDecoder({
          output: (frame) => {
            if (this.closed || dec !== this.decoder) frame.close();
            else {
              this.queued--;
              this.ready.push(frame);
            }
          },
          error: (err) => {
            if (!this.closed && dec === this.decoder) this.error(err);
          },
        });
        this.decoder = dec;
      }
      const old = this.codec;
      if (old && old.codec === codec.codec && old.codedWidth === codec.codedWidth &&
          old.codedHeight === codec.codedHeight) return;
      this.decoder.configure(codec);
      this.codec = codec;
    }
    fill() {
      // Limit *both* queued chunks and decoded pictures, including across tiny loops.
      while (this.cursor < this.playhead + .5 && this.ready.length + this.queued < 15) {
        const clip = this.clips[this.nextClip], frames = clip.frames;
        if (!this.index) {
          this.configure(clip.codec);
          this.starts.push({ at: this.cursor, clip });
        }
        const f = frames[this.index++], chunk = f.chunk;
        const delta = this.index < frames.length ? frames[this.index].t - f.t :
          (clip.end - clip.start) / (frames.length - 1);
        // Repair short holes left by dropped source frames. Do not turn them
        // into a frozen frame followed by a jump every time this interval loops.
        const duration = Math.max(1 / 60, Math.min(1 / 14, delta));
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        this.queued++;
        this.decoder.decode(new EncodedVideoChunk({
          data, type: chunk.type, timestamp: Math.round(this.cursor * 1e6),
          duration: Math.round(duration * 1e6),
        }));
        this.cursor += duration;
        if (this.index === frames.length) {
          this.index = 0;
          this.nextClip = (this.nextClip + 1) % this.clips.length;
        }
      }
    }
    tick(t) {
      if (this.closed || !this.available || !Number.isFinite(t)) return;
      // Use the audio player's clock for speed, pause and buffering. If Chrome
      // stalls, resume the next ready picture instead of skipping the whole stall.
      const step = this.last == null ? 0 : Math.max(0, Math.min(t - this.last, .075));
      this.last = t;
      this.fill();
      if (!this.ready.length) {
        this.waitSince ??= t;
        if (t - this.waitSince > 1.5) throw Error('Decoder stalled');
        return;
      }
      this.waitSince = null;
      if (this.drawn) this.playhead += step;
      let frame;
      while (this.ready.length && this.ready[0].timestamp / 1e6 <= this.playhead + .004) {
        frame?.close();
        frame = this.ready.shift();
      }
      if (!frame) return;
      try {
        const at = frame.timestamp / 1e6;
        while (this.starts.length && this.starts[0].at <= at + .000001) {
          this.clip = this.starts.shift().clip;
          this.loops++;
        }
        const c = this.canvas;
        if (c.width !== frame.displayWidth || c.height !== frame.displayHeight) {
          c.width = frame.displayWidth;
          c.height = frame.displayHeight;
        }
        this.ctx.drawImage(frame, 0, 0, c.width, c.height);
        this.drawn++;
      } finally {
        frame.close();
      }
      this.fill();
    }
    close() {
      this.closed = true;
      if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
      this.decoder = null;
      for (const frame of this.ready) frame.close();
      this.ready = [];
      this.starts = [];
      this.clips = [];
      this.clip = null;
    }
  }
  return { History, Memory, Player };
})();
