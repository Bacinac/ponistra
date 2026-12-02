# Records meetings for the backend (S2-5): joins a LiveKit room as a hidden participant and
# writes each participant's sound and picture as they were sent, without decoding them.
FROM golang:1.27.4-trixie@sha256:0265811751813d84b20ece57dc7af6c2f9832595c5e8dc3d138f05aca9f9bf28 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN go vet ./... && go test ./...
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /recorder . \
    && mkdir -m 700 /recordings

FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=build /recorder /recorder
COPY --from=build --chown=nonroot:nonroot /recordings /recordings
EXPOSE 8080
ENTRYPOINT ["/recorder"]
