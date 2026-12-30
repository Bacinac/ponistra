package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/bluenviron/mediacommon/v2/pkg/formats/fmp4"
)

func TestAVCStartsAtIDRAndKeepsTheLastFrame(t *testing.T) {
	dir := t.TempDir()
	parts, err := os.Create(filepath.Join(dir, "parts.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	defer parts.Close()
	a := avcTrack{r: &recording{folder: dir, parts: parts, began: time.Now()}, who: part{Codec: "video/h264", Media: "video"}}
	write := func(at int64, nalu ...byte) {
		t.Helper()
		if err := a.write(at, append([]byte{0, 0, 0, 1}, nalu...)); err != nil {
			t.Fatal(err)
		}
	}
	write(0, 0x41, 0x80)
	write(5, 0x67, 0x64, 0x00, 0x0c, 0xac, 0x3b, 0x50, 0xb0, 0x4b, 0x42, 0x00, 0x00, 0x03, 0x00, 0x02, 0x00, 0x00, 0x03, 0x00, 0x3d, 0x08)
	write(5, 0x68, 0xce, 0x3c, 0x80)
	if a.file != nil {
		t.Fatal("file before IDR")
	}
	write(100, 0x65, 0x88, 0x84)
	write(144, 0x41, 0x82)
	if err := a.close(); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, "0001-video.mp4"))
	if err != nil {
		t.Fatal(err)
	}
	var header fmp4.Init
	if err := header.Unmarshal(bytes.NewReader(data)); err != nil {
		t.Fatal(err)
	}
	var frames fmp4.Parts
	pos := bytes.Index(data, []byte("moof"))
	if pos < 4 {
		t.Fatal("missing video fragments")
	}
	if err := frames.Unmarshal(data[pos-4:]); err != nil {
		t.Fatal(err)
	}
	if len(frames) != 2 || frames[0].Tracks[0].Samples[0].Duration != 44 || frames[1].Tracks[0].BaseTime != 44 || !frames[1].Tracks[0].Samples[0].IsNonSyncSample {
		t.Fatal("incorrect fragment times or sync samples")
	}
}
