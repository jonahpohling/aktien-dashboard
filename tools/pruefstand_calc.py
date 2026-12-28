#!/usr/bin/env python3
"""Prüfstand – deterministische Berechnungen (Methodik: prompts/pruefstand.md).

Zwei Schritte:
  python3 tools/pruefstand_calc.py basis    [--data DIR] [--heute JJJJ-MM-TT]
      -> DIR/_pruefstand_basis.json  (Datencheck, Technik, Volatilität, Unterstützungen,
         Widerstände, Ereignis-Countdown je Aktie; Grundlage für die qualitative Prüfung)
  python3 tools/pruefstand_calc.py finalize [--data DIR] [--eingaben DIR] [--heute ...]
      -> DIR/pruefstand.json und DIR/pruefstand_verlauf.json
         Volle Prüfung: Werte mit einer Eingabedatei <eingaben>/<SYMBOL>.json (von Claude).
         Delta-Prüfung: alle anderen Werte mit vorhandener Prüfung (Urteile bleiben,
         Limits, Datencheck und Countdown werden neu gerechnet, mit Hysterese).

Claude liefert Urteile und Annahmen (Teilscores, Szenarien, Texte), das Skript rechnet
alles Arithmetische: Volatilität, Berührungswahrscheinlichkeit, Limits, CRV, Rundung,
EUR-Umrechnung, Hysterese, Kalibrierung, Score-Summe und die Selbstprüfung (C5).
Nur Standardbibliothek.
"""
import argparse, datetime as dt, json, math, os, sys

VERSION = "Prüfstand v1"
HORIZONT_T = 10          # Handelstage für den Volatilitäts-Kandidaten
Z_KAUF = 0.95            # 2*N(-0.95) ~ 34 % Berührungswahrscheinlichkeit
GUELTIG_TAGE = 30
TP2_MIN_BULL = 20        # Bull-Wahrscheinlichkeit in % für tp2
HYSTERESE = 0.02
SICHERHEIT = {"qualitaet": 0.125, "wachstum": 0.20, "spekulativ": 0.35}
TEILE = [("p1_trend", 15), ("p2_bewertung", 20), ("p3_qualitaet_bilanz", 20),
         ("p4_revisionen_news", 10), ("p5_makro_sektor", 10), ("p6_ereignisrisiko", 10),
         ("p7_datenlage", 15)]


# ---------------------------------------------------------------- Hilfen
def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def d(s):
    return dt.date.fromisoformat(s[:10])


def handelstage(a, b):
    """Handelstage (Mo–Fr) von a (exklusiv) bis b (inklusiv)."""
    if b <= a:
        return -handelstage(b, a) if b < a else 0
    n, x = 0, a
    while x < b:
        x += dt.timedelta(days=1)
        if x.weekday() < 5:
            n += 1
    return n


def handelstag_vor(x):
    x -= dt.timedelta(days=1)
    while x.weekday() >= 5:
        x -= dt.timedelta(days=1)
    return x


def Ncdf(z):
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def mean(v):
    return sum(v) / len(v) if v else None


def stdev(v):
    if len(v) < 2:
        return None
    m = mean(v)
    return math.sqrt(sum((x - m) ** 2 for x in v) / (len(v) - 1))


def median(v):
    v = sorted(x for x in v if x is not None)
    if not v:
        return None
    n = len(v)
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2


def pct(a, b):
    return None if a is None or b in (None, 0) else (a / b - 1) * 100


def de(x, n=2):
    """Zahl im deutschen Format (Tausenderpunkt, Dezimalkomma)."""
    if x is None:
        return "–"
    return f"{x:,.{n}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def r2(x, n=2):
    return None if x is None else round(x, n)


# ---------------------------------------------------------------- Rundung (A6)
def schritt(x):
    return 0.01 if x < 10 else (0.05 if x < 100 else 0.5)


def runde(x, art):
    """art: 'kauf' (lieber knapp darüber), 'verkauf' / 'stop' (lieber knapp darunter)."""
    if x is None or x <= 0:
        return None
    s = schritt(x)
    v = round(round(x / s) * s, 2)
    rund = (abs(v - round(v)) < 1e-9 and (v < 10 or round(v) % 5 == 0)) if v >= 1 else abs(v * 10 - round(v * 10)) < 1e-9
    if rund:
        v = round(v + s, 2) if art == "kauf" else round(v - s, 2)
    return v


# ---------------------------------------------------------------- Technik
def swing(serie, art, weite=2):
    """Lokale Tiefs/Hochs einer [[datum, kurs]]-Serie (kleiner/größer als je `weite` Nachbarn)."""
    out = []
    for i in range(weite, len(serie) - weite):
        x = serie[i][1]
        nb = [serie[j][1] for j in range(i - weite, i + weite + 1) if j != i]
        if (art == "tief" and all(x < y for y in nb)) or (art == "hoch" and all(x > y for y in nb)):
            out.append(serie[i])
    return out


