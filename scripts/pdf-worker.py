#!/usr/bin/env python3
import functools
import json
import os
import select
import struct
import sys
import unicodedata

try:
    import cairo
    import gi

    gi.require_version("Poppler", "0.18")
    from gi.repository import GLib, Poppler
except (ImportError, ValueError) as problem:
    print('{"ev":"bad","why":"tools"}', flush=True)
    sys.exit(f"pdf-worker: {problem}")

MAX_SIDE = 8192
MAX_PIXELS = 40_000_000
MAX_HITS = 5000
MAX_OUTLINE = 5000
MAX_GRAB = 20_000_000


def say(**m):
    print(json.dumps(m, separators=(",", ":")), flush=True)


@functools.lru_cache(maxsize=65536)
def folded(ch, loose):
    out = "".join(" " if c.isspace() else c for c in unicodedata.normalize("NFD", ch.lower()))
    if loose:
        out = "".join(c for c in out if not unicodedata.combining(c)).replace("đ", "d")
    return out


def is_loose(query):
    return not any(unicodedata.combining(c) or c == "đ" for c in unicodedata.normalize("NFD", query.lower()))


def fold_all(text, loose):
    out, at = [], []
    for i, ch in enumerate(text):
        for c in folded(ch, loose):
            if c == " " and (not out or out[-1] == " "):
                continue
            out.append(c)
            at.append(i)
    return "".join(out), at


def spans(text, query):
    loose = is_loose(query)
    want = fold_all(query, loose)[0].strip()
    hay, at = fold_all(text, loose)
    out, i = [], hay.find(want) if want else -1
    while i >= 0:
        out.append((at[i], at[i + len(want) - 1] + 1))
        i = hay.find(want, i + len(want))
    return out


def lines(rects, a, b):
    out = []
    for r in rects[a:b]:
        x1, y1, x2, y2 = r.x1, r.y1, r.x2, r.y2
        if x2 <= x1 or y2 <= y1:
            continue
        last = out[-1] if out else None
        if last and min(last[3], y2) - max(last[1], y1) > 0.5 * min(last[3] - last[1], y2 - y1) and x1 >= last[0] - 1:
            last[1], last[2], last[3] = min(last[1], y1), max(last[2], x2), max(last[3], y2)
        else:
            out.append([x1, y1, x2, y2])
    return [[round(v, 2) for v in r] for r in out]


