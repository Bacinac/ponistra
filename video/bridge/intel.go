package main

// #cgo LDFLAGS: -lvpl -lva-drm -lva
// #cgo CFLAGS: -Wall -Wextra -Werror
// #include "intel.h"
import "C"

import (
	"bytes"
	"errors"
	"fmt"
)

type size struct{ w, h int }

func (s size) bytes() int { return s.w * s.h * 3 / 2 }

type picture struct {
	size
	data []byte
}

func blank(s size) picture {
	p := picture{s, bytes.Repeat([]byte{128}, s.bytes())}
	for i := range p.data[:s.w*s.h] {
		p.data[i] = 16
	}
	return p
}

type device struct {
	handle  *C.codec
	in, out size
}

func (d *device) close() { C.release_device(d.handle); d.handle = nil }
func (d *device) open(in, out size) error {
	if d.handle != nil && d.in == in && d.out == out {
		return nil
	}
	d.close()
	d.in, d.out = in, out
	d.handle = C.open_device()
	if d.handle == nil {
		return errors.New("Intel video hardware unavailable")
	}
	return nil
}

func ptr(data []byte) *C.uint8_t { return (*C.uint8_t)(&data[0]) }

var full = size{1920, 1080}

func (d *device) decode(data, scratch []byte) (picture, error) {
	if len(data) == 0 || len(data) > 8<<20 || len(scratch) < full.bytes() {
		return picture{}, errors.New("invalid AVC frame")
	}
	if err := d.open(size{}, size{}); err != nil {
		return picture{}, err
	}
	var w, h C.int
	status := C.decode(d.handle, ptr(data), C.int(len(data)), ptr(scratch), &w, &h)
	if status == 0 {
		return picture{}, nil
	}
	if status != 1 || w <= 0 || h <= 0 {
		d.close()
		return picture{}, fmt.Errorf("Intel decode: %d", status)
	}
	s := size{int(w), int(h)}
	return picture{s, scratch[:s.bytes()]}, nil
}

func (d *device) resize(p picture, s size) (picture, error) {
	if s == p.size {
		return p, nil
	}
	if err := d.open(p.size, s); err != nil {
		return picture{}, err
	}
	dest := picture{s, make([]byte, s.bytes())}
	status := C.scale(d.handle, ptr(p.data), C.int(p.w), C.int(p.h), ptr(dest.data), C.int(s.w), C.int(s.h))
	if status != 0 {
		d.close()
		return picture{}, fmt.Errorf("Intel scale: %d", status)
	}
	return dest, nil
}

func (d *device) encode(p picture, kbps int, key bool, buffer []byte) ([]byte, error) {
	if err := d.open(p.size, size{}); err != nil {
		return nil, err
	}
	var idr C.int
	if key {
		idr = 1
	}
	n := C.encode(d.handle, ptr(p.data), C.int(p.w), C.int(p.h), C.int(kbps), idr, ptr(buffer), C.int(len(buffer)))
	if n <= 0 || int(n) > len(buffer) {
		d.close()
		return nil, fmt.Errorf("Intel encode: %d", n)
	}
	return buffer[:n], nil
}

func probe() error {
	var encoder, decoder, scaler device
	defer encoder.close()
	defer decoder.close()
	defer scaler.close()
	source := blank(full)
	for i := range source.data[:full.w*full.h] {
		if i%full.w < full.w/2 {
			source.data[i] = 210
		}
	}
	scratch := make([]byte, full.bytes())
	for i := 0; i < 5; i++ {
		data, err := encoder.encode(source, 3000, i == 0, make([]byte, 1<<20))
		if err != nil {
			return err
		}
		got, err := decoder.decode(data, scratch)
		if err != nil {
			return err
		}
		if got.data == nil {
			continue
		}
		scaled, err := scaler.resize(got, size{320, 180})
		if err != nil {
			return err
		}
		if scaled.data[80] > 170 && scaled.data[240] < 50 {
			return nil
		}
		break
	}
	return errors.New("Intel video round trip failed")
}
