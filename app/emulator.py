"""Run Speculos with the HTTP operations used by the browser controller."""
import argparse
import sys

from flask import abort, request, request_started
from speculos.main import main

ORIGINS = {"https://bluehallu.github.io", "http://127.0.0.1:5173", "http://localhost:5173"}
ROUTES = {"/apdu"}
TEST_ROUTES = {"/screenshot", "/button/left", "/button/right", "/button/both"}


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--headless", action="store_true")
    args = parser.parse_args()
    routes = ROUTES | TEST_ROUTES if args.headless else ROUTES

    # Speculos uses Flask and allows all origins by default. Filter before dispatch.
    @request_started.connect
    def authorize(sender, **kwargs):
        if request.host != "127.0.0.1:5178" or request.headers.get("Origin") not in ORIGINS:
            abort(403)
        if request.path not in routes:
            abort(404)
        if request.method == "OPTIONS":
            return
        if request.path == "/screenshot":
            if request.method != "GET":
                abort(405)
            return
        if request.method != "POST" or not request.is_json:
            abort(415)
        if request.content_length is None or request.content_length > 1024:
            abort(413)

    display = ["--display", "headless"] if args.headless else ["--display", "qt", "--zoom", "4"]
    sys.argv = ["speculos", "--model", "nanosp", *display,
                "--api-port", "5178", "--apdu-port", "0", "build/nanos2/bin/app.elf"]
    return main()


if __name__ == "__main__":
    sys.exit(run())
