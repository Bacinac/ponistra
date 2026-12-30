# Records meetings for the backend (S2-5): joins a LiveKit room as a hidden participant and
# writes each participant's sound and picture as they were sent, without decoding them.
FROM golang:1.27.5-trixie@sha256:9e90ede802d84ae4c908cea5ebd9751386bd5c925d94e51c45b38844341e4e50 AS build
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
COPY --from=build /go/pkg/mod/github.com/bluenviron/mediacommon/v2@*/LICENSE /licenses/mediacommon
COPY --from=build /go/pkg/mod/github.com/abema/go-mp4@*/LICENSE /licenses/go-mp4
