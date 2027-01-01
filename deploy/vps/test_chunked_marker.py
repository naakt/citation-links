"""Check the first release probe with a real chunked transfer and no length."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import threading
import unittest


class ChunkedMarker(unittest.TestCase):
    def test_limit_with_marker_in_first_chunk(self):
        for size in (1 << 20, (1 << 20) + 1):
            with self.subTest(size=size):
                paths = []

                class Handler(BaseHTTPRequestHandler):
                    protocol_version = "HTTP/1.1"

                    def log_message(self, *args):
                        pass

                    def do_GET(self):
                        paths.append(self.path)
                        if self.path != "/play/":
                            self.send_error(404)
                            return
                        self.send_response(200)
                        self.send_header("Transfer-Encoding", "chunked")
                        self.end_headers()
                        marker = b'id="menu-play"'
                        for chunk in (marker, b"x" * (size - len(marker))):
                            self.wfile.write(b"%x\r\n" % len(chunk) + chunk + b"\r\n")
                        self.wfile.write(b"0\r\n\r\n")

                with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
                    thread = threading.Thread(target=server.serve_forever)
                    thread.start()
                    try:
                        origin = f"http://127.0.0.1:{server.server_port}"
                        check = Path(__file__).with_name("check.sh")
                        result = subprocess.run(["sh", check, origin], capture_output=True, timeout=20)
                    finally:
                        server.shutdown()
                        thread.join()
                self.assertNotEqual(result.returncode, 0)
                expected = ["/play/"] if size > 1 << 20 else ["/play/", "/play/app.mjs"]
                self.assertEqual(paths, expected)


if __name__ == "__main__":
    unittest.main()
