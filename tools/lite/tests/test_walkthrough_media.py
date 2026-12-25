from pathlib import Path
from unittest.mock import patch
import tempfile
import unittest
import sys
import shutil

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from walkthrough_media import verify_media, MEDIA_NAMES
from validate_pages import validate
from repo_guard import validate as validate_tracked

class WalkthroughMediaTests(unittest.TestCase):
    def test_exact_media_allowlist_and_stream_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'walkthrough.mp4').write_bytes(b'\x00\x00\x00\x18ftypisom'+b'\x00'*256)
            (root/'walkthrough-preview.gif').write_bytes(b'GIF89a'+b'\x00'*256)
            def probe(path):
                return {"format":{"duration":"54"},"streams":[{"codec_type":"video",
                    "codec_name":"h264" if path.suffix==".mp4" else "gif","width":960,"height":756}]}
            with patch('walkthrough_media.probe', side_effect=probe):
                verify_media(root)
                (root/'unexpected.txt').write_text('not part of the artifact')
                with self.assertRaises(ValueError): verify_media(root)
                (root/'unexpected.txt').unlink()
                (root/'walkthrough.mp4').write_bytes(b'wrong signature'+b'\x00'*256)
                with self.assertRaises(ValueError): verify_media(root)
            # The text-only source repository still rejects binary media.
            self.assertFalse(validate_tracked(MEDIA_NAMES,root=root))

    def test_generated_media_requires_explicit_deployment_mode(self):
        public=Path(__file__).resolve().parents[3]/'public-dashboard'
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/'public-dashboard'
            shutil.copytree(public,root)
            (root/'walkthrough.mp4').write_bytes(b'\x00\x00\x00\x18ftypisom'+b'\x00'*256)
            with self.assertRaises(ValueError): validate(root)
            # Missing GIF is rejected even in deployment mode.
            with self.assertRaises(ValueError): validate(root,generated_walkthrough=True)

if __name__=='__main__': unittest.main()