def technik(row, hist, heute, snaps=None):
    P = row.get("price")
    dser = [x for x in (hist.get("d") or []) if x[1] and x[1] > 0]
    # Tagesschlüsse aus dem täglichen Schnappschuss (verlauf.json, stand = Kursdatum) anhängen
    if snaps:
        last = dser[-1][0] if dser else ""
        extra = sorted({s_[0]: s_[1] for s_ in snaps if s_[0] > last and s_[1] and s_[1] > 0}.items())
        dser = dser + [list(x) for x in extra]
    wser = [x for x in (hist.get("w") or []) if x[1] and x[1] > 0]
    # aktuellen Kurs als letzten Tagesschluss ergänzen
    if P and row.get("datum") and (not dser or dser[-1][0] < row["datum"]):
        dser = dser + [[row["datum"], P]]
    t = {"tage_d": len(dser), "wochen_w": len(wser), "hinweise": []}
    closes = [x[1] for x in dser]

    # Volatilität
    lr = [math.log(closes[i] / closes[i - 1]) for i in range(1, len(closes))]
    if len(lr) >= 40:
        t["sigma_d"] = stdev(lr[-60:])
        t["sigma_quelle"] = f"Tagesschlusskurse ({min(60, len(lr))} Renditen)"
    elif len(wser) >= 30:
        wl = [math.log(wser[i][1] / wser[i - 1][1]) for i in range(1, len(wser))]
        t["sigma_d"] = stdev(wl[-26:]) / math.sqrt(5)
        t["sigma_quelle"] = "Näherung aus Wochenschlusskursen (26 Wochen)"
        t["hinweise"].append("Zu wenige Tageskurse: Volatilität aus Wochenkursen genähert.")
    else:
        t["sigma_d"] = None
        t["sigma_quelle"] = None
    t["hinweise"].append("Keine Tageshochs/-tiefs: Volatilität aus Schlusskursen statt echter ATR.")
    sd = t["sigma_d"]
    t["vola_jahr_pct"] = r2(sd * math.sqrt(252) * 100, 1) if sd else None
    if len(wser) >= 60:
        wl = [math.log(wser[i][1] / wser[i - 1][1]) for i in range(1, len(wser))]
        t["vola_1j_mittel_pct"] = r2(stdev(wl[-52:]) * math.sqrt(52) * 100, 1)
    else:
        t["vola_1j_mittel_pct"] = None

    # Gleitende Durchschnitte
    t["ma50"] = mean(closes[-50:]) if len(closes) >= 50 else None
    if len(closes) >= 200:
        t["ma200_eigen"] = mean(closes[-200:]); t["ma200_eigen_art"] = "200 Tage"
        t["ma200_steigung_pct"] = pct(mean(closes[-200:]), mean(closes[-220:-20])) if len(closes) >= 220 else None
    elif len(wser) >= 44:
        wc = [x[1] for x in wser]
        t["ma200_eigen"] = mean(wc[-40:]); t["ma200_eigen_art"] = "40 Wochen (Näherung)"
        t["ma200_steigung_pct"] = pct(mean(wc[-40:]), mean(wc[-44:-4]))
    else:
        t["ma200_eigen"] = None; t["ma200_eigen_art"] = None; t["ma200_steigung_pct"] = None
    ma200 = row.get("ma200") or t["ma200_eigen"]
    t["ma200"] = ma200
    t["abstand_ma200_pct"] = pct(P, ma200)
    st = t["ma200_steigung_pct"]
    t["ma200_richtung"] = None if st is None else ("steigend" if st > 0.5 else "fallend" if st < -0.5 else "seitwärts")
    t["ueber_ma50"] = None if t["ma50"] is None or P is None else P > t["ma50"]
    t["ma50_ueber_ma200"] = None if t["ma50"] is None or not ma200 else t["ma50"] > ma200

    # Tiefs: höhere oder tiefere?
    wt = swing(wser[-30:], "tief") if len(wser) >= 10 else []
    t["wochen_tiefs"] = wt[-3:]
    t["hoehere_tiefs_w"] = None if len(wt) < 2 else wt[-1][1] > wt[-2][1]
    # Tagesbasis: die letzten beiden Swing-Tiefs der letzten 60 Tage; zusätzlich gilt
    # als Stabilisierung, wenn der aktuelle Kurs über dem jüngsten Swing-Tief liegt.
    dt_ = swing(dser[-60:], "tief") if len(dser) >= 20 else []
    t["tages_tiefs"] = dt_[-3:]
    if len(dt_) >= 2:
        t["hoehere_tiefs_d"] = dt_[-1][1] > dt_[-2][1] and (P or 0) > dt_[-1][1]
    else:
        t["hoehere_tiefs_d"] = None

    # Performance
    def ret(n_tage):
        if len(closes) > n_tage:
            return pct(closes[-1], closes[-1 - n_tage])
        n_w = round(n_tage / 5)
        if len(wser) > n_w and P:
            return pct(P, wser[-1 - n_w][1])
        return None
    t["perf_3m_pct"] = ret(63)
    t["perf_6m_pct"] = ret(126)

    # Unterstützungen / Widerstände
    sup = []
    if ma200 and P and P > ma200 and (st or 0) > 0:
        sup.append(("200-Tage-Linie (steigend)", ma200))
    if t["ma50"] and P and P > t["ma50"]:
        sup.append(("50-Tage-Linie", t["ma50"]))
    if len(closes) >= 20:
        sup.append(("Tiefster Schluss 20 Tage", min(closes[-20:])))
    if len(closes) >= 60:
        sup.append(("Tiefster Schluss 60 Tage", min(closes[-60:])))
    for x in swing(wser[-53:], "tief"):
        sup.append((f"Wochen-Tief vom {x[0][8:10]}.{x[0][5:7]}.{x[0][:4]}", x[1]))
    if row.get("low52"):
        sup.append(("52-Wochen-Tief", row["low52"]))
    res = []
    for x in swing(wser[-53:], "hoch"):
        res.append((f"Wochen-Hoch vom {x[0][8:10]}.{x[0][5:7]}.{x[0][:4]}", x[1]))
    if len(closes) >= 20:
        res.append(("Höchster Schluss 20 Tage", max(closes[-20:])))
    if len(closes) >= 60:
        res.append(("Höchster Schluss 60 Tage", max(closes[-60:])))
    if row.get("high52"):
        res.append(("52-Wochen-Hoch", row["high52"]))
    if ma200 and P and P < ma200:
        res.append(("200-Tage-Linie (von unten)", ma200))
    sup = sorted({(round(v, 4), n) for n, v in sup if P and v < P * 0.998}, reverse=True)
    res = sorted({(round(v, 4), n) for n, v in res if P and v > P * 1.002})
    t["unterstuetzungen"] = [{"name": n, "kurs": r2(v, 2)} for v, n in sup]
    t["widerstaende"] = [{"name": n, "kurs": r2(v, 2)} for v, n in res]
    for k in ("sigma_d",):
        t[k] = None if t[k] is None else round(t[k], 5)
    for k in ("ma50", "ma200_eigen", "ma200", "abstand_ma200_pct", "ma200_steigung_pct", "perf_3m_pct", "perf_6m_pct"):
        t[k] = r2(t[k], 2)
    t["_closes"] = dser
    return t


