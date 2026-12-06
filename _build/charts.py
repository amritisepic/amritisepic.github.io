"""SVG charts for the I-JEPA paper page, drawn from the original kill-test CSVs.
Two-panel figures are drawn as two separate SVGs so they sit side by side on wide screens and stack on phones."""
import pandas as pd

INK, MUTED, RULE = "#E8ECE9", "#929C97", "#2E3533"
DARK, GREY = "#6F7874", "#8A938F"
ORANGE = "#F2683A"
FONT = "Cascadia Mono, Consolas, Menlo, monospace"
NAMES = {"ijepa_vith14": "I-JEPA ViT-H/14", "dinov2_base": "DINOv2-base", "dinov2_large": "DINOv2-large"}
COLORS = {"ijepa_vith14": ORANGE, "dinov2_base": INK, "dinov2_large": GREY}
ORDER = ["ijepa_vith14", "dinov2_base", "dinov2_large"]
RESULTS = "killtest_results_s224_pool1_ln0_sub1.csv"
PAPER = "#141716"


def load():
    df = pd.read_csv(RESULTS)
    main = df[df.section == "main"].copy()
    shift = df[df.section == "shift"].copy()
    pre = main[main.pre_registered]
    return main, shift, pre


def svg_open(w, h, tid, title, desc):
    return [f'<svg viewBox="0 0 {w} {h}" role="img" aria-labelledby="{tid}-t {tid}-d" xmlns="http://www.w3.org/2000/svg" font-family="{FONT}">',
            f'<title id="{tid}-t">{title}</title>', f'<desc id="{tid}-d">{desc}</desc>']


def legend_html(ring=False):
    items = "".join(f'<span style="--c:{COLORS[b]}">{NAMES[b]}</span>' for b in ORDER)
    if ring:
        items += '<span class="ring">pre-registered layer</span>'
    return f'<div class="legend" aria-hidden="true">{items}</div>'


def depth_panel(main, col, label, lo, hi, tid):
    W, H, left, right, top, bot = 380, 300, 44, 16, 36, 48
    pw, ph = W - left - right, H - top - bot
    X = lambda d: left + d * pw
    Y = lambda v: top + (hi - v) / (hi - lo) * ph
    peak = main[main.backbone == "ijepa_vith14"].groupby("layer")[col].mean()
    desc = (f"{label} averaged over 15 categories for each layer I scored, plotted by relative depth. "
            f"I-JEPA ranges from {peak.min():.1f} at its last block to {peak.max():.1f} at its best block.")
    out = svg_open(W, H, tid, f"{label} by layer depth", desc)
    out.append(f'<text x="{left}" y="18" font-size="14" font-weight="600" fill="{INK}">{label} (%)</text>')
    step = 5 if hi - lo <= 25 else 10
    for v in range(lo, hi + 1, step):
        out.append(f'<line x1="{left}" x2="{left + pw}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="{RULE}"/>')
        out.append(f'<text x="{left - 8}" y="{Y(v) + 4:.1f}" font-size="12" text-anchor="end" fill="{MUTED}">{v}</text>')
    for d in (0.25, 0.5, 0.75, 1.0):
        out.append(f'<text x="{X(d):.1f}" y="{top + ph + 18}" font-size="12" text-anchor="middle" fill="{MUTED}">{int(d * 100)}%</text>')
    out.append(f'<text x="{left + pw / 2:.1f}" y="{H - 6}" font-size="12" text-anchor="middle" fill="{MUTED}">depth of scored block</text>')
    for b in ORDER:
        g = main[main.backbone == b].groupby("layer").agg(d=("rel_depth", "first"), v=(col, "mean"), p=("pre_registered", "first")).sort_values("d")
        pts = " ".join(f"{X(r.d):.1f},{Y(r.v):.1f}" for r in g.itertuples())
        out.append(f'<polyline points="{pts}" fill="none" stroke="{COLORS[b]}" stroke-width="2"/>')
        for r in g.itertuples():
            out.append(f'<circle cx="{X(r.d):.1f}" cy="{Y(r.v):.1f}" r="{5 if r.p else 2.5}" fill="{PAPER if r.p else COLORS[b]}" stroke="{COLORS[b]}" stroke-width="2"/>')
    out.append("</svg>")
    return "\n".join(out)


def depth_figure(main):
    return ('<div class="pair">' + depth_panel(main, "img_auroc_max", "Image AUROC", 75, 100, "depth-img")
            + depth_panel(main, "aupro", "AUPRO", 45, 90, "depth-aupro") + "</div>" + legend_html(ring=True))


def gap_values(pre):
    p = pre.set_index(["backbone", "category"])
    return (p.loc["ijepa_vith14"][["img_auroc_max", "aupro"]] - p.loc["dinov2_base"][["img_auroc_max", "aupro"]]).sort_values("aupro")


