#!/usr/bin/env python3
"""Verify the GitHub archive and image receipt without executing its contents."""
from contextlib import suppress
import hashlib
import io
import json
from pathlib import Path
import re
import stat
import sys
import zipfile
import zlib

ARCHIVE = "platform-cms-browser.tar.gz"
RECEIPT = "receipt.json"
LIMITS = {ARCHIVE: 250 * 1024**2, RECEIPT: 4096, "SHA256SUMS": 4096}
# Separate bound for ZIP framing and recompression of the already compressed image.
MAX_BUNDLE_BYTES = 251 * 1024**2


def sha256_file(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def copy_exact(source, target, size):
    remaining = size
    while remaining:
        chunk = source.read(min(1024**2, remaining))
        if not chunk or len(chunk) > remaining:
            raise ValueError("Image archive size mismatch")
        target.write(chunk)
        remaining -= len(chunk)
    if source.read(1):
        raise ValueError("Image archive size mismatch")


def read_small_entry(archive, name):
    info = archive.getinfo(name)
    limit = LIMITS[name]
    if not 0 < info.file_size <= limit:
        raise ValueError("Unexpected archive entry size")
    with archive.open(info) as source:
        payload = source.read(limit + 1)
    if len(payload) != info.file_size or len(payload) > limit:
        raise ValueError("Unexpected archive entry size")
    return payload


def verify(bundle, digest, revision, dest):
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("Invalid source revision")
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", digest):
        raise ValueError("Invalid GitHub artifact digest")
    # Hash and parse the same bounded snapshot; do not reopen the input path.
    with bundle.open("rb") as stream:
        snapshot = stream.read(MAX_BUNDLE_BYTES + 1)
    if not 0 < len(snapshot) <= MAX_BUNDLE_BYTES:
        raise ValueError("GitHub artifact size out of bounds")
    if digest != f"sha256:{hashlib.sha256(snapshot).hexdigest()}":
        raise ValueError("GitHub archive digest mismatch")

    with io.BytesIO(snapshot) as verified, zipfile.ZipFile(verified) as archive:
        entries = archive.infolist()
        if sorted(info.filename for info in entries) != sorted(LIMITS):
            raise ValueError("Expected exactly the image, receipt and checksums")
        for info in entries:
            if (
                info.is_dir()
                or stat.S_ISLNK(info.external_attr >> 16)
                or info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                or not 0 < info.file_size <= LIMITS[info.filename]
            ):
                raise ValueError("Unexpected archive entry size or type")
        expected = {}
        for line in read_small_entry(archive, "SHA256SUMS").decode("ascii").splitlines():
            match = re.fullmatch(r"([a-f0-9]{64})  (platform-cms-browser[.]tar[.]gz|receipt[.]json)", line)
            if not match or match[2] in expected:
                raise ValueError("Invalid image checksum list")
            expected[match[2]] = match[1]
        if set(expected) != {ARCHIVE, RECEIPT}:
            raise ValueError("Missing image checksums")
        receipt_bytes = read_small_entry(archive, RECEIPT)
        if hashlib.sha256(receipt_bytes).hexdigest() != expected[RECEIPT]:
            raise ValueError("Receipt checksum mismatch")
        receipt = json.loads(receipt_bytes)
        if (
            not isinstance(receipt, dict)
            or set(receipt) != {"revision", "platform", "imageId"}
            or receipt["revision"] != revision
            or receipt["platform"] != "linux/amd64"
            or not isinstance(receipt["imageId"], str)
            or not re.fullmatch(r"sha256:[a-f0-9]{64}", receipt["imageId"])
        ):
            raise ValueError("Image receipt does not match the reviewed Linux AMD64 build")

        dest.mkdir(mode=0o700, exist_ok=False)
        image = dest / ARCHIVE
        staged = dest / (ARCHIVE + ".part")
        try:
            with archive.open(ARCHIVE) as source, staged.open("xb") as target:
                copy_exact(source, target, archive.getinfo(ARCHIVE).file_size)
            if sha256_file(staged) != expected[ARCHIVE]:
                raise ValueError("Image checksum mismatch")
            staged.replace(image)
        except BaseException:
            # Each cleanup is best effort; never replace the original verification error.
            # Remove only the staging file and empty directory created by this call.
            with suppress(OSError):
                staged.unlink(missing_ok=True)
            with suppress(OSError):
                dest.rmdir()
            raise
    return receipt["imageId"]


def main(argv):
    try:
        if len(argv) != 5:
            raise ValueError("Pass ZIP, artifact digest, source revision and output directory")
        print(verify(Path(argv[1]), argv[2], argv[3], Path(argv[4])))
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, zlib.error) as exc:
        sys.exit(f"CMS image denied: {exc}")


if __name__ == "__main__":
    main(sys.argv)
