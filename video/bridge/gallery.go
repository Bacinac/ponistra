package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	sdk "github.com/livekit/server-sdk-go/v2"
	"github.com/livekit/server-sdk-go/v2/pkg/samplebuilder"
	"github.com/pion/rtp/codecs"
	"github.com/pion/webrtc/v4"
)

type frame struct {
	picture
	at time.Time
}
type source struct {
	latest      atomic.Pointer[frame]
	publication *sdk.RemoteTrackPublication
}

var effects = &http.Client{Timeout: 12 * time.Second, Transport: &http.Transport{MaxIdleConnsPerHost: 64}}

func (m *meeting) process(p picture, mode string) (picture, error) {
	if mode == "local" {
		return p, nil
	}
	if len(mode) > 20 || strings.ContainsAny(mode, "/?#%") {
		return picture{}, fmt.Errorf("unknown camera effect")
	}
	url := fmt.Sprintf("http://camera:8080/shape/%d/%d/%s", p.w, p.h, mode)
	req, err := http.NewRequestWithContext(m, "POST", url, bytes.NewReader(p.data))
	if err != nil {
		return picture{}, err
	}
	response, err := effects.Do(req)
	if err != nil {
		return picture{}, err
	}
	defer response.Body.Close()
	if response.StatusCode != 200 || response.ContentLength != int64(len(p.data)) {
		return picture{}, fmt.Errorf("camera effect unavailable: %d", response.StatusCode)
	}
	_, err = io.ReadFull(response.Body, p.data)
	return p, err
}

func (m *meeting) receive(track *webrtc.TrackRemote, pub *sdk.RemoteTrackPublication, person *sdk.RemoteParticipant) {
	id := person.Identity()
	feed := &source{publication: pub}
	m.lock.Lock()
	m.feeds[id] = feed
	m.lock.Unlock()
	attribute := "failed-" + id
	failed := func() {
		m.lock.Lock()
		current := m.feeds[id] == feed
		m.lock.Unlock()
		if current && m.Err() == nil {
			m.audience.LocalParticipant.SetAttributes(map[string]string{attribute: pub.SID()})
		}
	}
	if m.audience.LocalParticipant.Attributes()[attribute] != "" {
		m.audience.LocalParticipant.SetAttributes(map[string]string{attribute: ""})
	}
	var decoder device
	var out output
	defer func() {
		m.lock.Lock()
		if m.feeds[id] == feed {
			delete(m.feeds, id)
		}
		m.lock.Unlock()
		out.close()
		decoder.close()
	}()
	if !strings.EqualFold(track.Codec().MimeType, webrtc.MimeTypeH264) {
		slog.Error("camera requires H.264")
		failed()
		return
	}
	request := func() { person.WritePLI(track.SSRC()) }
	builder := samplebuilder.New(256, &codecs.H264Packet{}, track.Codec().ClockRate, samplebuilder.WithPacketDroppedHandler(request))
	scratch := make([]byte, full.bytes())
	request()
	failures := 0
	for m.Err() == nil {
		packet, _, err := track.ReadRTP()
		if err != nil {
			return
		}
		if pub.IsMuted() || m.audience.GetParticipantByIdentity(id) == nil {
			feed.latest.Store(nil)
			continue
		}
		builder.Push(packet)
		for {
			sample, _ := builder.PopWithTimestamp()
			if sample == nil {
				break
			}
			now := time.Now()
			p, err := decoder.decode(sample.Data, scratch)
			if err != nil {
				failures++
				if failures < 12 {
					request()
					continue
				}
				slog.Error("decode camera", "error", err)
				failed()
				return
			}
			if p.data == nil {
				continue
			}
			failures = 0
			p, err = m.process(p, pub.Name())
			if err != nil {
				slog.Error("process camera", "error", err)
				failed()
				return
			}
			m.lock.Lock()
			active := m.feeds[id] == feed
			m.lock.Unlock()
			if !active {
				return
			}
			if pub.IsMuted() || m.audience.GetParticipantByIdentity(id) == nil {
				continue
			}
			p.data = bytes.Clone(p.data)
			feed.latest.Store(&frame{p, now})
			if err := out.write(m.audience, id, p, now); err != nil {
				slog.Error("publish camera", "error", err)
				failed()
				return
			}
		}
	}
}

func grid(n int) (int, int) {
	columns := 1
	for columns*columns < n {
		columns++
	}
	return columns, (n + columns - 1) / columns
}

func fit(src, box size) size {
	if src.w*box.h >= box.w*src.h {
		return size{box.w, max(2, (box.w*src.h/src.w)&^1)}
	}
	return size{max(2, (box.h*src.w/src.h)&^1), box.h}
}

func place(canvas, p picture, x, y int) {
	for plane := 0; plane < 2; plane++ {
		to := plane*canvas.w*canvas.h + (y>>plane)*canvas.w + x
		from := plane * p.w * p.h
		for i := 0; i < p.h>>plane; i++ {
			copy(canvas.data[to:to+p.w], p.data[from:from+p.w])
			to += canvas.w
			from += p.w
		}
	}
}

func (m *meeting) visible(now time.Time) ([]string, map[string]picture) {
	m.lock.Lock()
	defer m.lock.Unlock()
	var ids []string
	images := map[string]picture{}
	for id, feed := range m.feeds {
		if f := feed.latest.Load(); f != nil && !feed.publication.IsMuted() && now.Sub(f.at) < 2*time.Second && m.audience.GetParticipantByIdentity(id) != nil {
			ids = append(ids, id)
			images[id] = f.picture
		}
	}
	slices.Sort(ids)
	return ids, images
}

func (m *meeting) gallery() {
	ticker := time.NewTicker(time.Second / 15)
	defer ticker.Stop()
	var out output
	defer out.close()
	scales := map[string]*device{}
	defer func() {
		for _, d := range scales {
			d.close()
		}
	}()
	var previous []string
	for {
		select {
		case <-m.Done():
			return
		case now := <-ticker.C:
			ids, images := m.visible(now)
			for id, d := range scales {
				if len(ids) < 3 || images[id].data == nil {
					d.close()
					delete(scales, id)
				}
			}
			if len(ids) < 3 {
				out.close()
				previous = nil
				continue
			}
			cols, rows := grid(len(ids))
			cell := size{(full.w / cols) &^ 1, (full.h / rows) &^ 1}
			canvas := blank(full)
			for i, id := range ids {
				p := images[id]
				if scales[id] == nil {
					scales[id] = &device{}
				}
				thumb, err := scales[id].resize(p, fit(p.size, cell))
				if err != nil {
					slog.Error("resize tile", "error", err)
					m.stop()
					return
				}
				x := i%cols*cell.w + ((cell.w-thumb.w)/2)&^1
				y := i/cols*cell.h + ((cell.h-thumb.h)/2)&^1
				place(canvas, thumb, x, y)
			}
			if !slices.Equal(previous, ids) {
				order, _ := json.Marshal(ids)
				m.audience.LocalParticipant.SetMetadata(string(order))
				previous = ids
				for _, l := range out.layers {
					l.key.Store(true)
				}
			}
			if err := out.write(m.audience, "grid", canvas, now); err != nil {
				slog.Error("publish gallery", "error", err)
				m.stop()
				return
			}
		}
	}
}
