import QtQuick

Timer {
    Component.onDestruction: if (running) { stop(); triggered(); }
}
