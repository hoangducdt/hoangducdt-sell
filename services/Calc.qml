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
            command = ["qalc", "-t", root.expr];
            running = true;
        }
        onExited: if (forExpr !== root.expr) start()
        stdout: StdioCollector {
            onStreamFinished: {
                if (proc.forExpr !== root.expr) return;
                root.result = C.result(root.expr, text) ?? "";
            }
        }
    }
}
