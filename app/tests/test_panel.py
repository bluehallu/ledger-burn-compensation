"""Drive the SDK binary through the real Speculos REST API."""
import io
import json
import subprocess
import sys
import time
import unittest
from http.client import RemoteDisconnected
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from PIL import Image


class Panel(unittest.TestCase):
    def setUp(self):
        self.base = "http://127.0.0.1:5178"
        self.proc = subprocess.Popen([sys.executable, "emulator.py", "--headless"])
        self.addCleanup(self.shutdown)
        for _ in range(100):
            if self.proc.poll() is not None:
                raise RuntimeError(f"Speculos exited with {self.proc.returncode}")
            try:
                if any(self.screen()):
                    return
            except URLError:
                pass
            time.sleep(.1)
        raise RuntimeError("Speculos did not start")

    def shutdown(self):
        if self.proc.poll() is None:
            self.proc.terminate()
            self.proc.wait(timeout=5)

    def request(self, path, body=None, origin="https://bluehallu.github.io"):
        req = Request(self.base+path, None if body is None else json.dumps(body).encode(),
                      {"Origin":origin, "Content-Type":"application/json"})
        with urlopen(req, timeout=4) as res:
            return res.read()

    def send(self, msg, sw="9000"):
        data = json.loads(self.request("/apdu", {"data":msg,"tick_timeout":20}))["data"]
        self.assertEqual(data[-4:], sw)
        return bytes.fromhex(data[:-4])

    def command(self, ins, arg=0, data=b"", sw="9000"):
        return self.send((bytes([225,ins,arg,0,len(data)]) + data).hex(), sw)

    def status(self):
        return self.command(7)

    def button(self, which):
        self.request("/button/"+which, {"action":"press-and-release"})

    def screen(self):
        image = Image.open(io.BytesIO(self.request("/screenshot"))).convert("L")
        self.assertEqual(image.size,(128,64))
        return image.point(lambda x: 255 if x else 0).tobytes()

    def upload(self, mask):
        for index in range(8):
            self.command(4, index, mask[128*index:128*(index+1)])
        self.assertEqual(self.status(), b"\x01")

    def test_identity_and_rejections(self):
        self.assertEqual(self.command(1), b"PNL\x03\x80\x40\0\x05\0\x1b")
        # There are no host commands to start, time, navigate or stop the display.
        for data, sw in [("e1","6e03"), ("e101000001","6e03"), ("e104000100","6700"),
                         ("e101010000","6b00"), ("e107010000","6b00"),
                         ("ee01000000","6e00"), ("e1ff000000","6d00")]:
            self.send(data, sw)
        for ins in (2, 3, 5, 6, 8):
            self.command(ins, sw="6d00")

    def test_controller_access(self):
        for path, body, origin, code in [
            ("/apdu", {"data": "e101000000"}, "https://example.com", 403),
            ("/automation", {}, "https://bluehallu.github.io", 404),
            ("/apdu", {"data": "aa" * 1024}, "http://localhost:5173", 413),
        ]:
            with self.subTest(path=path, origin=origin):
                with self.assertRaises(HTTPError) as ctx:
                    self.request(path, body, origin)
                self.assertEqual(ctx.exception.code, code)

    def test_invalid_uploads(self):
        initial = self.screen()
        for index, size, sw in [(0,127,"6700"), (1,128,"6b00"), (8,128,"6b00")]:
            self.command(4, index, bytes(size), sw)
        self.command(4,0,b"\xff"*128)
        self.command(4,1,bytes(127),"6700")
        self.command(4,1,bytes(128),"6b00")
        for i in range(7):
            self.command(4,i,bytes(128))
        self.command(4,7,bytes(128),"6b00")
        self.assertEqual(self.screen(), initial)

    def test_approval_requires_a_new_press(self):
        self.request("/button/both", {"action": "press"})
        self.upload(b"\x01" * 1024)
        self.request("/button/both", {"action": "release"})
        self.assertEqual(self.status(), b"\x01")
        self.button("left")
        self.assertEqual(self.status(), b"\x03")

    def test_local_navigation_and_updates(self):
        initial = self.screen()
        self.assertTrue(any(initial))
        self.button("left")
        orientation = self.screen()
        self.assertTrue(any(orientation[:2048]))
        self.assertTrue(any(orientation[-2048:]))
        self.assertFalse(any(orientation[2048:-2048]))
        self.button("left")
        white = b"\xff"*8192
        self.assertEqual(self.screen(), white)
        self.button("left")
        self.assertEqual(self.screen(), initial)
        self.button("right")
        self.assertEqual(self.screen(), white)
        self.button("left")

        mask = bytes(range(256))*4
        pixels = bytes(255*((b>>i)&1) for b in mask for i in range(8))
        self.upload(mask)
        self.command(4,0,bytes(128),"6985")
        self.button("both")
        self.assertEqual(self.status(), b"\x02")
        help_page = self.screen()
        self.assertNotEqual(initial, help_page)
        pages = [pixels, bytes(255-x for x in pixels), white, orientation, help_page]
        for expected in pages:
            self.button("right")
            self.assertEqual(self.screen(), expected)
        for expected in [orientation, white, pages[1], pixels, help_page]:
            self.button("left")
            self.assertEqual(self.screen(), expected)

        # Neither an incomplete transfer nor a rejected update changes the stored bitmap.
        replacement = b"\x01"*1024
        self.command(4,0,replacement[:128])
        self.command(4,2,replacement[256:384],"6b00")
        for cancel in ("left", "right"):
            self.upload(replacement)
            self.button(cancel)
            self.assertEqual(self.status(), b"\x03")
            self.button("right")
            self.assertEqual(self.screen(), pixels)
            self.button("left")

        self.upload(replacement)
        self.button("both")
        self.assertEqual(self.status(), b"\x02")
        self.button("right")
        expected = bytes([255]+[0]*7)*1024
        self.assertEqual(self.screen(), expected)
        # The upload prompt expires, but the selected screen survives the same interval.
        time.sleep(22)
        self.assertEqual(self.screen(), expected)
        self.upload(mask)
        self.request("/button/right", {"action": "press"})
        deadline = time.monotonic()+26
        while self.status()==b"\x01" and time.monotonic()<deadline:
            time.sleep(.5)
        self.assertEqual(self.status(), b"\x03")
        self.request("/button/right", {"action": "release"})
        self.assertEqual(self.status(), b"\x03")
        self.assertEqual(self.screen(), help_page)
        self.button("right")
        self.assertEqual(self.screen(), expected)
        # On exit Speculos can close its HTTP server before sending the button reply.
        try:
            self.button("both")
        except RemoteDisconnected:
            pass
        self.assertEqual(self.proc.wait(timeout=5), 0)
