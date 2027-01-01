package kms

import (
	"testing"
	"unsafe"
)

func TestSizesMatchTheKernel(t *testing.T) {
	for name, got := range map[string][2]uintptr{
		"drm_mode_card_res":      {unsafe.Sizeof(resources{}), 64},
		"drm_mode_modeinfo":      {unsafe.Sizeof(mode{}), 68},
		"drm_mode_get_connector": {unsafe.Sizeof(connector{}), 80},
		"drm_mode_get_encoder":   {unsafe.Sizeof(encoder{}), 20},
		"drm_mode_crtc":          {unsafe.Sizeof(crtc{}), 104},
		"drm_mode_create_dumb":   {unsafe.Sizeof(dumb{}), 32},
		"drm_mode_fb_cmd":        {unsafe.Sizeof(framebuffer{}), 28},
		"drm_mode_map_dumb":      {unsafe.Sizeof(dumbMap{}), 16},
		"drm_mode_fb_dirty_cmd":  {unsafe.Sizeof(dirty{}), 24},
		"drm_mode_cursor":        {unsafe.Sizeof(cursor{}), 28},
	} {
		if got[0] != got[1] {
			t.Errorf("%s: %d bytes, the kernel wants %d", name, got[0], got[1])
		}
	}
	if m := (mode{1: 1920, 3: 1080 << 16}); m.width() != 1920 || m.height() != 1080 {
		t.Fatal(m.width(), m.height())
	}
}
