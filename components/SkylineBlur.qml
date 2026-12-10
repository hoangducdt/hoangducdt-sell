import QtQuick
import Quickshell

// The blur of a drawer merged with the bar (EdgePanel's skyline: the drawer and the bar groups it
// meets as one shape, ears and fillets included) — lib/edgeshape.js skylineBlur's pieces, applied in
// order, all on one level (a circle nested under its square never cut it: the ears blurred whole
// squares — user report 2026-12-06). Regions only combine rects and ellipses, and a list can't be
// built at run time: a fixed set of slots, an unused one empty. 48 slots: a drawer and a few bar
// groups use about 30.
Region {
    id: sb
    property var pieces: []
    Region {
        readonly property var p: sb.pieces[0] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[1] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[2] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[3] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[4] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[5] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[6] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[7] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[8] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[9] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[10] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[11] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[12] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[13] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[14] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[15] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[16] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[17] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[18] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[19] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[20] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[21] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[22] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[23] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[24] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[25] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[26] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[27] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[28] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[29] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[30] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[31] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[32] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[33] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[34] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[35] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[36] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[37] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[38] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[39] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[40] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[41] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[42] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[43] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[44] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[45] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[46] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
    Region {
        readonly property var p: sb.pieces[47] ?? null
        shape: p?.shape === "ellipse" ? RegionShape.Ellipse : RegionShape.Rect
        intersection: p?.op === "sub" ? Intersection.Subtract : Intersection.Combine
        x: p?.x ?? 0; y: p?.y ?? 0; width: p?.w ?? 0; height: p?.h ?? 0
    }
}
