package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGridFitsEveryCameraIncludingPortrait(t *testing.T) {
	for _, n := range []int{3, 4, 7, 9, 16, 25, 49, 50} {
		cols, rows := grid(n)
		if rows*cols < n || cols*(rows-1) >= n {
			t.Fatal(n, cols, rows)
		}
		if n == 50 && (cols != 8 || rows != 7) {
			t.Fatal(cols, rows)
		}
		canvas := blank(full)
		cell := size{(full.w / cols) &^ 1, (full.h / rows) &^ 1}
		for i := range n {
			source := full
			if i%2 == 1 {
				source = size{1080, 1920}
			}
			tile := fit(source, cell)
			if tile.w > cell.w || tile.h > cell.h || (tile.w|tile.h)&1 != 0 {
				t.Fatal(tile)
			}
			thumb := blank(tile)
			for j := range thumb.data {
				thumb.data[j] = byte(i + 1)
			}
			x := i%cols*cell.w + ((cell.w-tile.w)/2)&^1
			y := i/cols*cell.h + ((cell.h-tile.h)/2)&^1
			place(canvas, thumb, x, y)
			if canvas.data[full.w*y+x] != byte(i+1) || canvas.data[full.w*full.h+full.w*(y/2)+x+1] != byte(i+1) {
				t.Fatal(i)
			}
		}
	}
}

func TestNoImageOnInvalidProcessing(t *testing.T) {
	m := meeting{Context: context.Background()}
	if p, err := m.process(blank(full), "../../bad"); err == nil || p.data != nil {
		t.Fatal("unprocessed frame escaped")
	}
}

func TestJoinRequiresBothKeys(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/rooms/invalid", strings.NewReader("{}"))
	w := httptest.NewRecorder()
	join(w, req)
	if w.Code != 400 {
		t.Fatal(w.Code)
	}
}
