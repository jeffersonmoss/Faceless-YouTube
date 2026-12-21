"""Create a reproducible Chrome ZIP, or verify its file list, hashes and contents."""
import hashlib
import io
import json
import pathlib
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent
EXT = ROOT / "extension"
PINNED = {
    "vision/LICENSE": "8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8",
    "vision/NOTICE": "cf26ceb88981e82bc120ab362d25dffae7b68662b506ca8629c4635c607bade3",
    "vision/eyes.task": "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
    "vision/people.tflite": "0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb",
    "vision/vision_bundle.mjs": "1cab95501d85f6ca28ef1f0888c3732e544a1d8f55f1d6b0b04bd096844cba22",
    "vision/vision_wasm_module_internal.js": "046d9379701c7dfe637daa64abfa9a7202b5600ce1ea59a8fed86a57bb7a35e7",
    "vision/vision_wasm_module_internal.wasm": "14066d89e6339d0a5957754adb33f95e2e8b68a1276183d77dc7125e360cf48f",
}
ICONS = {str(s): f"icons/replay-cut-{s}.png" for s in (16, 20, 24, 32, 40, 48, 64, 128)}
FILES = sorted(["background.js", "content.js", "detector.html", "detector.js", "manifest.json",
                "policy.js", "replay.js", "vision-worker.js", "night.js", *PINNED, *ICONS.values()])


def require(ok, problem):
    if not ok:
        raise ValueError(problem)


PREVIOUS = ROOT / "Rollback" / "Faceless version 2 point 3 patch 1 for Chrome.zip"
PREVIOUS_SHA = "2a9857380a929b8242047c7f157631a7992b6dfe8fbd5fd21d9da3eab35ebc07"


def verify(archive, files):
    with zipfile.ZipFile(archive) as z:
        require(z.testzip() is None, "ZIP CRC failed")
        require(sorted(z.namelist()) == FILES, "Unexpected ZIP file list")
        for key, data in files.items():
            require(z.read(key) == data, "ZIP differs from " + key)


def assemble(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for key, data in files.items():
            entry = zipfile.ZipInfo(key, (2026, 12, 20, 0, 0, 0))
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    verify(buf, files)
    return buf.getvalue()


def main():
    require(sys.argv[1:] in ([], ["--check"], ["--release"]), "Use --check or --release")
    manifest = json.loads((EXT / "manifest.json").read_text())
    version = manifest["version"]
    require(manifest.get("icons") == ICONS and manifest["action"].get("default_icon") == ICONS,
            "Check the toolbar and extension icon paths")
    require(manifest["name"] == "Faceless" and manifest["name"] in manifest["action"]["default_title"],
            "Check the extension name and toolbar title")
    name = "Faceless for Chrome.zip"
    target = ROOT / name
    files = {key: (EXT / key).read_bytes() for key in FILES}
    for size, key in ICONS.items():
        png = files[key]
        require(png[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
                and png[16:24] == int(size).to_bytes(4, "big") * 2 and png[24:26] == b"\x08\x06",
                "Expected a square 8-bit RGBA PNG matching its declared size for " + key)
    for key, expected in PINNED.items():
        require(hashlib.sha256(files[key]).hexdigest() == expected, "Hash mismatch in " + key)
    if sys.argv[1:] != ["--check"] and not target.exists():
        data = assemble(files)
        with target.open("xb") as out:
            out.write(data)
    elif sys.argv[1:] == ["--release"]:
        require(not target.is_symlink(), "Refusing to replace a link")
        require(hashlib.sha256(PREVIOUS.read_bytes()).hexdigest() == PREVIOUS_SHA,
                "Missing or changed version 2.3.1 rollback archive")
        require(not PREVIOUS.samefile(target), "Use separate files for current and rollback archives")
        data = assemble(files)
        existing = target.read_bytes()
        if existing != data:
            require(existing == PREVIOUS.read_bytes(), "Preserve the current release before replacing it")
            require(version == "2.3.2", "Review the rollback archive before the next release")
            target.write_bytes(data)
    verify(target, files)
    print(f"{name} version {version} verified {len(FILES)} files, {target.stat().st_size} bytes")
    print("SHA-256", hashlib.sha256(target.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
