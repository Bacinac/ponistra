# Optional Intel camera segmentation

Only the camera service needs an Intel DRM render node. It shares the private
recording network with the backend. No port is published. Start it after the
main stack, with the path and numeric group of the render device on that host.
The record network defaults to ponistra_record. Set RECORD_NETWORK if needed.

```sh
export RENDER_NODE=/dev/dri/renderD128
export RENDER_GROUP=$(stat -c %g "$RENDER_NODE")
docker compose -f video/compose.yaml build
docker compose -f video/compose.yaml run --rm --entrypoint python3 camera -B check.py
docker compose -f video/compose.yaml up -d --wait
```

Set PONISTRA_CAMERA_GPU=1 in the installation environment on this host
and recreate the backend. Leave it unset on hosts without this service.
Stop the camera service before removing the recording network.
After a model or runtime change, repeat the build and synthetic comparison.

The browser opts in separately on each call. Every JPEG contains one unblurred
256 by 256 frame. Django authenticates the request, checks its size, and sends
RGB only to the local service. The browser applies the returned mask to the same
frame. A failed request stops new frames until the participant retries or changes
the setting. The service uses a single OpenVINO GPU queue in FP32.
