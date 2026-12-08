"""Liste der Ersetzungen (alt -> neu) für die Prüfstand-Erweiterung. Gilt für die Claude-Seite und src/page.html."""
import os
W = os.path.dirname(os.path.abspath(__file__))
css = open(os.path.join(W, 'pst.css')).read()
panel = open(os.path.join(W, 'pst_panel.html')).read()
js = open(os.path.join(W, 'pst.js')).read()
TAB_OLD = '<button class="ak-tab" data-tab="geheimtipps" aria-pressed="false">Geheimtipps</button>'
PATCHES = [
    ('</style>\n', '</style>\n' + css),
    (TAB_OLD, TAB_OLD + '\n      <button class="ak-tab" data-tab="pruefstand" aria-pressed="false">Prüfstand</button>'),
    ('  <div class="ak-panel" id="charts" data-panel="charts" hidden>', panel + '  <div class="ak-panel" id="charts" data-panel="charts" hidden>'),
    ('  const y = d3.scaleLinear().domain(d3.extent(pts, (p) => p.c)).nice().range([h - m.b, m.t]);',
     "  const lv = (AK.chartLevels ? AK.chartLevels(rg) : []).filter((l) => l.v > 0);\n"
     "  const ext0 = d3.extent(pts, (p) => p.c); const span0 = (ext0[1] - ext0[0]) || ext0[1] * 0.1;\n"
     "  const lvIn = lv.filter((l) => l.v >= ext0[0] - span0 * 0.6 && l.v <= ext0[1] + span0 * 0.6);\n"
     "  const y = d3.scaleLinear().domain(d3.extent([...pts.map((p) => p.c), ...lvIn.map((l) => l.v)])).nice().range([h - m.b, m.t]);"),
    ('  show(pts.length - 1);\n  box.replaceChildren(info, svg.node());',
     "  for (const l of lvIn) { const yy = y(l.v); svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', yy).attr('y2', yy).style('stroke', l.col).style('stroke-dasharray', '6 4').attr('stroke-width', 1.4).style('pointer-events', 'none'); svg.append('text').attr('x', m.l + 6).attr('y', yy - 4).attr('text-anchor', 'start').style('font-size', '11px').style('fill', l.col).style('pointer-events', 'none').text(l.label + ' ' + AK.f2(l.v)); }\n"
     "  show(pts.length - 1);\n  box.replaceChildren(info, svg.node());"),
]
def apply(s, append_js=True):
    for old, new in PATCHES:
        assert s.count(old) == 1, ('Anker nicht eindeutig', old[:80], s.count(old))
        s = s.replace(old, new)
    if append_js:
        s = s.rstrip('\n') + '\n\n' + js
    return s
