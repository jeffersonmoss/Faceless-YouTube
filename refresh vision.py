"""Build the offline extension's bundled vision files. No installation, package scripts or scratch files."""
import base64
import hashlib
import io
import pathlib
import tarfile
import urllib.request
import sys

ROOT = pathlib.Path(__file__).resolve().parent / "extension" / "vision"
NPM = "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.4.0.tgz"
INTEGRITY = "XWynWyK9Zv9b7EjFt9gIRLe9GYUubpi0r7y8Tsr/4uoharaPxG1SpntU8l0XT47QenylzuvXnjQBzgnuAamc/g=="
BASE = "https://storage.googleapis.com/mediapipe-models/"
MODELS = {
    "eyes.task": ("face_landmarker/face_landmarker/float16/1/face_landmarker.task",
                  "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"),
    "people.tflite": ("object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite",
                      "0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb"),
}
LIBRARY = "vision_bundle.mjs"
ORIGINAL = "17897aaa970254b67480e15e574a07eefff881b837e64e686e0b09ccd1db80e6"


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def offline(data):
    """Replace the exact pinned SDK's usage uploader with a discard-only sink."""
    if hashlib.sha256(data).hexdigest() != ORIGINAL:
        raise ValueError("Unexpected SDK. Inspect changes before updating the offline patch.")
    start = data.index(b"_h=class{constructor(t){this.i=[],this.u=new ah")
    end = data.index(b";class yh{", start)
    if b"https://odml.pa.googleapis.com/v1/log" not in data[start:end]:
        raise ValueError("Cannot identify the metrics uploader")
    notice = b"// Modified for Replay Cut. Google MediaPipe 1.4.0 usage uploader and timer removed.\n"
    sink = b"_h=class{constructor(){this.i={push(){}}}flush(ok){ok?.()}close(){}}"
    patched = notice + data[:start] + sink + data[end:]
    if b"odml.pa.googleapis.com" in patched:
        raise ValueError("Unexpected network endpoint")
    return patched


def main():
    if sys.argv[1:] == ["--patch-original"]:
        path = ROOT / LIBRARY
        path.write_bytes(offline(path.read_bytes()))
        return
    if sys.argv[1:] != ["--refresh"]:
        raise SystemExit("Use --refresh to rebuild from pinned upstream sources.")
    package = fetch(NPM)
    if base64.b64encode(hashlib.sha512(package).digest()).decode() != INTEGRITY:
        raise ValueError("Package integrity failed")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(package), mode="r:gz") as archive:
        for item in (LIBRARY, "LICENSE", "NOTICE", "wasm/vision_wasm_module_internal.js",
                     "wasm/vision_wasm_module_internal.wasm"):
            files[pathlib.Path(item).name] = archive.extractfile("package/" + item).read()
    files[LIBRARY] = offline(files[LIBRARY])
    for name, (url, expected) in MODELS.items():
        data = fetch(BASE + url)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError("Unexpected model " + name)
        files[name] = data
    for name, data in files.items():
        (ROOT / name).write_bytes(data)


if __name__ == "__main__":
    main()
