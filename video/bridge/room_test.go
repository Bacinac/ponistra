package main

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	sdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/webrtc/v4/pkg/media"
)

// A disposable LiveKit in development mode, sharing only this test's network namespace.
func TestRoomBoundaries(t *testing.T) {
	if os.Getenv("VIDEO_ROOM_TEST") != "1" {
		t.Skip("requires isolated LiveKit")
	}
	const url = "ws://127.0.0.1:7880"
	const room = "test-video"
	key := func(id, name string, publish, subscribe bool) string {
		grant := &auth.VideoGrant{RoomJoin: true, Room: name}
		grant.SetCanPublish(publish)
		grant.SetCanSubscribe(subscribe)
		grant.SetCanPublishData(false)
		if publish {
			grant.SetCanPublishSources([]livekit.TrackSource{livekit.TrackSource_CAMERA})
		}
		if id == "gallery" && publish {
			grant.SetCanUpdateOwnMetadata(true)
		}
		token, err := auth.NewAccessToken("devkey", "secret").SetIdentity(id).SetVideoGrant(grant).ToJWT()
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	ctx, stop := context.WithTimeout(context.Background(), 12*time.Second)
	defer stop()
	m := &meeting{Context: ctx, stop: stop, ready: make(chan struct{}), feeds: make(map[string]*source)}
	keys := admission{url, key("gallery", "cameras-"+room, false, true), key("gallery", room, true, false)}
	done := make(chan error, 1)
	go func() { done <- m.run(keys) }()
	select {
	case <-m.ready:
		if m.err != nil {
			t.Fatal(m.err)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	connect := func(token string) *sdk.Room {
		r, err := sdk.ConnectToRoomWithToken(url, token, sdk.NewRoomCallback(), sdk.WithAutoSubscribe(false))
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(r.Disconnect)
		return r
	}
	caller := connect(key("1.one", room, true, true))
	upload := connect(key("1.one", "cameras-"+room, true, false))
	if upload.LocalParticipant.Permissions().CanSubscribe {
		t.Fatal("camera room allows reading")
	}
	var grid, camera output
	defer grid.close()
	defer camera.close()
	if err := camera.start(m.audience, "1.one", full); err != nil {
		t.Fatal(err)
	}
	if err := grid.start(m.audience, "grid", full); err != nil {
		t.Fatal(err)
	}
	m.audience.LocalParticipant.SetMetadata(`["1.one"]`)
	for deadline := time.Now().Add(6 * time.Second); time.Now().Before(deadline) && ctx.Err() == nil; {
		// LiveKit advertises a published track only after receiving RTP.
		for _, stream := range []*output{&camera, &grid} {
			for _, layer := range stream.layers {
				err := layer.track.WriteSample(media.Sample{
					Data: []byte{0, 0, 0, 1, 0x65, 0x88, 0x84}, Duration: time.Second / 20,
				}, nil)
				if err != nil {
					t.Fatal(err)
				}
			}
		}
		sender := caller.GetParticipantByIdentity("gallery")
		if sender != nil && sender.Metadata() == `["1.one"]` && len(sender.TrackPublications()) == 2 {
			if len(caller.GetRemoteParticipants()) != 1 {
				t.Fatal("unexpected participant")
			}
			grid.close()
			camera.close()
			stop()
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	if sender := caller.GetParticipantByIdentity("gallery"); sender != nil {
		t.Fatalf("order %q, publications %d, bound %t", sender.Metadata(), len(sender.TrackPublications()), grid.layers[0].track.IsBound())
	}
	t.Fatal("missing publisher")
}