def gap_panel(g, col, label, lo, hi, ticks, tid):
    cats = list(g.index)
    W, row, top, left, right = 380, 24, 48, 96, 40
    pw = W - left - right
    H = top + row * len(cats) + 8
    X = lambda v: left + (v - lo) / (hi - lo) * pw
    worst, best = g[col].idxmin(), g[col].idxmax()
    desc = (f"{label} per category, I-JEPA minus DINOv2-base at the pre-registered layers. "
            f"The largest loss is on {worst.replace('_', ' ')} ({g.loc[worst, col]:+.1f}), and the largest gain is on {best.replace('_', ' ')} ({g.loc[best, col]:+.1f}).")
    out = svg_open(W, H, tid, f"{label}, I-JEPA minus DINOv2-base", desc)
    out.append(f'<text x="{left}" y="18" font-size="14" font-weight="600" fill="{INK}">{label} (points)</text>')
    for t in ticks:
        out.append(f'<line x1="{X(t):.1f}" x2="{X(t):.1f}" y1="{top - 6}" y2="{top + row * len(cats)}" stroke="{RULE}"/>')
        out.append(f'<text x="{X(t):.1f}" y="{top - 12}" font-size="12" text-anchor="middle" fill="{MUTED}">{t:+d}</text>' if t else
                   f'<text x="{X(t):.1f}" y="{top - 12}" font-size="12" text-anchor="middle" fill="{MUTED}">0</text>')
    for j, c in enumerate(cats):
        v = g.loc[c, col]
        y = top + j * row + 5
        x1, x2 = sorted((X(0), X(v)))
        out.append(f'<rect x="{x1:.1f}" y="{y}" width="{max(x2 - x1, 1):.1f}" height="{row - 10}" fill="{ORANGE if v >= 0 else DARK}"/>')
        text = f"{v:+.1f}" if abs(v) >= 0.05 else "0.0"
        tx = X(v) + (5 if v >= 0 else -5)
        # Value labels on the left of a negative bar must clear the category names (about 7.2 px per glyph at 12 px).
        assert v >= 0 or tx - 7.2 * len(text) > left - 4, f"{tid}: label {text} for {c} overlaps the category column; widen lo"
        out.append(f'<text x="{tx:.1f}" y="{y + 11}" font-size="12" text-anchor="{"start" if v >= 0 else "end"}" fill="{INK}">{text}</text>')
        out.append(f'<text x="{left - 10}" y="{y + 11}" font-size="13" text-anchor="end" fill="{INK}">{c.replace("_", " ")}</text>')
    out.append(f'<line x1="{X(0):.1f}" x2="{X(0):.1f}" y1="{top - 6}" y2="{top + row * len(cats)}" stroke="{INK}" stroke-width="1.25"/>')
    out.append("</svg>")
    return "\n".join(out)


def gap_figure(pre):
    g = gap_values(pre)
    return ('<div class="pair">' + gap_panel(g, "img_auroc_max", "Image AUROC gap", -40, 20, [-40, -20, 0, 20], "gap-img")
            + gap_panel(g, "aupro", "AUPRO gap", -60, 70, [-60, -40, -20, 0, 20, 40, 60], "gap-aupro") + "</div>")


def shift_drops(shift):
    half = [(7, 0), (0, 7), (7, 7)]
    ref = shift[(shift.dx == 0) & (shift.dy == 0)].set_index(["backbone", "category"])[["img_auroc_max", "aupro"]]
    h = shift[[(a, b) in half for a, b in zip(shift.dx, shift.dy)]].join(ref, on=["backbone", "category"], rsuffix="_ref")
    h["d_img"] = h.img_auroc_max_ref - h.img_auroc_max
    h["d_aupro"] = h.aupro_ref - h.aupro
    return h.groupby("backbone")[["d_img", "d_aupro"]].mean().round(1)


def shift_chart(shift):
    d = shift_drops(shift)
    W, left, top, bar, inner, ggap, vmax, pw = 760, 130, 36, 20, 6, 26, 12, 480
    gh = len(ORDER) * (bar + inner)
    H = top + 2 * (gh + ggap) - ggap + 24
    X = lambda v: left + v / vmax * pw
    desc = ("Mean points lost when I shifted the test images 7 pixels right, down, and diagonally. " +
            ". ".join(f"{NAMES[b]} lost {d.loc[b, 'd_img']:.1f} image AUROC and {d.loc[b, 'd_aupro']:.1f} AUPRO points" for b in ORDER) + ".")
    out = svg_open(W, H, "shift", "Points lost when test images shift by half a patch", desc)
    for t in range(0, vmax + 1, 2):
        out.append(f'<line x1="{X(t):.1f}" x2="{X(t):.1f}" y1="{top - 6}" y2="{H - 24}" stroke="{RULE}"/>')
        out.append(f'<text x="{X(t):.1f}" y="{top - 12}" font-size="12" text-anchor="middle" fill="{MUTED}">{t}</text>')
    y = top
    for col, label in [("d_img", "Image AUROC"), ("d_aupro", "AUPRO")]:
        out.append(f'<text x="{left - 12}" y="{y + gh / 2 + 2:.1f}" font-size="14" font-weight="600" text-anchor="end" fill="{INK}">{label}</text>')
        for b in ORDER:
            v = d.loc[b, col]
            out.append(f'<rect x="{left}" y="{y}" width="{X(v) - left:.1f}" height="{bar}" fill="{COLORS[b]}"/>')
            out.append(f'<text x="{X(v) + 6:.1f}" y="{y + 15}" font-size="13" fill="{INK}">{v:.1f} {NAMES[b]}</text>')
            y += bar + inner
        y += ggap
    out.append(f'<line x1="{left}" x2="{left}" y1="{top - 6}" y2="{H - 24}" stroke="{INK}" stroke-width="1.25"/>')
    out.append(f'<text x="{left}" y="{H - 4}" font-size="12" fill="{MUTED}">points lost against unshifted images (shorter is better)</text>')
    out.append("</svg>")
    return "\n".join(out)


if __name__ == "__main__":
    m, s, p = load()
    print(shift_drops(s)); print(gap_values(p).round(2))