# ---------------------------------------------------------------- Datencheck (A3)
def datencheck(row, hist, tech, heute):
    hw, status = [], "ok"
    P = row.get("price")
    dser = hist.get("d") or []
    same = [x for x in dser if x[0] == row.get("datum")]
    if P and same:
        dev = abs(pct(P, same[-1][1]))
        if dev > 2:
            status = "widerspruch"
            hw.append(f"Kurs {P} weicht {dev:.1f} % vom Tagesschluss in der Historie ({same[-1][1]}) ab.")
    if row.get("datum"):
        alt = handelstage(d(row["datum"]), heute)
        if alt > 2 and status != "widerspruch":
            status = "veraltet"
            hw.append(f"Kurs vom {row['datum']} ist {alt} Handelstage alt.")
    else:
        status = "widerspruch"; hw.append("Kein Kursdatum.")
    pe, eps = row.get("pe"), row.get("eps")
    if P and pe and eps and eps > 0:
        dev = abs(pct(P / eps, pe))
        if dev > 10:
            hw.append(f"KGV unsicher: Kurs/EPS = {P/eps:.1f}, gemeldet {pe} ({dev:.0f} % Abweichung, evtl. Währung/ADR oder Sondereffekt).")
    fpe = row.get("fpe")
    if pe and fpe and pe > 0 and fpe > 0:
        g = pe / fpe - 1
        if g > 1 or g < -0.5:
            hw.append(f"Implizites Gewinnwachstum laut KGV/Forward-KGV {g*100:+.0f} % – Sondereffekt oder Zyklus prüfen.")
    if not row.get("ma200"):
        hw.append("200-Tage-Linie fehlt in den Kursdaten" + (f", eigene Näherung ({tech['ma200_eigen_art']}) verwendet." if tech.get("ma200_eigen") else "."))
    elif tech.get("ma200_eigen"):
        dev = abs(pct(row["ma200"], tech["ma200_eigen"]))
        if dev > 3:
            hw.append(f"200-Tage-Linie: gemeldet {row['ma200']}, eigene {tech['ma200_eigen_art']} {tech['ma200_eigen']:.2f} ({dev:.1f} % Abweichung).")
    lo, hi = row.get("low52"), row.get("high52")
    if P and lo and hi and not (lo * 0.999 <= P <= hi * 1.001):
        hw.append(f"Kurs außerhalb der 52-Wochen-Spanne {lo}–{hi}; Spanne korrigieren.")
    w = {x[0]: x[1] for x in hist.get("w") or []}
    for x in dser[-60:]:
        if x[0] in w and w[x[0]] and abs(pct(x[1], w[x[0]])) > 8:
            hw.append(f"Tageskurs und bereinigter Wochenkurs am {x[0]} weichen stark ab – mögliche Kapitalmaßnahme (Split) prüfen.")
            break
    luecken = [k for k in ("rev_growth", "margin", "fpe", "pe", "ma200", "high52", "low52") if row.get(k) is None]
    if luecken:
        hw.append("Lücken: " + ", ".join(luecken) + (" (pe fehlt meist bei Verlust)" if "pe" in luecken else ""))
    if status == "ok" and (luecken or tech.get("sigma_d") is None or tech.get("tage_d", 0) < 60):
        status = "eingeschraenkt"
    if tech.get("tage_d", 0) < 60:
        hw.append(f"Nur {tech.get('tage_d', 0)} Tageskurse vorhanden.")
    return {"status": status, "hinweise": hw, "luecken": luecken}


def naechste_zahlen(sym, termine, heute):
    best = None
    for t in termine:
        if t.get("symbol") == sym and t.get("typ") in ("Quartalszahlen", "Politik", "Markt") and t.get("datum"):
            x = d(t["datum"])
            if x >= heute and (best is None or x < d(best["datum"])):
                best = t
    if not best:
        return None
    return {"datum": best["datum"], "typ": best.get("typ"), "titel": best.get("titel"),
            "tage": handelstage(heute, d(best["datum"]))}


