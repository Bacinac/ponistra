FROM golang:1.27.5-trixie@sha256:9e90ede802d84ae4c908cea5ebd9751386bd5c925d94e51c45b38844341e4e50 AS backgrounds
WORKDIR /images
COPY backgrounds.go ./
COPY --from=assets /backdrops/*.jpg ./
RUN go run backgrounds.go ./*.jpg

FROM openvino/ubuntu24_runtime:2026.5.1@sha256:10c6bdf111559f1022c50e1cce245e33cda9364433fdddfdb1d7f971425a71b0
WORKDIR /video
COPY --from=backgrounds /images/*.nv12 ./
COPY --from=assets /models/selfie_segmenter.tflite /models/provenance.txt ./
COPY camera.py effects.py check.py ./
ENTRYPOINT ["python3", "-B", "camera.py"]
