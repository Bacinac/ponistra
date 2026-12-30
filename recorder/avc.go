package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/bluenviron/mediacommon/v2/pkg/codecs/h264"
	"github.com/bluenviron/mediacommon/v2/pkg/formats/fmp4"
	"github.com/bluenviron/mediacommon/v2/pkg/formats/mp4/codecs"
)

// WebRTC's constrained baseline has no reordered pictures. Keep one until the next
// RTP timestamp gives its duration. A complete fragment survives a recorder restart.
type avcTrack struct {
	r         *recording
	who       part
	config    codecs.H264
	file      *os.File
	pending   *fmp4.Sample
	first, at int64
	sequence  uint32
}

func (a *avcTrack) flush(duration uint32) error {
	if a.pending == nil {
		return nil
	}
	a.sequence++
	a.pending.Duration = duration
	fragment := fmp4.Part{
		SequenceNumber: a.sequence,
		Tracks:         []*fmp4.PartTrack{{ID: 1, BaseTime: uint64(a.at - a.first), Samples: []*fmp4.Sample{a.pending}}},
	}
	a.pending = nil
	return fragment.Marshal(a.file)
}

func (a *avcTrack) close() error {
	if a.file == nil {
		return nil
	}
	err := errors.Join(a.flush(33), a.file.Close())
	a.r.note(part{Kind: "end", File: filepath.Base(a.file.Name()), End: a.r.since()})
	a.file = nil
	return err
}

func (a *avcTrack) write(at int64, data []byte) error {
	var units h264.AnnexB
	if err := units.Unmarshal(data); err != nil {
		return err
	}
	var frame h264.AVCC
	config := a.config
	key, picture := false, false
	for _, unit := range units {
		if len(unit) == 0 {
			continue
		}
		switch unit[0] & 31 {
		case 7:
			config.SPS = bytes.Clone(unit)
		case 8:
			config.PPS = bytes.Clone(unit)
		case 5:
			key = true
			picture = true
			frame = append(frame, unit)
		case 1:
			picture = true
			frame = append(frame, unit)
		case 6:
			frame = append(frame, unit)
		}
	}
	// A simulcast layer change can replace the parameter sets and dimensions.
	if !bytes.Equal(config.SPS, a.config.SPS) || !bytes.Equal(config.PPS, a.config.PPS) {
		if err := a.close(); err != nil {
			return err
		}
		a.config = config
	}
	if !picture {
		return nil
	}
	if a.file == nil {
		if !key || len(config.SPS) == 0 || len(config.PPS) == 0 {
			return nil
		}
		name := fmt.Sprintf("%04d-video.mp4", a.r.counted.Add(1))
		file, err := os.OpenFile(filepath.Join(a.r.folder, name), os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
		if err != nil {
			return err
		}
		init := fmp4.Init{Tracks: []*fmp4.InitTrack{{ID: 1, TimeScale: 1000, Codec: &config}}}
		if err := init.Marshal(file); err != nil {
			return errors.Join(err, file.Close(), os.Remove(file.Name()))
		}
		a.file, a.first, a.sequence = file, at, 0
		who := a.who
		who.Kind, who.File, who.Start = "track", name, a.r.since()
		a.r.note(who)
		a.r.took()
	}
	payload, err := frame.Marshal()
	if err != nil {
		return err
	}
	if err := a.flush(uint32(max(1, at-a.at))); err != nil {
		return err
	}
	a.at = at
	a.pending = &fmp4.Sample{IsNonSyncSample: !key, Payload: payload}
	return nil
}
