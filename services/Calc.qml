pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/calc.js" as C

// Debounced qalc evaluation. `result` is "" when the query isn't a (finished) calculation.
Singleton {
    id: root

    property string query: ""
    property string expr: ""
    property string result: ""
    property real ratesAt: 0          // 6.11: when qalc last fetched exchange rates (this session)

    function evaluate(q: string): void {
        query = q;
        const e = C.expression(q);
        if (!e) {
            expr = "";
            result = "";
            return;
        }
        if (e !== expr) result = ""; // never show a result for a different expression
        expr = e;
        debounce.restart();
    }

    Timer {
        id: debounce

        interval: 120
        onTriggered: {
            if (proc.running) proc.running = false; // restarted from onExited
            else proc.start();
        }
    }

    Process {
        id: proc

        property string forExpr: ""
        function start(): void {
            if (!root.expr) return;
            forExpr = root.expr;
            refresh = C.isCurrency(root.expr) && C.ratesStale(root.ratesAt, Date.now());
            command = C.argv(root.expr, refresh);
            running = true;
        }
        property bool refresh: false
        onExited: code => {
            if (refresh && code === 0) root.ratesAt = Date.now();
            if (forExpr !== root.expr) start();
        }
        stdout: StdioCollector {
            onStreamFinished: {
                if (proc.forExpr !== root.expr) return;
                root.result = C.result(root.expr, text) ?? "";
            }
        }
    }
}
