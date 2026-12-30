FROM openvino/ubuntu24_runtime:2026.5.1@sha256:10c6bdf111559f1022c50e1cce245e33cda9364433fdddfdb1d7f971425a71b0
WORKDIR /video
COPY frontend/src/assets/models/selfie_segmenter.tflite frontend/src/assets/models/provenance.txt video/camera.py video/check.py ./
ENTRYPOINT ["python3", "-B", "camera.py"]