class Doc:
    def __init__(self, path, out):
        self.path, self.out, self.doc, self.search = path, out, None, None

    def open(self, secret):
        try:
            self.doc = Poppler.Document.new_from_file(GLib.filename_to_uri(self.path, None), secret or None)
        except GLib.Error as e:
            locked = e.matches(Poppler.error_quark(), Poppler.Error.ENCRYPTED)
            return say(ev="bad", why="secret" if locked else "broken")
        sizes = []
        for i in range(self.doc.get_n_pages()):
            page = self.doc.get_page(i)
            w, h = page.get_size() if page else (0, 0)
            sizes.append([round(w, 2), round(h, 2)] if w > 0 and h > 0 else [595, 842])
        if not sizes:
            return say(ev="bad", why="broken")
        say(ev="open", pages=sizes, title=self.doc.get_title() or "", outline=self.outline())

    def target(self, action):
        if action.type == Poppler.ActionType.URI:
            return {"uri": action.uri.uri or ""}
        if action.type != Poppler.ActionType.GOTO_DEST:
            return None
        dest = action.goto_dest.dest
        if dest and dest.type == Poppler.DestType.NAMED:
            dest = self.doc.find_dest(dest.named_dest)
        if not dest or not 1 <= dest.page_num <= self.doc.get_n_pages():
            return None
        page = self.doc.get_page(dest.page_num - 1)
        top = page.get_size()[1] - dest.top if page and dest.top > 0 else 0
        return {"page": dest.page_num - 1, "y": round(max(0, top), 2)}

    def outline(self):
        out = []

        def walk(it, depth):
            more = it is not None
            while more and len(out) < MAX_OUTLINE:
                action = it.get_action()
                title = getattr(action.any, "title", "") or ""
                out.append({"title": title[:300], "depth": depth, **(self.target(action) or {})})
                if depth < 20:
                    walk(it.get_child(), depth + 1)
                more = it.next()
        try:
            walk(Poppler.IndexIter.new(self.doc), 0)
        except TypeError:
            pass
        return out

    def page(self, m):
        i = m.get("page")
        return self.doc.get_page(i) if self.doc and isinstance(i, int) and 0 <= i < self.doc.get_n_pages() else None

    def render(self, m):
        page, ref = self.page(m), int(m["id"])
        if not page:
            return say(ev="image", id=ref, file="")
        w, h = page.get_size()
        x, y, cw, ch = m.get("clip") or (0, 0, w, h)
        scale = min(float(m["scale"]), MAX_SIDE / max(cw, ch, 1), (MAX_PIXELS / max(cw * ch, 1)) ** 0.5)
        pw, ph = max(1, round(cw * scale)), max(1, round(ch * scale))
        surface = cairo.ImageSurface(cairo.FORMAT_RGB24, pw, ph)
        c = cairo.Context(surface)
        c.set_source_rgb(1, 1, 1)
        c.paint()
        c.save()
        c.scale(pw / cw, ph / ch)
        c.translate(-x, -y)
        page.render(c)
        c.restore()
        if m.get("dark"):
            c.set_operator(cairo.OPERATOR_DIFFERENCE)
            c.set_source_rgb(0.92, 0.92, 0.92)
            c.paint()
        surface.flush()
        pixels = surface.get_data()
        name = f"{ref}.bmp"
        with open(os.path.join(self.out, name), "wb") as f:
            f.write(struct.pack("<2sIHHIIiiHHIIiiII", b"BM", 54 + len(pixels), 0, 0, 54, 40, pw, -ph, 1, 32, 0, len(pixels), 2835, 2835, 0, 0))
            f.write(pixels)
        say(ev="image", id=ref, file=name)

    def drop(self, m):
        name = "print.pdf" if m.get("paper") else f"{int(m['id'])}.bmp"
        try:
            os.unlink(os.path.join(self.out, name))
        except FileNotFoundError:
            pass

    def layout(self, page):
        text = page.get_text() or ""
        ok, rects = page.get_text_layout()
        rects = [(r.x1, r.y1, r.x2, r.y2) for r in rects] if ok else []
        n = min(len(text), len(rects))
        return text[:n], rects[:n]

    def text(self, m):
        page = self.page(m)
        if not page:
            return
        text, rects = self.layout(page)
        height, links = page.get_size()[1], []
        for link in page.get_link_mapping():
            to = self.target(link.action)
            if to:
                a = link.area
                links.append({"rect": [round(v, 1) for v in (a.x1, height - a.y2, a.x2, height - a.y1)], **to})
        say(ev="text", page=m["page"], chars=len(text), rects=[round(v, 1) for r in rects for v in r], links=links, breaks=[i for i, c in enumerate(text) if c.isspace()])

    def find(self, m):
        query = str(m.get("text", ""))[:500]
        self.search = {"id": m["id"], "text": query, "page": 0, "total": 0} if query.strip() else None

    def find_more(self):
        s = self.search
        i = s["page"]
        page = self.doc.get_page(i)
        found = spans(page.get_text() or "", s["text"]) if page else []
        rects = page.get_text_layout()[1] if found else []
        hits = [h for h in (lines(rects, a, b) for a, b in found) if h][:MAX_HITS - s["total"]]
        s["total"] += len(hits)
        s["page"] += 1
        if hits:
            say(ev="hits", id=s["id"], page=i, hits=hits)
        if s["total"] >= MAX_HITS or s["page"] >= self.doc.get_n_pages():
            self.search = None
            say(ev="found", id=s["id"], total=s["total"])

    def grab(self, m):
        (p, a), (q, b) = m["from"], m["to"]
        out, size = [], 0
        for i in range(max(0, p), min(q, self.doc.get_n_pages() - 1) + 1):
            page = self.doc.get_page(i)
            text = page.get_text() or "" if page else ""
            piece = text[a if i == p else 0:b if i == q else None]
            size += len(piece)
            if size > MAX_GRAB:
                break
            out.append(piece)
        say(ev="grab", text="\n".join(out))

    def paper(self, m):
        try:
            self.unlocked()
        except BaseException:
            self.drop({"paper": True})
            raise
        say(ev="paper", file="print.pdf")

    def unlocked(self):
        with cairo.PDFSurface(os.path.join(self.out, "print.pdf"), 595, 842) as surface:
            c = cairo.Context(surface)
            for i in range(self.doc.get_n_pages()):
                page = self.doc.get_page(i)
                if page:
                    surface.set_size(*page.get_size())
                    page.render_for_printing(c)
                c.show_page()
                say(ev="step")

    def do(self, m):
        op = m.get("op")
        if op == "open":
            self.open(m.get("secret"))
        elif self.doc and op in ("render", "drop", "text", "find", "grab", "paper"):
            getattr(self, op)(m)


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: pdf-worker.py FILE OUTDIR")
    doc = Doc(sys.argv[1], sys.argv[2])
    buffer = b""

    def guarded(work, ref, op):
        try:
            work()
        except (ValueError, KeyError, TypeError, IndexError, OSError, cairo.Error, GLib.Error, MemoryError) as e:
            print(type(e).__name__, e, file=sys.stderr)
            say(ev="failed", id=ref, op=op)

    while True:
        while b"\n" in buffer:
            line, buffer = buffer.split(b"\n", 1)
            try:
                m = json.loads(line)
            except ValueError:
                continue
            if isinstance(m, dict):
                guarded(lambda m=m: doc.do(m), m.get("id"), m.get("op"))
        if doc.search and not select.select([0], [], [], 0)[0]:
            guarded(doc.find_more, doc.search["id"], "find")
            continue
        chunk = os.read(0, 65536)
        if not chunk:
            return
        buffer += chunk


if __name__ == "__main__":
    main()