# ---------------------------------------------------------------- Basis
def basis(data, heute):
    akt = load(os.path.join(data, "aktien.json"))["rows"]
    hist = {r["symbol"]: r for r in load(os.path.join(data, "historie.json"), {"rows": []})["rows"]}
    term = load(os.path.join(data, "termine.json"), {"rows": []})["rows"]
    snaps = {}
    for v in load(os.path.join(data, "verlauf.json"), {"rows": []})["rows"]:
        if v.get("stand") and v.get("price"):
            snaps.setdefault(v["symbol"], []).append([v["stand"], v["price"]])
    fx = (load(os.path.join(data, "fx.json"), {"rows": [{}]})["rows"] or [{}])[0]
    # Sektor-Mediane und Sektor-Performance
    sek = {}
    for r in akt:
        sek.setdefault(r["sector"], []).append(r)
    rows = []
    techs = {}
    for r in akt:
        h = hist.get(r["symbol"], {})
        t = technik(r, h, heute, snaps.get(r["symbol"]))
        techs[r["symbol"]] = t
    for r in akt:
        s = r["symbol"]; t = techs[s]
        peers = sek[r["sector"]]
        med = {k: median([p.get(k) for p in peers if (p.get(k) or 0) > 0]) for k in ("pe", "fpe")}
        p3 = median([techs[p["symbol"]]["perf_3m_pct"] for p in peers])
        p6 = median([techs[p["symbol"]]["perf_6m_pct"] for p in peers])
        dc = datencheck(r, hist.get(s, {}), t, heute)
        ev = naechste_zahlen(s, term, heute)
        tt = {k: v for k, v in t.items() if k != "_closes"}
        tt["rs_3m_vs_sektor_pp"] = r2(None if t["perf_3m_pct"] is None or p3 is None else t["perf_3m_pct"] - p3, 1)
        tt["rs_6m_vs_sektor_pp"] = r2(None if t["perf_6m_pct"] is None or p6 is None else t["perf_6m_pct"] - p6, 1)
        tt["rs_index"] = None  # S&P 500 / DAX: noch keine Indexdaten im Dashboard
        fallend = (t["abstand_ma200_pct"] is not None and t["abstand_ma200_pct"] < -10
                   and t["ma200_richtung"] == "fallend"
                   and not (t["hoehere_tiefs_d"] or t["hoehere_tiefs_w"]))
        rows.append({
            "symbol": s, "name": r.get("name"), "sector": r["sector"], "kind": r.get("kind"),
            "currency": r.get("currency"), "price": r.get("price"), "datum": r.get("datum"),
            "kennzahlen": {k: r.get(k) for k in ("pe", "fpe", "eps", "margin", "rev_growth", "mcap_mrd", "chg_1y", "high52", "low52")},
            "sektor_median": {"pe": r2(med["pe"], 1), "fpe": r2(med["fpe"], 1)},
            "technik": tt, "datencheck": dc, "naechstes_ereignis": ev,
            "fallendes_messer_technisch": fallend,
        })
    out = {"stand": heute.isoformat(), "eurusd": fx.get("kurs"), "eurusd_datum": fx.get("datum"), "rows": rows}
    save(os.path.join(data, "_pruefstand_basis.json"), out)
    return out, techs


# ---------------------------------------------------------------- Limits (A6)
def touch_p(P, L, sd, T=HORIZONT_T):
    if not (P and L and sd) or L >= P:
        return 1.0 if L and P and L >= P else None
    z = math.log(P / L) / (sd * math.sqrt(T))
    return 2 * Ncdf(-z)


