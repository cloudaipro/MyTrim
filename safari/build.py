"""Package MyTrim for Safari, optionally generating Apple's Xcode project."""

import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

SOURCE = Path(__file__).resolve().parents[1] / "extension"


def build(output, xcode, bundle_id):
    manifest = json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))
    manifest.pop("minimum_chrome_version")
    # Use Safari's nonpersistent background page for the shared ES module.
    background = manifest["background"]
    background["scripts"] = [background.pop("service_worker")]
    background["persistent"] = False
    name = f"MyTrim-Safari-{manifest['version']}"
    output.mkdir(parents=True, exist_ok=True)
    archive = output / (name + ".zip")
    with TemporaryDirectory(dir=output) as temp:
        resources = Path(temp) / "Resources"
        resources.mkdir()
        with ZipFile(Path(temp) / archive.name, "w", ZIP_DEFLATED) as package:
            package.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
            for path in sorted(SOURCE.iterdir()):
                if path.suffix in {".css", ".js", ".html", ".png"}:
                    package.write(path, path.name)
        (Path(temp) / archive.name).replace(archive)
        print(archive, flush=True)

        if xcode:
            with ZipFile(archive) as package:
                package.extractall(resources)
            subprocess.run([
                "xcrun", "safari-web-extension-packager", str(resources),
                "--app-name", "MyTrim", "--bundle-identifier", bundle_id,
                "--project-location", str(output), "--swift", "--copy-resources",
                "--no-prompt", "--no-open",
            ], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "build")
    parser.add_argument("--xcode", action="store_true", help="Generate macOS and iOS targets on a Mac")
    parser.add_argument("--bundle-id", default="com.cloudaipro.MyTrim")
    args = parser.parse_args()
    build(args.output.resolve(), args.xcode, args.bundle_id)
