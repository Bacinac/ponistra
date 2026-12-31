"""One Intel GPU queue for private previews and the bridge's decoded video."""

import logging
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from time import monotonic_ns, perf_counter

import numpy as np
import openvino as ov
from openvino import opset13 as op
from openvino.frontend import ConversionExtension, FrontEndManager

from effects import Effects

log = logging.getLogger(__name__)
SIDE = 256
SIZE = SIDE * SIDE * 3
MODEL = Path(__file__).with_name("selfie_segmenter.tflite")


def transpose_bias(node):
    # MediaPipe stores transposed-convolution filters as HWOI and images as NHWC.
    image, weights, bias = (node.get_input(i) for i in range(3))
    result = op.convolution_backprop_data(
        op.transpose(image, [0, 3, 1, 2]),
        op.transpose(weights, [3, 0, 1, 2]),
        [2, 2],
        pads_begin=[0, 0],
        pads_end=[0, 0],
        dilations=[1, 1],
    )
    return [op.add(op.transpose(result, [0, 2, 3, 1]), bias).output(0)]


def model():
    frontend = FrontEndManager().load_by_framework("tflite")
    frontend.add_extension(ConversionExtension("Convolution2DTransposeBias", transpose_bias))
    return frontend.convert(frontend.load(str(MODEL)))


def mask(compiled, rgb):
    image = np.frombuffer(rgb, dtype=np.uint8).reshape((1, SIDE, SIDE, 3))
    confidence = compiled([image.astype(np.float32) / 255])[0]
    if confidence.shape != (1, SIDE, SIDE, 1) or not np.isfinite(confidence).all():
        raise ValueError("Invalid segmentation")
    return (np.clip(confidence, 0, 1) * 255).round().astype(np.uint8).tobytes()


class Compute:
    """The busiest compute or render engine of this service, over a rolling interval."""

    def __init__(self):
        self.files = []
        self.previous = {}
        self.last = 0
        self.percent = None
        for path in Path("/proc/self/fdinfo").glob("*"):
            try:
                if "drm-engine-compute:" in path.read_text():
                    self.files.append(path)
            except OSError:
                continue
        self.sample()

    def sample(self):
        now = monotonic_ns()
        if now - self.last < 1_000_000_000:
            return self.percent
        counters = {}
        for path in self.files:
            try:
                fields = dict(
                    line.split(":", 1) for line in path.read_text().splitlines() if ":" in line
                )
            except OSError:
                continue
            for engine in ("drm-engine-render", "drm-engine-compute"):
                value = fields.get(engine, "").split()
                if len(value) == 2 and value[1] == "ns" and value[0].isdigit():
                    key = (fields.get("drm-client-id", str(path)), engine)
                    counters[key] = int(value[0])
        busy = {}
        for key, value in counters.items():
            if key in self.previous:
                busy[key[1]] = busy.get(key[1], 0) + max(0, value - self.previous[key])
        self.percent = (
            min(100, round(100 * max(busy.values()) / (now - self.last))) if busy else None
        )
        self.previous = counters
        self.last = now
        return self.percent


class Video(HTTPServer):
    def __init__(self):
        core = ov.Core()
        self.device = core.get_property("GPU", "FULL_DEVICE_NAME")
        network = model()
        self.effects = Effects(core, network)
        self.compiled = core.compile_model(network, "GPU", {"INFERENCE_PRECISION_HINT": "f32"})
        mask(self.compiled, bytes(SIZE))
        self.compute = Compute()
        log.info("Ready on %s", self.device)
        super().__init__(("", 8080), Frame)


class Frame(BaseHTTPRequestHandler):
    server: Video
    timeout = 2

    def log_request(self, *args):
        pass

    def answer(self, data, elapsed):
        self.send_response(200)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Compute-Ms", f"{elapsed * 1000:.2f}")
        load = self.server.compute.sample()
        if load is not None:
            self.send_header("X-Compute-Percent", str(load))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.answer(self.server.device.encode(), 0)

    def do_POST(self):
        if self.path.startswith("/shape/"):
            return self.shape()
        if self.headers.get("Content-Length") != str(SIZE):
            return self.send_error(400)
        rgb = self.rfile.read(SIZE)
        started = perf_counter()
        try:
            result = mask(self.server.compiled, rgb)
        except (ValueError, RuntimeError):
            log.exception("GPU processing failed")
            return self.send_error(503)
        self.answer(result, perf_counter() - started)

    def shape(self):
        try:
            w, h, mode = self.path.removeprefix("/shape/").split("/")
            width, height = int(w), int(h)
            size = width * height * 3 // 2
            if (
                min(width, height) < 48
                or max(width, height) > 1920
                or (width | height) % 2
                or size > 1920 * 1080 * 3 // 2
                or self.headers.get("Content-Length") != str(size)
            ):
                return self.send_error(400)
            video = self.rfile.read(size)
            if len(video) != size:
                return self.send_error(400)
            started = perf_counter()
            result = self.server.effects.apply(width, height, mode, video)
        except ValueError:
            return self.send_error(400)
        except (RuntimeError, OSError):
            log.exception("GPU processing failed")
            return self.send_error(503)
        self.answer(result, perf_counter() - started)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    Video().serve_forever()
