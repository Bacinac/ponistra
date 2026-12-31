FROM golang:1.27.5-trixie@sha256:9e90ede802d84ae4c908cea5ebd9751386bd5c925d94e51c45b38844341e4e50 AS tools
WORKDIR /src
COPY --from=recorder /go.mod /go.sum ./
RUN go mod download
# hadolint ignore=DL3008
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends libvpl-dev libva-dev && rm -rf /var/lib/apt/lists/*

FROM tools AS build
COPY . ./
RUN go vet ./... && go test ./... && go build -trimpath -o /bridge .

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
# hadolint ignore=DL3008
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends libvpl2 libmfx-gen1.2 libva-drm2 intel-media-va-driver && rm -rf /var/lib/apt/lists/*
COPY --from=build /bridge /bridge
USER 1001
ENTRYPOINT ["/bridge"]
