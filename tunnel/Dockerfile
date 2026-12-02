# The VPN tunnels (D54): WireGuard in user space and SoftEther's client, offered to the backend
# as one SOCKS5 port.
FROM golang:1.27.4-trixie@sha256:0265811751813d84b20ece57dc7af6c2f9832595c5e8dc3d138f05aca9f9bf28 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN go vet ./... && go test ./...
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tunnel .

# SoftEther VPN (Apache 2.0) from its source, its console against BSD libedit rather than GNU
# readline; with OpenSSL 3.5 it leaves liboqs out by itself.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS softether
ARG SOFTETHER=5.2.5190
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git cmake make gcc g++ pkgconf \
       libssl-dev libsodium-dev zlib1g-dev libncurses-dev libeditreadline-dev \
    && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch "$SOFTETHER" https://github.com/SoftEtherVPN/SoftEtherVPN.git /softether \
    && cd /softether \
    && git submodule update --init --depth 1 src/libhamcore src/Mayaqua/3rdparty/cpu_features \
       3rdparty/tinydir 3rdparty/BLAKE2
WORKDIR /softether/build
RUN cmake .. -DCMAKE_BUILD_TYPE=Release -DSE_PIDDIR=/run/softether -DSE_DBDIR=/run/softether \
       -DSE_LOGDIR=/run/softether/log \
    && make -j"$(nproc)" vpnclient vpncmd vpnserver hamcore-archive-build \
    && mkdir /opt/softether \
    && cp vpnclient vpncmd hamcore.se2 libcedar.so libmayaqua.so /opt/softether/

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libssl3t64 libsodium23 zlib1g \
       libedit2 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=softether /opt/softether /opt/softether
COPY --from=build /tunnel /tunnel
ENV LD_LIBRARY_PATH=/opt/softether
EXPOSE 8090 1080
ENTRYPOINT ["/tunnel"]
