import QtQuick

// Geometry of one concave ear of an EdgePanel (lib/edgeshape.js blurPieces), for its blur
// region: this item is the ear's r×r square, `circle` the circle its arc is cut from. Draws
// nothing; no ear → zero size.
Item {
    property var ear: null
    property real rr: 0
    readonly property Item circle: circ

    x: ear ? ear.x : 0
    y: ear ? ear.y : 0
    width: ear ? rr : 0
    height: ear ? rr : 0

    Item {
        id: circ
        x: parent.ear ? parent.ear.cx - parent.ear.x - parent.rr : 0
        y: parent.ear ? parent.ear.cy - parent.ear.y - parent.rr : 0
        width: parent.ear ? parent.rr * 2 : 0
        height: width
    }
}
