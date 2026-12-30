import QtQuick

Image {
    id: root

    required property var reader
    property int page: -1
    property real detail: 1
    property var part: null
    property bool dark: false
    property int rank: 1
    property var shown: null
    property var asked: null
    property int held: 0
    property bool bad: false
    readonly property string want: page < 0 || detail <= 0 || !reader.live ? "" : page + "|" + detail.toFixed(4) + "|" + dark + "|" + (part ? part.map(v => Math.round(v)).join(",") : "")

    function got(path: string, id: int): void { release(); held = id; source = "file://" + path; }
    function failed(): void { bad = true; }
    function release(): void { if (held) reader.drop(held); held = 0; }

    sourceSize: Qt.size(0, 0)
    asynchronous: true
    cache: false
    retainWhileLoading: true
    smooth: true
    onPageChanged: { source = ""; shown = null; bad = false; }
    onWantChanged: {
        if (want === "") { later.stop(); reader.forget(root); }
        else { later.interval = shown ? 90 : 1; later.restart(); }
    }
    onStatusChanged: {
        if (status === Image.Ready) { shown = asked; release(); }
        else if (status === Image.Error) { bad = true; release(); }
    }
    Component.onDestruction: { reader.forget(root); release(); }

    Timer {
        id: later
        onTriggered: {
            root.bad = false;
            root.asked = root.part || [];
            root.reader.ask(root, { page: root.page, scale: root.detail, part: root.part, dark: root.dark, rank: root.rank });
        }
    }
}
