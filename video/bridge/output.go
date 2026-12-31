package main

import (
	"crypto/rand"
	"fmt"
	"sync/atomic"
	"time"

	"github.com/livekit/protocol/livekit"
	sdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/rtcp"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
)

type layer struct {
	size
	rate           int
	scale, encoder device
	track          *sdk.LocalTrack
	key            atomic.Bool
	buffer         []byte
}

type output struct {
	room        *sdk.Room
	publication *sdk.LocalTrackPublication
	layers      []*layer
	last        time.Time
}

func (o *output) close() {
	if o.publication != nil {
		_ = o.room.LocalParticipant.UnpublishTrack(o.publication.SID())
		o.publication = nil
	}
	for _, l := range o.layers {
		l.scale.close()
		l.encoder.close()
		if l.track != nil {
			_ = l.track.Close()
		}
	}
	o.layers = nil
}

func (o *output) start(room *sdk.Room, name string, s size) error {
	o.room = room
	streamID := rand.Text()
	var tracks []*sdk.LocalTrack
	for _, spec := range []struct {
		short, rate int
		quality     livekit.VideoQuality
	}{{180, 160, livekit.VideoQuality_LOW}, {360, 450, livekit.VideoQuality_MEDIUM}, {1080, 3000, livekit.VideoQuality_HIGH}} {
		side := min(s.w, s.h)
		if side <= spec.short && spec.short != 1080 {
			continue
		}
		k := min(side, spec.short)
		target := size{(s.w * k / side) &^ 1, (s.h * k / side) &^ 1}
		if target.w < 2 || target.h < 2 {
			return fmt.Errorf("invalid layer %v", target)
		}
		l := &layer{size: target, rate: spec.rate, buffer: make([]byte, max(256<<10, target.bytes()))}
		l.key.Store(true)
		encoding := &livekit.VideoLayer{Quality: spec.quality, Width: uint32(l.w), Height: uint32(l.h), Bitrate: uint32(l.rate * 1000)}
		track, err := sdk.NewLocalTrack(webrtc.RTPCodecCapability{
			MimeType:    webrtc.MimeTypeH264,
			ClockRate:   90000,
			SDPFmtpLine: "level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
		}, sdk.WithSimulcast(streamID, encoding), sdk.WithRTCPHandler(func(packet rtcp.Packet) {
			switch packet.(type) {
			case *rtcp.PictureLossIndication, *rtcp.FullIntraRequest:
				l.key.Store(true)
			}
		}))
		if err != nil {
			return err
		}
		l.track = track
		o.layers = append(o.layers, l)
		tracks = append(tracks, track)
	}
	opts := &sdk.TrackPublicationOptions{Name: name, Source: livekit.TrackSource_CAMERA, VideoWidth: s.w, VideoHeight: s.h}
	var err error
	if len(tracks) == 1 {
		o.publication, err = room.LocalParticipant.PublishTrack(tracks[0], opts)
	} else {
		o.publication, err = room.LocalParticipant.PublishSimulcastTrack(tracks, opts)
	}
	return err
}

func (o *output) write(room *sdk.Room, name string, p picture, now time.Time) error {
	if len(o.layers) > 0 && o.layers[len(o.layers)-1].size != p.size {
		o.close()
	}
	if o.publication == nil {
		if err := o.start(room, name, p.size); err != nil {
			o.close()
			return err
		}
	}
	interval := now.Sub(o.last)
	if interval <= 0 || interval > time.Second {
		interval = time.Second / 30
	}
	o.last = now
	for _, l := range o.layers {
		if !l.track.IsBound() {
			l.key.Store(true)
			continue
		}
		scaled, err := l.scale.resize(p, l.size)
		if err != nil {
			return err
		}
		data, err := l.encoder.encode(scaled, l.rate, l.key.Swap(false), l.buffer)
		if err != nil {
			return err
		}
		if err = l.track.WriteSample(media.Sample{Data: data, Duration: interval, Timestamp: now}, nil); err != nil {
			return err
		}
	}
	return nil
}
