// Pac-Man workspace face (modules/bar/workspaces/Pacman.qml).

// Which way he faces: on a horizontal bar left/right after his last move (`flip` = mirrored to the
// left); on a vertical bar he turns down/up only while moving (chomping) and stands like on a
// horizontal bar otherwise — turned on his side at rest he reads as a wrong icon.
function facing(vertical, backwards, moving) {
    if (!vertical) return { rotation: 0, flip: !!backwards };
    return { rotation: moving ? (backwards ? -90 : 90) : 0, flip: false };
}

if (typeof module !== "undefined") module.exports = { facing };
