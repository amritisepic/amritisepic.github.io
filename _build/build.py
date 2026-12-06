"""Builds index.html and the project paper pages. Run: python _build/build.py (needs pandas)."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
os.chdir(HERE); sys.path.insert(0, HERE)
import charts

REPO = "https://github.com/amritisepic/ijepa-anomaly-detection"

# Grey-box amp simulator: plain-bench real-time factors for 19 amp models (docs/BENCH.md, T6.32a, 2026-11-26).
AMP_RTF = [0.121, 0.429, 0.406, 0.447, 0.526, 0.196, 0.167, 0.178, 0.353, 0.239,
           0.244, 0.275, 0.309, 0.323, 0.292, 0.211, 0.261, 0.289, 0.357]

def amp_chart():
    W, H, left, right, axis_y = 640, 400, 48, 600, 270
    X = lambda v: left + v / 1.0 * (right - left)
    out = [f'<svg viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" font-family="{charts.FONT}">',
           f'<rect width="{W}" height="{H}" fill="#0D0D0D"/>',
           f'<text x="{left}" y="56" font-size="30" font-weight="600" fill="{charts.INK}">Speed of 19 amp models</text>',
           f'<text x="{left}" y="92" font-size="22" fill="{charts.MUTED}">fraction of real time, November 2026</text>']
    for t in (0, 0.25, 0.5, 0.75, 1.0):
        out.append(f'<line x1="{X(t):.1f}" x2="{X(t):.1f}" y1="130" y2="{axis_y}" stroke="{charts.RULE}"/>')
        out.append(f'<text x="{X(t):.1f}" y="{axis_y + 26}" font-size="22" text-anchor="middle" fill="{charts.MUTED}">{t:g}</text>')
    # beeswarm-style stacking in bins
    bins = {}
    for v in sorted(AMP_RTF):
        b = round(v / 0.03)
        k = bins.get(b, 0); bins[b] = k + 1
        out.append(f'<circle cx="{X(v):.1f}" cy="{axis_y - 18 - k * 20}" r="8" fill="#D6D6D6"/>')
    out.append(f'<line x1="{X(1):.1f}" x2="{X(1):.1f}" y1="120" y2="{axis_y}" stroke="{charts.INK}" stroke-width="2"/>')
    out.append(f'<text x="{X(1) - 8:.1f}" y="138" font-size="22" text-anchor="end" font-weight="600" fill="{charts.INK}">real time</text>')
    out.append(f'<text x="{left}" y="{axis_y + 70}" font-size="22" fill="{charts.MUTED}">I aim to get every model past the line.</text>')
    out.append('</svg>')
    return "\n".join(out)

def table1(pre):
    s = pre.groupby("backbone")[["img_auroc_max", "aupro", "pix_auroc"]].mean()
    rows = ""
    for b in charts.ORDER:
        layer = int(pre[pre.backbone == b].layer.iloc[0]); n = int(pre[pre.backbone == b].n_blocks.iloc[0])
        cls = ' class="hl"' if b == "ijepa_vith14" else ""
        rows += (f'<tr{cls}><td>{charts.NAMES[b]}, block {layer} of {n}</td><td>{s.loc[b, "img_auroc_max"]:.1f}</td>'
                 f'<td>{s.loc[b, "aupro"]:.1f}</td><td>{s.loc[b, "pix_auroc"]:.1f}</td></tr>')
    return ('<div class="table-wrap"><table class="data"><caption><b>Table 1.</b> Mean over all 15 categories at the pre-registered layers (%).</caption>'
            '<thead><tr><th scope="col">Frozen backbone and layer</th><th scope="col">Image AUROC</th><th scope="col">AUPRO</th><th scope="col">Pixel AUROC</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div>')

main, shift, pre = charts.load()
gap = charts.gap_figure(pre); sh = charts.shift_chart(shift); depth = charts.depth_figure(main)

idx = open("index_template.html").read().replace("{{AMP_CHART}}", amp_chart())
paper = (open("ijepa_template.html").read().replace("{{TABLE1}}", table1(pre)).replace("{{DEPTH_CHART}}", depth)
         .replace("{{GAP_CHART}}", gap).replace("{{SHIFT_CHART}}", sh).replace("{{REPO}}", REPO))
for name, html in [("index.html", idx), ("projects/ijepa-anomaly-detection/index.html", paper)]:
    assert "{{" not in html, name
    open(os.path.join(ROOT, name), "w").write(html); print("built", name)
