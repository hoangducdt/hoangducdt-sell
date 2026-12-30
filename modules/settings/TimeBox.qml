import QtQuick
import qs.services
import "../../lib/clocktext.js" as T

TextBox {
    id: root

    property string value: ""
    readonly property string hint: wrong ? I18n.tr("Giờ phải từ 00:00 đến 23:59") : ""
    signal picked(string time)

    function show(): void { wrong = false; text = T.clock(value) || value; }

    boxWidth: 90
    onValueChanged: show()
    Component.onCompleted: show()
    onTextChanged: if (wrong && T.clock(text) !== "") wrong = false
    onCommitted: t => {
        const time = T.clock(t);
        wrong = time === "";
        if (wrong) return;
        text = time;
        if (time !== value) picked(time);
    }
}