def limits(b, ein, urteil, ko, eurusd):
    P = b["price"]; t = b["technik"]; sd = t.get("sigma_d")
    cur = b.get("currency") or "USD"
    out = {"kauflimit_usd": None, "kauflimit_eur": None, "kauflimit_grund": None,
           "tranche_2_usd": None, "tranche_2_eur": None, "tp1_usd": None, "tp1_eur": None,
           "tp2_usd": None, "tp2_eur": None, "invalidierung_usd": None, "invalidierung_eur": None,
           "crv": None, "ausfuehrungswahrscheinlichkeit_kauf": None,
           "erwartete_haltedauer": ein.get("erwartete_haltedauer"), "gueltig_bis": None,
           "nur_fuer_bestand": False, "nur_halbe_tranche": False,
           "handelbarkeit": ein.get("handelbarkeit"), "herleitung": None, "waehrung": cur}
    sz = {s["name"]: s for s in ein.get("szenarien") or []}
    base = (sz.get("base") or {}).get("kursziel")
    bull = sz.get("bull") or {}
    if not (P and sd and base):
        out["kauflimit_grund"] = "Zu wenige Daten für Limits (Kurs, Volatilität oder Base-Szenario fehlen)."
        return out
    marge = SICHERHEIT.get(ein.get("risikoklasse"), 0.30)
    cap = base * (1 - marge)
    sups = [(u["kurs"], u["name"]) for u in t["unterstuetzungen"]]
    ress = [(w["kurs"], w["name"]) for w in t["widerstaende"]]
    ziel_res = [v for v, n in ress if v > P * 1.03]
    tp1_roh = min([base] + ziel_res[:1]) * 0.9925
    tp1 = runde(tp1_roh, "verkauf")
    kand = [(runde(v * 1.0075, "kauf"), f"knapp über {n} ({de(v)})", v) for v, n in sups if v * 1.0075 < P]
    vk = P * math.exp(-Z_KAUF * sd * math.sqrt(HORIZONT_T))
    kand.append((runde(vk, "kauf"), f"Volatilitäts-Kandidat ({Z_KAUF}·σ über {HORIZONT_T} Tage)", None))
    kand = sorted({k for k in kand if k[0]}, key=lambda k: -k[0])
    puffer = sd * math.sqrt(5)

    def stuetze_unter(x):
        for v, n in sups:
            if v < x * 0.999:
                return v, n
        return None, None

    wahl, grund = None, []
    for L, txt, sv in kand:
        if L > cap:
            grund.append(f"{de(L)} über Bewertungsgrenze {de(cap)}")
            continue
        s_v, s_n = (sv, txt.replace("knapp über ", "")) if sv else stuetze_unter(L)
        if s_v is None:
            s_v = L * math.exp(-2 * sd * math.sqrt(HORIZONT_T)); s_n = "2·σ unter dem Limit (keine tiefere Unterstützung)"
        inv = runde(s_v * math.exp(-puffer), "stop")
        if not (tp1 and inv and tp1 > L > inv):
            grund.append(f"{de(L)}: Reihenfolge Ziel/Limit/Stopp passt nicht")
            continue
        crv = (tp1 - L) / (L - inv)
        if crv < 2:
            grund.append(f"{de(L)}: CRV {de(crv, 1)} < 2")
            continue
        wahl = dict(L=L, txt=txt, inv=inv, crv=crv, s_v=s_v, s_n=s_n)
        break
    # Bestand-only bei negativem Urteil
    if urteil in ("widersprochen", "keine_bewertung") or ko:
        out["nur_fuer_bestand"] = True
        out["kauflimit_grund"] = ("K.-o.-Kriterium: " + "; ".join(ko)) if ko else f"Urteil „{urteil}“: kein Kauflimit."
        wahl = None
    elif wahl is None:
        if all("Bewertungsgrenze" in g for g in grund) and grund:
            out["kauflimit_grund"] = f"Bewertung lässt keinen Einstieg mit Sicherheitsmarge zu (Grenze {de(cap)} = Base-Ziel {de(base)} − {de(marge*100, 1)} %)."
        else:
            out["kauflimit_grund"] = "Kein Kandidat mit CRV ≥ 2 unter der Bewertungsgrenze (" + "; ".join(grund[:3]) + ")."
    conv = (lambda x: None if x is None else round(x / eurusd, 2)) if cur == "USD" and eurusd else (lambda x: None)
    if wahl:
        L, inv = wahl["L"], wahl["inv"]
        out.update(kauflimit_usd=L, invalidierung_usd=inv, crv=round(wahl["crv"], 2))
        out["ausfuehrungswahrscheinlichkeit_kauf"] = round(touch_p(P, L, sd), 2)
        # Tranche 2 an der nächsttieferen Unterstützung, die deutlich tiefer liegt
        abstand = max(0.03, sd * math.sqrt(HORIZONT_T))
        s2, n2 = stuetze_unter(wahl["s_v"] * (1 - abstand))
        if s2:
            L2 = runde(s2 * 1.0075, "kauf")
            inv2 = runde(stuetze_unter(s2)[0] * math.exp(-puffer), "stop") if stuetze_unter(s2)[0] else runde(s2 * math.exp(-2 * puffer), "stop")
            if L2 and inv2 and L2 < L and tp1 > L2 > inv2:
                avg = (L + L2) / 2
                crv_avg = (tp1 - avg) / (avg - inv2); crv2 = (tp1 - L2) / (L2 - inv2)
                if crv_avg >= 2 and crv2 >= 2:
                    out.update(tranche_2_usd=L2, invalidierung_usd=inv2, crv=round(crv_avg, 2))
                    wahl["txt2"] = f"Tranche 2 knapp über {n2} ({de(s2)}); CRV bezogen auf den Durchschnittskurs."
        out["herleitung"] = (f"Kauflimit {de(L)}: {wahl['txt']}. Bewertungsgrenze {de(cap)} (Base-Ziel {de(base)} − {de(marge*100, 1)} % Sicherheitsmarge). "
                             f"Tägliche Schwankung σ {de(sd*100)} % ({t.get('sigma_quelle')}). Stopp-Marke unter {wahl['s_n']} abzüglich 1·σ·√5. "
                             + wahl.get("txt2", ""))
    out["tp1_usd"] = tp1  # bei nur_fuer_bestand: Hinweis für gehaltene Positionen
    pb = bull.get("wahrscheinlichkeit") or 0
    if bull.get("kursziel") and pb >= TP2_MIN_BULL and tp1:
        tp2 = runde(bull["kursziel"] * 0.9925, "verkauf")
        out["tp2_usd"] = tp2 if tp2 and tp2 > tp1 else None
    if out["nur_fuer_bestand"] and out["invalidierung_usd"] is None:
        s_v, s_n = stuetze_unter(P)
        if s_v:
            out["invalidierung_usd"] = runde(s_v * math.exp(-puffer), "stop")
    for k in ("kauflimit", "tranche_2", "tp1", "tp2", "invalidierung"):
        out[k + "_eur"] = out[k + "_usd"] if cur == "EUR" else conv(out[k + "_usd"])
    if cur == "EUR":
        for k in ("kauflimit", "tranche_2", "tp1", "tp2", "invalidierung"):
            out[k + "_usd"] = None
    return out


