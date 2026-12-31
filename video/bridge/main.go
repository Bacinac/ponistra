package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"sync"
	"time"

	"github.com/livekit/protocol/livekit"
	sdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/webrtc/v4"
)

type admission struct{ URL, Input, Output string }
type meeting struct {
	context.Context
	stop     context.CancelFunc
	ready    chan struct{}
	err      error
	audience *sdk.Room
	lock     sync.Mutex
	feeds    map[string]*source
}

var rooms sync.Map
var uuid = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

func join(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("room")
	var keys admission
	if !uuid.MatchString(id) || json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&keys) != nil || keys.URL == "" || keys.Input == "" || keys.Output == "" {
		http.Error(w, "invalid room", 400)
		return
	}
	ctx, stop := context.WithCancel(context.Background())
	m := &meeting{Context: ctx, stop: stop, ready: make(chan struct{}), feeds: make(map[string]*source)}
	value, exists := rooms.LoadOrStore(id, m)
	if exists {
		stop()
		m = value.(*meeting)
	} else {
		go func() {
			defer rooms.CompareAndDelete(id, m)
			defer m.stop()
			if err := m.run(keys); err != nil {
				slog.Error("video bridge stopped", "error", err)
			}
		}()
	}
	select {
	case <-m.ready:
		if m.err != nil || m.Err() != nil {
			http.Error(w, "video unavailable", 503)
			return
		}
		w.WriteHeader(204)
	case <-r.Context().Done():
	}
}

func (m *meeting) run(keys admission) error {
	output := sdk.NewRoomCallback()
	output.OnDisconnected = m.stop
	m.audience, m.err = sdk.ConnectToRoomWithToken(keys.URL, keys.Output, output, sdk.WithAutoSubscribe(false))
	if m.err != nil {
		close(m.ready)
		return m.err
	}
	defer m.audience.Disconnect()
	input := sdk.NewRoomCallback()
	input.OnDisconnected = m.stop
	input.OnTrackSubscribed = func(track *webrtc.TrackRemote, pub *sdk.RemoteTrackPublication, person *sdk.RemoteParticipant) {
		if pub.Source() != livekit.TrackSource_CAMERA {
			return
		}
		go m.receive(track, pub, person)
	}
	cameras, err := sdk.ConnectToRoomWithToken(keys.URL, keys.Input, input, sdk.WithAutoSubscribe(true))
	m.err = err
	close(m.ready)
	if err != nil {
		return err
	}
	defer cameras.Disconnect()
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	empty := time.Now()
	go m.gallery()
	for {
		select {
		case <-m.Done():
			return nil
		case now := <-ticker.C:
			if len(m.audience.GetRemoteParticipants()) > 0 {
				empty = now
			}
			if now.Sub(empty) > 20*time.Second {
				return nil
			}
		}
	}
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "health" {
		result, err := http.Get("http://127.0.0.1:8081/health")
		if err != nil || result.StatusCode != 204 {
			os.Exit(1)
		}
		result.Body.Close()
		return
	}
	if err := probe(); err != nil {
		slog.Error("hardware test failed", "error", err)
		os.Exit(1)
	}
	if len(os.Args) > 1 && os.Args[1] == "check" {
		fmt.Println("Intel AVC encode, decode and scale passed")
		return
	}
	http.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })
	http.HandleFunc("POST /rooms/{room}", join)
	server := &http.Server{Addr: ":8081", ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 15 * time.Second}
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		slog.Error("bridge server stopped", "error", err)
		os.Exit(1)
	}
}
