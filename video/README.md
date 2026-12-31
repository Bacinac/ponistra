# Optional Intel video processing

The camera and bridge services use the same Intel DRM render node and the private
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
Stop both services before removing the recording network.
After a model or runtime change, repeat the build and synthetic comparison.

The bridge runs a synthetic H.264 encode, decode and resize on the selected
device before it listens. Run `docker compose -f video/compose.yaml run --rm
--no-deps bridge check` to probe only the codec. A missing hardware implementation
fails startup. For installations without the Intel services leave
PONISTRA_CAMERA_GPU unset. Deploy both services with the matching backend and
browser, between calls.

The camera preview can request a mask for a 256 × 256 JPEG with per-call
permission. In the call each browser publishes a single H.264 camera in a
separate LiveKit room with a publish-only key. Only the bridge has a subscription
key for this room. With permission it processes the decoded NV12 picture in
OpenVINO. Without permission, and with a custom background, selected effects run
in the browser before publication. No video or masks are stored by the bridge.

Intel oneVPL decodes, scales and encodes video. The bridge places resized tiles
into a shared NV12 frame and publishes a 15 fps gallery from three cameras,
plus the processed individual cameras, with simulcast layers. The speaker and
gallery are subscribed independently. Audio and screen sharing remain in the
meeting room. The recorder takes only individual tracks from that room.
