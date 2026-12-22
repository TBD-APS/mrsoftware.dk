import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import zipfile

from verify_artifact import ARCHIVE, LIMITS, RECEIPT, verify


class ImageReceiptTests(unittest.TestCase):
    revision = "a" * 40
    image_id = "sha256:" + "f" * 64
    image = b"synthetic reviewed image"

    def bundle(self, root, overrides=None, compression=zipfile.ZIP_DEFLATED, archive_name=ARCHIVE):
        receipt = json.dumps({
            "revision": self.revision, "platform": "linux/amd64", "imageId": self.image_id,
        }).encode()
        files = {archive_name: self.image, RECEIPT: receipt}
        files["SHA256SUMS"] = "".join(
            f"{hashlib.sha256(data).hexdigest()}  {name}\n" for name, data in files.items()
        ).encode()
        files.update(overrides or {})
        bundle = root / "github-artifact.zip"
        with zipfile.ZipFile(bundle, "w", compresslevel=6, compression=compression) as archive:
            for name, data in files.items():
                archive.writestr(name, data)
        return bundle, "sha256:" + hashlib.sha256(bundle.read_bytes()).hexdigest()

    def test_exact_receipt_verifies_and_only_image_is_extracted(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            out = root / "out"
            self.assertEqual(self.image_id, verify(*self.bundle(root), self.revision, out))
            self.assertEqual([ARCHIVE], [file.name for file in out.iterdir()])
            self.assertEqual(self.image, (out / ARCHIVE).read_bytes())

    def test_both_small_metadata_files_are_bounded(self):
        for name in (RECEIPT, "SHA256SUMS"):
            with self.subTest(name=name), TemporaryDirectory() as temp:
                root = Path(temp)
                out = root / "out"
                with self.assertRaisesRegex(ValueError, "Unexpected archive entry size"):
                    verify(*self.bundle(root, {name: b"x" * (LIMITS[name] + 1)}), self.revision, out)
                self.assertFalse(out.exists())

    def test_unsupported_archive_compression_is_refused(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            out = root / "out"
            with self.assertRaisesRegex(ValueError, "Unexpected archive entry size or type"):
                verify(*self.bundle(root, compression=zipfile.ZIP_BZIP2), self.revision, out)
            self.assertFalse(out.exists())

    def test_metadata_must_match_checksum_and_exact_revision(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            out = root / "out"
            with self.assertRaisesRegex(ValueError, "Receipt checksum mismatch"):
                verify(*self.bundle(root, {RECEIPT: b"{}"}), self.revision, out)
            with self.assertRaisesRegex(ValueError, "reviewed Linux AMD64 build"):
                verify(*self.bundle(root), "b" * 40, out)
            self.assertFalse(out.exists())

    def test_invalid_image_does_not_leave_partial_extraction(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            out = root / "out"
            with self.assertRaisesRegex(ValueError, "Image checksum mismatch"):
                verify(*self.bundle(root, {ARCHIVE: b"another image"}), self.revision, out)
            self.assertFalse(out.exists())

    def test_room_image_verifies_only_under_its_own_name(self):
        room = "the-room-cms-browser.tar.gz"
        with TemporaryDirectory() as temp:
            root = Path(temp)
            out = root / "out"
            bundle = self.bundle(root, archive_name=room)
            self.assertEqual(self.image_id, verify(*bundle, self.revision, out, "the-room-cms-browser"))
            self.assertEqual([room], [file.name for file in out.iterdir()])
            # The MR Software editor never accepts a Room archive, and no other name is accepted.
            with self.assertRaisesRegex(ValueError, "Expected exactly the image, receipt and checksums"):
                verify(*bundle, self.revision, root / "editor")
            with self.assertRaisesRegex(ValueError, "Unknown CMS browser image"):
                verify(*bundle, self.revision, root / "other", "platform-cms")
            self.assertFalse((root / "editor").exists() or (root / "other").exists())
