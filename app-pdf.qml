//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.pdf
//@ pragma Env QS_NO_RELOAD_POPUP=1
import Quickshell
import "modules/apps/pdf"

ShellRoot {
    PdfWindow {}
}
