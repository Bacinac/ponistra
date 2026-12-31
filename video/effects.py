"""One OpenVINO graph from decoded NV12 to encoder-ready NV12, with no CPU fallback."""

from functools import lru_cache
from pathlib import Path

import numpy as np
import openvino as ov
from openvino import opset13 as op

BACKGROUNDS = {"petrol", "evening", "paper", "sage"}
MODES = BACKGROUNDS | {"none", "soft", "strong"}


def resized(image, height, width):
    return op.interpolate(image, [height, width], "linear_onnx", "sizes", axes=[2, 3])


def float32(value):
    return op.convert(value, "f32")


def grid(height, width):
    y, x = np.mgrid[-1 : 1 : complex(height), -1 : 1 : complex(width)]
    return np.stack([x, y], axis=-1)[None].astype(np.float32)


def planes(packed, h, w):
    y, uv = op.variadic_split(packed, np.int64(0), [h * w, h * w // 2]).outputs()
    return (
        float32(op.reshape(y, [1, 1, h, w], False)),
        float32(op.transpose(op.reshape(uv, [1, h // 2, w // 2, 2], False), [0, 3, 1, 2])),
    )


def scalar(x):
    return op.constant(np.float32(x))


def graph(network, h, w, effect, light, framing):
    source = op.parameter([h * w * 3 // 2], np.uint8)
    inputs = [source]
    y, uv = planes(source, h, w)
    luma = (resized(y, 256, 256) - scalar(16)) / scalar(219)
    if light:
        gain = op.clamp(scalar(0.47) / (op.reduce_mean(luma, [2, 3], True) + scalar(0.01)), 1, 1.5)
        y = op.clamp((y - scalar(16)) * gain + scalar(16), 16, 235)
    if effect != "none" or framing:
        chroma = (resized(uv, 256, 256) - scalar(128)) / scalar(224)
        u, v = op.split(chroma, np.int64(1), 2).outputs()
        rgb = op.concat(
            [
                luma + op.multiply(v, scalar(1.402)),
                luma - op.multiply(u, scalar(0.344136)) - op.multiply(v, scalar(0.714136)),
                luma + op.multiply(u, scalar(1.772)),
            ],
            1,
        )
        frame = op.transpose(op.clamp(rgb, 0, 1), [0, 2, 3, 1])
        segment = network.clone()
        segment.get_parameters()[0].output(0).replace(frame.output(0))
        confidence = op.transpose(segment.get_results()[0].input_value(0), [0, 3, 1, 2])
        alpha = op.clamp((confidence - scalar(0.2)) / scalar(0.6), 0, 1)
    if framing:
        weight = op.transpose(alpha, [0, 2, 3, 1])
        center = op.reduce_sum(weight * op.constant(grid(256, 256)), [1, 2], True) / (
            op.reduce_sum(weight, [1, 2], True) + scalar(1)
        )
        offset = op.clamp(center * scalar(0.35), -0.15, 0.15)
    if effect == "image":
        backdrop = op.parameter([1920 * 1080 * 3 // 2], np.uint8)
        inputs.append(backdrop)
        background = planes(backdrop, 1080, 1920)
    result = []
    for i, original in enumerate([y, uv]):
        height, width = h >> i, w >> i
        layer = original
        if effect != "none":
            if effect == "image":
                behind = resized(background[i], height, width)
            else:
                stride = (8 if effect == "soft" else 24) >> i
                step = [stride, stride]
                reduced = op.avg_pool(original, step, [0, 0], [0, 0], step, True, "ceil")
                blurred = op.avg_pool(reduced, [1, 1], [1, 1], [1, 1], [3, 3], True)
                behind = resized(blurred, height, width)
            layer = behind + resized(alpha, height, width) * (original - behind)
        if framing:
            layer = op.grid_sample(
                layer,
                op.constant(grid(height, width) * np.float32(0.85)) + offset,
                {"align_corners": True, "mode": "bilinear", "padding_mode": "border"},
            )
        packed = op.transpose(layer, [0, 2, 3, 1]) if i else layer
        result.append(op.reshape(op.convert(op.clamp(packed, 0, 255), "u8"), [-1], False))
    return ov.Model([op.concat(result, 0)], inputs)


class Effects:
    def __init__(self, core, network):
        self.core = core
        self.network = network
        self.compiled = lru_cache(maxsize=6)(self._compile)

    def _compile(self, height, width, effect, light, framing):
        return self.core.compile_model(
            graph(self.network, height, width, effect, light, framing), "GPU"
        )

    @staticmethod
    @lru_cache(maxsize=4)
    def backdrop(name):
        return np.fromfile(Path(__file__).with_name(name + ".nv12"), dtype=np.uint8)

    def apply(self, width, height, mode, frame):
        effect, light, framing = mode.split("-")
        if effect not in MODES or light not in {"0", "1"} or framing not in {"0", "1"}:
            raise ValueError("Invalid effect")
        inputs = [np.frombuffer(frame, dtype=np.uint8)]
        if effect in BACKGROUNDS:
            inputs.append(self.backdrop(effect))
            effect = "image"
        compiled = self.compiled(height, width, effect, light == "1", framing == "1")
        return compiled(inputs)[0].tobytes()
