// Convert the built-in images once, in the build, to the camera's two NV12 planes.
package main

import (
	"image/color"
	"image/jpeg"
	"os"
	"strings"
)

func main() {
	for _, file := range os.Args[1:] {
		input, err := os.Open(file)
		if err != nil {
			panic(err)
		}
		img, err := jpeg.Decode(input)
		if err != nil {
			panic(err)
		}
		input.Close()
		const w, h = 1920, 1080
		if img.Bounds().Dx() != w || img.Bounds().Dy() != h {
			panic("unexpected backdrop size")
		}
		data := make([]byte, w*h*3/2)
		for y := range h {
			for x := range w {
				c := color.YCbCrModel.Convert(img.At(x, y)).(color.YCbCr)
				data[y*w+x] = byte(16 + int(c.Y)*219/255)
				if x%2 == 0 && y%2 == 0 {
					i := w*h + y/2*w + x
					data[i] = byte(16 + int(c.Cb)*224/255)
					data[i+1] = byte(16 + int(c.Cr)*224/255)
				}
			}
		}
		if err := os.WriteFile(strings.TrimSuffix(file, ".jpg")+".nv12", data, 0644); err != nil {
			panic(err)
		}
	}
}
