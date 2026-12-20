import { FaceLandmarker, ObjectDetector } from './vision/vision_bundle.mjs';
import wasmFactory from './vision/vision_wasm_module_internal.js';
import './policy.js';
// Only downgrade these exact startup diagnostics, inside the vision worker.
function diagnostic(fallback) {
  return (...args) => {
    const line = args.length === 1 && typeof args[0] === 'string' ? args[0].trim() : '';
    const message = line.replace(/^W\d{4}\s+[\d:.]+\s+\d+\s+(?:gl_context|inference_feedback_manager)\.cc:\d+\]\s+/, '');
    if (message === 'OpenGL error checking is disabled' ||
        message === 'Feedback manager requires a model with a single signature inference. Disabling support for feedback tensors.' ||
        line === 'INFO: Created TensorFlow Lite XNNPACK delegate for CPU.') {
      console.debug(...args);
    } else fallback(...args);
  };
}
self.custom_dbg = diagnostic(self.custom_dbg);
function factory(options = {}) {
  options.printErr = diagnostic(options.printErr || console.error.bind(console));
  return wasmFactory(options);
}
const { assessFace, multiplePeople } = globalThis.ReplayRules;
const local = (name) => new URL('vision/' + name, import.meta.url).href;
const files = {
  crossOriginStorage: false,
  wasmLoaderPath: '',
  wasmBinaryPath: local('vision_wasm_module_internal.wasm'),
};
const base = (name) => ({ modelAssetPath: local(name), delegate: 'CPU' });
async function boot(port) {
  // The module is already imported locally. Each new graph consumes ModuleFactory.
  self.ModuleFactory = factory;
  const mesh = await FaceLandmarker.createFromOptions(files, {
    baseOptions: base('eyes.task'),
    numFaces: 3,
    runningMode: 'IMAGE',
    minFaceDetectionConfidence: .46,
    minFacePresenceConfidence: .49,
  });
  self.ModuleFactory = factory;
  // Face detection can still run if the optional body detector cannot start.
  let bodies = await ObjectDetector.createFromOptions(files, {
    baseOptions: base('people.tflite'),
    runningMode: 'IMAGE',
    categoryAllowlist: ['person'],
    scoreThreshold: .33,
    maxResults: 6,
  }).catch(() => null);
  let lastCheck = -Infinity, lastGroup = false, lastInference = -Infinity;
  let lastSeries = null;
  let lastCrop = -Infinity, centerFound = false;
  const crop = new OffscreenCanvas(216, 216);
  const cropCtx = crop.getContext('2d', { alpha: false });
  // Check cuts on the sampled image off the page's rendering thread. Never
  // synchronously read back every full-rate video picture in the content script.
  const preview = new OffscreenCanvas(48, 27);
  const context = preview.getContext('2d', { willReadFrequently: true });
  let previous;
  function changed(image) {
    context.drawImage(image, 0, 0, 48, 27);
    const old = previous;
    previous = context.getImageData(0, 0, 48, 27).data;
    if (!old) return true;
    let total = 0, big = 0;
    for (let i = 0; i < previous.length; i += 4) {
      const diff = Math.abs(previous[i] - old[i]) + Math.abs(previous[i+1] - old[i+1]) +
        Math.abs(previous[i+2] - old[i+2]);
      total += diff;
      if (diff > 105) big++;
    }
    return total > 27 * 48 * 27 * 3 && big > 48 * 27 * .24;
  }
  port.onmessage = ({ data }) => {
    const { image, serial, t, series } = data;
    const start = performance.now();
    try {
      const cut = changed(image) || lastSeries !== series;
      // Only the tiny difference check runs at high cadence. A new shot
      // jumps the normal sampling interval without stalling a sports edit.
      if (!cut && t - lastInference < data.spacing) {
        port.postMessage({ serial, probeOnly: true });
        return;
      }
      lastInference = t;
      if (cut) {
        lastCheck = -Infinity;
        lastGroup = false;
        lastSeries = series;
        lastCrop = -Infinity;
        centerFound = false;
      }
      const { width: w, height: h } = image;
      let faces = mesh.detect(image).faceLandmarks;
      // A square second look keeps a medium shot from being shrunk to a
      // handful of pixels by the wide input. Always count bodies on the full image.
      if (!faces.length && w > 1.35 * h && (centerFound || t - lastCrop >= .39)) {
        const side = Math.ceil(h * 1.06), offset = (w - side) / 2, top = (h - side) / 2;
        cropCtx.drawImage(image, offset, top, side, side, 0, 0, crop.width, crop.height);
        faces = mesh.detect(crop).faceLandmarks;
        for (const points of faces) {
          for (const p of points) {
            p.x = (offset + p.x * side) / w;
            p.y = (top + p.y * side) / h;
          }
        }
        lastCrop = t;
        centerFound = faces.length > 0;
      } else if (faces.length) centerFound = false;
      const face = faces.length === 1 ? assessFace(faces[0], w, h) : null;
      let group = faces.length > 1, people = null;
      // Check for turned backs or bodies at the very first candidate, and
      // periodically while it persists. Avoid the second network on wide shots.
      if (bodies && face?.prominent) {
        if (t - lastCheck > .44 || t < lastCheck) {
          // A strong solo candidate can be covered while the slower body
          // check runs. Only the final verdict may start or save a replay.
          if (cut && face.direct && face.size >= .17) {
            port.postMessage({ serial, t, candidate: true });
          }
          try {
            const boxes = bodies.detect(image).detections.map((d) => d.boundingBox);
            people = boxes.length;
            lastGroup = multiplePeople(boxes, face, w, h);
            lastCheck = t;
          } catch {
            try {
              bodies.close();
            } catch {}
            bodies = null;
            lastGroup = false;
          }
        }
        group = lastGroup;
      } else {
        lastCheck = -Infinity;
        lastGroup = false;
      }
      port.postMessage({
        serial,
        t,
        group,
        face,
        faces: faces.length,
        faceOnly: !bodies,
        people,
        cut,
        ms: performance.now() - start,
      });
    } catch (e) {
      port.postMessage({ error: String(e) });
    } finally {
      image.close();
    }
  };
  port.postMessage({ ready: true });
}
self.onmessage = ({ ports: [port] }) => {
  if (!port) return;
  boot(port).catch((err) => port.postMessage({ error: String(err) }));
};
