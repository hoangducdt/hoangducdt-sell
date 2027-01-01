//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.files
//@ pragma Env QS_NO_RELOAD_POPUP=1
//@ pragma Env QT_FFMPEG_DECODING_HW_DEVICE_TYPES=
//@ pragma Env QT_FFMPEG_ENCODING_HW_DEVICE_TYPES=
import Quickshell
import "modules/apps/files"

ShellRoot {
    FilesWindow {
        id: win
        onClosed: { win.save(); Qt.quit(); }
    }
}
