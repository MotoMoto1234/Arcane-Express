import argparse
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED


root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "module.json").read_text(encoding="utf-8"))
package = manifest["id"]
files = [Path("module.json"), Path("LICENSE")]
for folder in ("scripts", "styles"):
    files.extend(sorted(p.relative_to(root) for p in (root / folder).rglob("*") if p.is_file()))

parser = argparse.ArgumentParser(description="Build a Foundry V13 ZIP and optionally refresh the local test module.")
parser.add_argument("--install-test", action="store_true")
args = parser.parse_args()

dist = root / "dist"
dist.mkdir(exist_ok=True)
archive = dist / f"{package}-v{manifest['version']}.zip"
with ZipFile(archive, "w", compression=ZIP_DEFLATED) as bundle:
    for file in files:
        bundle.write(root / file, file.as_posix())
with ZipFile(archive) as bundle:
    if bundle.testzip() or set(bundle.namelist()) != {file.as_posix() for file in files}:
        raise RuntimeError("Archive verification failed")
    for file in files:
        if bundle.read(file.as_posix()) != (root / file).read_bytes():
            raise RuntimeError(f"Archive mismatch for {file}")
print(f"Verified {archive}")

if args.install_test:
    if root.name != "arcane-express" or package != root.name or root.parent.name != "Modules":
        raise RuntimeError("Expected the Arcane Express workspace layout")
    test = root.parents[1] / "Foundry Test"
    release = json.loads((test / "App/resources/app/package.json").read_text(encoding="utf-8"))["release"]
    if (release["generation"], release["build"]) != (13, 351):
        raise RuntimeError("Expected Foundry 13.351")
    target = test / "Data/modules" / package
    if target.is_symlink() or target.is_junction():
        raise RuntimeError("Expected a regular module directory")
    target.mkdir(exist_ok=True)
    for file in files:
        output = target / file
        if output.parent.is_symlink() or output.parent.is_junction() or output.is_symlink():
            raise RuntimeError(f"Unexpected link at {output}")
        output.parent.mkdir(exist_ok=True)
        output.write_bytes((root / file).read_bytes())
        if output.read_bytes() != (root / file).read_bytes():
            raise RuntimeError(f"Install mismatch for {file}")
    print(f"Verified {target}")
