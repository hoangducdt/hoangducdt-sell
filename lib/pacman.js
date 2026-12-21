function facing(vertical, backwards, moving) {
    if (!vertical) return { rotation: 0, flip: !!backwards };
    return { rotation: moving ? (backwards ? -90 : 90) : 0, flip: false };
}

if (typeof module !== "undefined") module.exports = { facing };