def setze_gueltig(lim, ev, heute):
    g = heute + dt.timedelta(days=GUELTIG_TAGE)
    if ev and ev.get("typ") == "Quartalszahlen":
        g = min(g, handelstag_vor(d(ev["datum"])))
    lim["gueltig_bis"] = g.isoformat()
    if ev and (ev.get("typ") == "Quartalszahlen" or ev.get("binaer")) and 0 <= ev.get("tage", 99) <= 5 and (lim.get("kauflimit_usd") or lim.get("kauflimit_eur")):
        lim["nur_halbe_tranche"] = True
        lim["tranche_2_usd"] = lim["tranche_2_eur"] = None


def hysterese(neu, alt, urteil_neu, urteil_alt, heute, hist):
    if not alt:
        if neu.get("kauflimit_usd") or neu.get("kauflimit_eur"):
            hist.append({"datum": heute.isoformat(), "alt": {}, "neu": _kern(neu), "grund": "Erstes Limit"})
        return neu
    if urteil_neu == urteil_alt:
        # Hysterese in der Börsenwährung entscheiden; der Euro-Wert folgt immer dem Börsenwert,
        # damit USD- und EUR-Limit nie auseinanderlaufen (Fehler bis 27.12.2026: getrennte Prüfung).
        usd = (neu.get("waehrung") or "USD") == "USD"
        for k in ("kauflimit", "tranche_2", "tp1", "tp2", "invalidierung"):
            c = "_usd" if usd else "_eur"
            a, n = alt.get(k + c), neu.get(k + c)
            if a and n and abs(n / a - 1) <= HYSTERESE:
                neu[k + c] = a
                if usd and alt.get(k + "_eur") is not None:
                    neu[k + "_eur"] = alt[k + "_eur"]
    if _kern(neu) != _kern(alt):
        hist.append({"datum": heute.isoformat(), "alt": _kern(alt), "neu": _kern(neu),
                     "grund": "Urteil geändert" if urteil_neu != urteil_alt else "Limit um mehr als 2 % verschoben"})
    return neu


def _kern(l):
    return {k: l.get(k) for k in ("kauflimit_usd", "kauflimit_eur", "tranche_2_usd", "tranche_2_eur", "tp1_usd", "tp1_eur", "tp2_usd", "tp2_eur", "invalidierung_usd", "invalidierung_eur") if l.get(k) is not None}


# ---------------------------------------------------------------- Finalize
def waehle_ereignis(a, b, heute):
    """Frühestes künftiges Ereignis aus termine.json (a) und Claude-Eingabe (b)."""
    if b and b.get("datum"):
        b = dict(b); b["tage"] = handelstage(heute, d(b["datum"]))
        if b["tage"] < 0:
            b = None
    else:
        b = None
    if a and b:
        if d(a["datum"]) == d(b["datum"]):
            # gleiches Ereignis aus termine.json und Claude-Eingabe: Binär-Markierung übernehmen
            return dict(a, binaer=bool(a.get("binaer") or b.get("binaer")))
        return a if d(a["datum"]) < d(b["datum"]) else b
    return a or b


def urteil_aus(score, ko, dc_status, ein):
    if dc_status == "widerspruch":
        return "keine_bewertung"
    if ko:
        return ein.get("ko_urteil") or "widersprochen"
    if score is None:
        return "keine_bewertung"
    return "bestaetigt" if score >= 70 else "eingeschraenkt" if score >= 50 else "widersprochen"


def kalibrierung(szen, P, sd, cur_conv):
    if not (szen and P and sd):
        return {"jahresvola_pct": None, "spanne_in_sigma": None, "ok": None}
    z = {s["name"]: s.get("kursziel") for s in szen}
    lo = z.get("tail") or z.get("bear"); hi = z.get("bull")
    vj = sd * math.sqrt(252)
    if not (lo and hi and lo > 0):
        return {"jahresvola_pct": round(vj * 100, 1), "spanne_in_sigma": None, "ok": None}
    halb = (math.log(hi / P) - math.log(lo / P)) / 2  # Tail zählt bei spekulativen Werten zur Spanne
    x = halb / vj
    return {"jahresvola_pct": round(vj * 100, 1), "spanne_in_sigma": round(x, 2),
            "ok": 0.9 <= x <= 1.8,
            "hinweis": None if 0.9 <= x <= 1.8 else ("Szenarien enger als die historische Schwankung" if x < 0.9 else "Szenarien weiter als 1,8 σ")}


def selbstpruefung(e, lim, kal):
    f = []
    sz = e.get("szenarien") or []
    if sz:
        if round(sum(s.get("wahrscheinlichkeit", 0) for s in sz)) != 100:
            f.append("Szenario-Wahrscheinlichkeiten ergeben nicht 100")
        z = {s["name"]: s.get("kursziel") for s in sz}
        if not (z.get("bear") and z.get("base") and z.get("bull") and z["bear"] < z["base"] < z["bull"]):
            f.append("Kursziele nicht Bear < Base < Bull")
        if any(not s.get("schaetzung") and not s.get("quelle") for s in sz):
            f.append("Szenario ohne Quelle/Schätzungs-Markierung")
    else:
        f.append("Keine Szenarien")
    k = lim.get("kauflimit_usd") or lim.get("kauflimit_eur")
    if k:
        cur = "_usd" if lim.get("kauflimit_usd") else "_eur"
        if not (lim["tp1" + cur] > k > lim["invalidierung" + cur]):
            f.append("tp1 > Kauflimit > Invalidierung verletzt")
        if (lim.get("crv") or 0) < 2:
            f.append("CRV < 2")
    if kal.get("ok") is False and not e.get("kalibrierung_begruendung"):
        f.append("Kalibrierung verletzt ohne Begründung")
    if not e.get("gegenthese"):
        f.append("Keine Gegenthese")
    if not e.get("negativ_suche"):
        f.append("Keine dokumentierte Suche nach negativen Informationen")
    q = e.get("quellenbewertung") or []
    if q:
        schwach = sum(1 for x in q if x.get("konfidenz") in ("D", "E"))
        if schwach > len(q) / 2:
            f.append("Urteil stützt sich überwiegend auf Konfidenz D/E")
    return f


