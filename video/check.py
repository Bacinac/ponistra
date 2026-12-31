"""Synthetic head and shoulders, compared with FP32 CPU output on the same host."""

from time import perf_counter

import numpy as np
import openvino as ov

from camera import SIDE, mask, model

y, x = np.indices((SIDE, SIDE))
image = np.full((SIDE, SIDE, 3), 195, dtype=np.uint8)
image[((x - 128) / 53) ** 2 + ((y - 98) / 74) ** 2 < 1] = [218, 172, 125]
image[((x - 128) / 114) ** 2 + ((y - 265) / 97) ** 2 < 1] = [43, 61, 150]
for eye in [108, 148]:
    image[(x - eye) ** 2 + (y - 94) ** 2 < 36] = 45
image[136:141, 111:145] = [145, 66, 55]
core = ov.Core()
network = model()
frames = [image.tobytes(), np.flip(image, axis=0).tobytes(), bytes(image.size)]
reference = []
for device in ["CPU", "GPU"]:
    compiled = core.compile_model(network, device, {"INFERENCE_PRECISION_HINT": "f32"})
    mask(compiled, frames[0])
    started = perf_counter()
    results = [np.frombuffer(mask(compiled, frame), np.uint8) for frame in frames * 5]
    print(
        core.get_property(device, "FULL_DEVICE_NAME"),
        (perf_counter() - started) * 1000 / len(results),
        "ms",
        [a.max() for a in results[:3]],
    )
    if device == "GPU":
        errors = np.abs(np.array(results, dtype=float) - reference)
        print("Difference in 8-bit masks, mean and max", errors.mean(), errors.max())
        assert errors.mean() < 1 and errors.max() < 16
    reference = np.array(results)
    assert results[0].max() > 0 and not results[2].any()


def check_effects():
    from effects import graph

    height, width = 180, 320
    source = np.full(height * width * 3 // 2, 128, np.uint8)
    source[: height * width] = np.tile([60, 170], height * width // 2)
    for mode in ("none", "soft", "strong", "image"):
        pipeline = graph(model(), height, width, mode, True, True)
        args = [source]
        if mode == "image":
            args.append(np.full(1920 * 1080 * 3 // 2, 79, np.uint8))
        actual = core.compile_model(pipeline, "GPU")(args)[0]
        expected = core.compile_model(pipeline, "CPU")(args)[0]
        assert actual.shape == source.shape
        assert np.mean(np.abs(actual.astype(float) - expected)) < 3
        assert not np.array_equal(actual, source)


check_effects()
