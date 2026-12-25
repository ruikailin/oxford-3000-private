"""Restore the verified Oxford 3000 v6 archive to a local clone.

Does not authenticate, commit, push, publish, or change repository permissions.
"""
import hashlib
import io
import json
import pathlib
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent
PARTS = [ROOT / "oxford-v6-source.part1", ROOT / "oxford-v6-source.part2"]
SHA256 = "ed04ecf2c783f777d8f892697ce87ee3dfa43c2dbc29ac1f5bf2de0ca467e0c7"
archive = b"".join(part.read_bytes() for part in PARTS)
if hashlib.sha256(archive).hexdigest() != SHA256:
    raise SystemExit("Archive checksum mismatch; no files written.")

with zipfile.ZipFile(io.BytesIO(archive)) as z:
    infos = z.infolist()
    if len(infos) != 12076 or z.testzip() is not None:
        raise SystemExit("Archive validation failed; no files written.")

    destinations = []
    for item in infos:
        relative = pathlib.PurePosixPath(item.filename)
        if relative.is_absolute() or ".." in relative.parts or ".git" in relative.parts or ".github" in relative.parts or "\\" in item.filename or ":" in item.filename:
            raise SystemExit(f"Invalid archive path: {item.filename}")
        # Keep this repository's recovery instructions at README.md.
        if item.filename == "README.md":
            relative = pathlib.PurePosixPath("SITE_README.md")
        dest = ROOT.joinpath(*relative.parts)
        if not dest.resolve().is_relative_to(ROOT) or dest.is_symlink():
            raise SystemExit(f"Unsafe destination: {relative}")
        if dest.exists() and (not dest.is_file() or dest.read_bytes() != z.read(item)):
            raise SystemExit(f"File already exists with different contents: {relative}. No files written.")
        destinations.append((item, dest))

    for item, dest in destinations:
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not dest.exists():
            dest.write_bytes(z.read(item))

entries = json.loads((ROOT / "data/words.json").read_text(encoding="utf-8"))
assert len(entries) == 2980 and all((ROOT / entry["path"]).is_file() for entry in entries)
print("Restored and verified 12,076 files, including all 2,980 individual word pages.")
print("Review the changes locally, then commit and push using GitHub Desktop or Git.")