def finalize(data, eingaben, heute):
    B, techs = basis(data, heute)
    fx = B["eurusd"]
    alt = {r["symbol"]: r for r in (load(os.path.join(data, "pruefstand.json"), {"rows": []}) or {"rows": []})["rows"]}
    ein = {}
    if eingaben and os.path.isdir(eingaben):
        for fn in os.listdir(eingaben):
            if fn.endswith(".json"):
                e = load(os.path.join(eingaben, fn))
                ein[e["symbol"]] = e
    rows, fehler = [], {}
    for b in B["rows"]:
        s = b["symbol"]
        if s in ein:
            e, tiefe = ein[s], "voll"
        elif s in alt:
            e, tiefe = alt[s], "delta"
        else:
            continue
        cur = b.get("currency")
        # Szenarien: Kursziele in Kurswährung (kursziel) -> usd/eur-Felder
        szen = []
        for sc in e.get("szenarien") or []:
            sc = dict(sc)
            kz = sc.get("kursziel") or (sc.get("kursziel_usd") if cur == "USD" else sc.get("kursziel_eur"))
            sc["kursziel"] = kz
            if cur == "USD":
                sc["kursziel_usd"] = kz; sc["kursziel_eur"] = round(kz / fx, 2) if fx and kz else None
            else:
                sc["kursziel_eur"] = kz; sc["kursziel_usd"] = None
            szen.append(sc)
        e = dict(e); e["szenarien"] = szen
        ts = {}
        score = 0
        for k, mx in TEILE:
            x = dict((e.get("teilscores") or {}).get(k) or {})
            x["max"] = mx
            p = x.get("punkte")
            if p is None:
                score = None
            else:
                x["punkte"] = max(0, min(mx, p))
                if score is not None:
                    score += x["punkte"]
            ts[k] = x
        ko = list(e.get("ko_kriterien") or [])
        if b["fallendes_messer_technisch"] and e.get("revisionen") == "negativ" and not any("Fallendes Messer" in k for k in ko):
            ko.append("Fallendes Messer: >10 % unter fallender 200-Tage-Linie, sinkende Schätzungen, kein höheres Tief")
        if b["datencheck"]["status"] == "widerspruch":
            ko.append("Datenwiderspruch (Kurs passt nicht zur Historie)")
        urteil = urteil_aus(score, ko, b["datencheck"]["status"], e)
        lim = limits(b, e, urteil, ko, fx)
        ev = waehle_ereignis(b["naechstes_ereignis"], e.get("naechstes_ereignis"), heute)
        setze_gueltig(lim, ev, heute)
        if b["datencheck"]["status"] == "veraltet" and (lim.get("kauflimit_usd") or lim.get("kauflimit_eur")):
            lim["warnung"] = "Kursdaten veraltet – Limit vor der Order prüfen."
        lh = list((alt.get(s) or {}).get("limit_historie") or [])
        lim = hysterese(lim, (alt.get(s) or {}).get("limits"), urteil, (alt.get(s) or {}).get("urteil"), heute, lh)
        kal = kalibrierung(szen, b["price"], b["technik"].get("sigma_d"), None)
        fv = sum((sc.get("wahrscheinlichkeit") or 0) / 100 * (sc.get("kursziel") or 0) for sc in szen) if szen else None
        f = selbstpruefung(e, lim, kal) if tiefe == "voll" else []
        if f:
            fehler[s] = f
            urteil = "keine_bewertung"
            for k in list(lim):
                if k.startswith(("kauflimit_", "tranche_2_")) and k != "kauflimit_grund":
                    lim[k] = None
            lim["kauflimit_grund"] = "Selbstprüfung nicht bestanden: " + "; ".join(f)
        stand_voll = heute.isoformat() if tiefe == "voll" else (e.get("stand_voll") or e.get("stand"))
        warn = []
        if ev and ev.get("tage") is not None and ev["tage"] <= 10:
            tg = "heute" if ev["tage"] == 0 else ("in 1 Handelstag" if ev["tage"] == 1 else f"in {ev['tage']} Handelstagen")
            warn.append(f"Zahlen {tg}" if ev.get("typ") == "Quartalszahlen" else f"{ev.get('kurz') or 'Ereignis'} {tg}")
        if b["datencheck"]["status"] in ("widerspruch", "veraltet", "eingeschraenkt") and b["datencheck"]["status"] != "eingeschraenkt":
            warn.append("Daten unsicher")
        if (e.get("tipp_pruefung") or {}).get("these_status") == "unbestaetigt":
            warn.append("These unbestätigt")
        if e.get("verwaesserungsrisiko"):
            warn.append("Verwässerungsrisiko")
        if any("Fallendes Messer" in k for k in ko) or b["fallendes_messer_technisch"]:
            warn.append("Fallendes Messer")
        tt = d(stand_voll) if stand_voll else heute
        if (heute - tt).days >= 7:
            warn.append("Volle Prüfung älter als 7 Tage")
        row = {
            "symbol": s, "stand": heute.isoformat(), "stand_voll": stand_voll, "analyse_tiefe": tiefe,
            "kurs": b["price"], "kurs_datum": b["datum"], "waehrung": cur,
            "datencheck": {"status": b["datencheck"]["status"], "hinweise": b["datencheck"]["hinweise"]},
            "urteil": urteil, "urteil_kurz": e.get("urteil_kurz"), "pruefscore": score,
            "signal_alt": signal(b["technik"].get("abstand_ma200_pct")),
            "teilscores": ts, "ko_kriterien": ko, "langfrist": e.get("langfrist"),
            "pre_mortem": e.get("pre_mortem") or [], "bull_bedingungen": e.get("bull_bedingungen") or [],
            "gegenthese": e.get("gegenthese"), "kill_kriterien": e.get("kill_kriterien") or [], "ko_urteil": e.get("ko_urteil"),
            "bias_check": e.get("bias_check"), "naechstes_ereignis": ev, "warnchips": warn,
            "risikoklasse": e.get("risikoklasse"), "revisionen": e.get("revisionen"),
            "verwaesserungsrisiko": e.get("verwaesserungsrisiko", False),
            "limits": lim, "limit_historie": lh[-20:],
            "szenarien": szen, "fair_value_gewichtet": round(fv, 2) if fv else None,
            "fair_value_gewichtet_usd": round(fv, 2) if fv and cur == "USD" else None,
            "kalibrierung": kal, "kalibrierung_begruendung": e.get("kalibrierung_begruendung"),
            "dividende": e.get("dividende"),
            "technik": {k: b["technik"].get(k) for k in ("sigma_d", "vola_jahr_pct", "vola_1j_mittel_pct", "ma50", "ma200", "ma200_richtung", "ma200_steigung_pct", "abstand_ma200_pct", "hoehere_tiefs_d", "hoehere_tiefs_w", "perf_3m_pct", "perf_6m_pct", "rs_3m_vs_sektor_pp", "rs_6m_vs_sektor_pp")},
            "quellenbewertung": e.get("quellenbewertung") or [], "tipp_pruefung": e.get("tipp_pruefung"),
            "negativ_suche": e.get("negativ_suche"), "selbstkritik": e.get("selbstkritik"),
        }
        rows.append(row)
    meta = [{"label": "Erstellt", "value": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")},
            {"label": "Methode", "value": VERSION + ": Datencheck, Quellenbewertung, Red-Team-Prüfung, Limits, Szenarien"},
            {"label": "EUR/USD", "value": f"{fx} ({B.get('eurusd_datum')})"},
            {"label": "Hinweis", "value": "Bewertungen, Limits und Szenarien sind Einschätzungen von Claude auf Basis der genannten Quellen und Annahmen, keine Anlageberatung und keine Garantie."}]
    save(os.path.join(data, "pruefstand.json"), {"rows": rows, "meta": meta})
    # Verlauf (C4)
    vpath = os.path.join(data, "pruefstand_verlauf.json")
    v = load(vpath, {"rows": [], "meta": [{"label": "Inhalt", "value": "Ein Schnappschuss je Tag und Aktie: Urteil, Score, Limits, Szenario-Wahrscheinlichkeiten, Kurs – Grundlage der Erfolgsmessung"}]})
    v["rows"] = [x for x in v["rows"] if x["stand"] != heute.isoformat()]
    for r in rows:
        l = r["limits"]; c = "_eur" if r["waehrung"] == "EUR" else "_usd"
        v["rows"].append({"stand": heute.isoformat(), "symbol": r["symbol"], "urteil": r["urteil"], "pruefscore": r["pruefscore"],
                          "kauflimit": l.get("kauflimit" + c), "tp1": l.get("tp1" + c), "invalidierung": l.get("invalidierung" + c),
                          "p": {s["name"]: s.get("wahrscheinlichkeit") for s in r["szenarien"]},
                          "ziele": {s["name"]: s.get("kursziel") for s in r["szenarien"]},
                          "kurs": r["kurs"], "kurs_datum": r["kurs_datum"], "signal_alt": r["signal_alt"], "tiefe": r["analyse_tiefe"]})
    save(vpath, v)
    return rows, fehler


def signal(ab):
    if ab is None:
        return None
    return "Abwarten" if ab < -10 else "Einstieg denkbar" if ab <= 3 else "Auf Rücksetzer warten" if ab <= 10 else "Nicht hinterherlaufen"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("modus", choices=["basis", "finalize"])
    ap.add_argument("--data", default="data")
    ap.add_argument("--eingaben", default="pruefstand_eingaben")
    ap.add_argument("--heute", default=None)
    a = ap.parse_args()
    heute = d(a.heute) if a.heute else dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).date()
    if a.modus == "basis":
        B, _ = basis(a.data, heute)
        print(f"basis: {len(B['rows'])} Aktien -> {a.data}/_pruefstand_basis.json")
    else:
        rows, fehler = finalize(a.data, a.eingaben, heute)
        print(f"finalize: {len(rows)} Werte ({sum(r['analyse_tiefe']=='voll' for r in rows)} voll)")
        for s, f in fehler.items():
            print("  Selbstprüfung", s, ":", "; ".join(f))


if __name__ == "__main__":
    main()
