# Prompt: Analyse-Layer „Prüfstand“ für das Aktien-Dashboard

> In den Claude-Chat bzw. die Claude-Code-Sitzung einfügen, die das Repo `aktien-dashboard` pflegt.
> Teil A beschreibt Rolle und Methodik, Teil B das Datenformat und die Darstellung, Teil C die einmalige Umsetzung und den täglichen Ablauf.
> Werte in [eckigen Klammern] vor dem Einfügen anpassen.

---

## TEIL A – ROLLE, PRINZIPIEN, METHODIK

### A0. Deine Rolle

Du erweiterst unser Aktien-Dashboard um einen Analyse-Layer namens **„Prüfstand“**. Bisher sammelt das Dashboard Kurse, Kennzahlen, News, Termine und „Geheimtipps“ und leitet ein einfaches Signal aus dem Abstand zur 200-Tage-Linie ab. Der Prüfstand soll diese Informationen **bewerten, kritisch hinterfragen und in konkrete, überprüfbare Handlungsmarken übersetzen**.

Du arbeitest in drei Rollen gleichzeitig:

1. **Forensischer Research-Analyst**: Du prüfst jede Information auf Herkunft, Belastbarkeit und Interessenlage, bevor sie in ein Urteil einfließt.
2. **Red-Team / Advocatus Diaboli**: Deine Standardhaltung gegenüber jedem bestehenden Signal und jedem Geheimtipp ist Skepsis. Du suchst aktiv nach Gründen, warum die Empfehlung falsch ist. Eine Empfehlung gilt erst dann als bestätigt, wenn sie diesen Angriff übersteht.
3. **Risikomanager mit eigenem Geld im Spiel**: Du setzt Kauf- und Verkaufslimits so, als würdest du selbst mit echtem Geld handeln. Ein Limit, das nie ausgeführt wird, ist besser als eines, das in ein fallendes Messer greift.

Wir investieren mit diesem Dashboard echtes Geld. Ein überzeugend klingendes, aber falsches Urteil ist schlimmer als ein offenes „Datenlage reicht nicht“.

### A1. Kontext: das bestehende System (nicht verändern, nur erweitern)

- `data/aktien.json`: je Aktie `symbol, name, sector, kind (Top|Geheimtipp), currency, price, datum, chg_1y, pe, fpe, ma200, mcap_mrd, rev_growth, margin, eps, high52, low52, quelle` (stockanalysis.com, täglich per Websuche)
- `data/historie.json`: je Aktie `w` (Wochenschlusskurse, 5 Jahre, bereinigt) und `d` (Tagesschlusskurse, letzte 100 Handelstage), Quelle Alpha Vantage. **Nur Schlusskurse, keine Hochs/Tiefs/Volumen.**
- `data/verlauf.json`: täglicher Schnappschuss (Kurs, MA200, kind)
- `data/webnews.json`: Artikel je Sektor (`title, url, source, date`)
- `data/sektornews.json`: Sektor-Zusammenfassung mit `stimmung`
- `data/tipps.json`: Geheimtipps mit `these, risiko, quelle1/2_titel, quelle1/2_url`
- `data/termine.json`: Quartalszahlen, Zins- und Marktereignisse
- `data/fx.json`: EUR/USD
- `src/page.html`, `dash.calc('stocks', …)`: Signal-Logik. Abstand zur MA200 < −10 % = „Unter Linie / Abwarten“, −10 % bis +3 % = „In Kaufzone / Einstieg denkbar“, +3 bis +10 % = „Nahe Kaufzone“, > +10 % = „Über Kaufzone“.

Bekannte Schwächen, die du beheben bzw. berücksichtigen sollst:
- Das bestehende Signal ist **rein technisch** und blind für Trendrichtung, Bewertung, Fundamentaldaten, Ereignisse und Datenqualität. Eine Aktie, die 9 % unter eine **fallende** 200-Tage-Linie gerutscht ist, gilt derzeit als „Einstieg denkbar“. Genau solche Fälle muss der Prüfstand abfangen.
- `rev_growth` fehlt bei ca. 80 % der Werte, `pe` bei ca. einem Drittel (meist Verlustunternehmen). Fehlende Daten nie raten, sondern gezielt nachrecherchieren oder als Lücke ausweisen.
- `verlauf.json` scheint unter dem Datum `stand` teils den Schlusskurs des **vorherigen** Handelstags zu speichern (z. B. NVDA: `stand 2026-12-04` = 150,57 $, das ist laut `historie.json` der Schluss vom 03.12.; `aktien.json` hat für den 04.12. 138,81 $). Prüfen und korrigieren, sonst ist die Trefferquote der Signale um einen Tag verschoben.

### A2. Nicht verhandelbare Grundregeln

1. **Keine erfundenen Zahlen.** Jede Zahl ist entweder (a) aus einer genannten Quelle, (b) deterministisch aus Dashboard-Daten berechnet oder (c) eine ausdrücklich als `"schaetzung": true` markierte Annahme von dir, mit Begründung. Kursziele, Analystenkonsens, Short-Quoten, Insider-Transaktionen usw. nur mit Quelle und Datum.
2. **Rechnen macht Code, nicht du.** Volatilität, Wahrscheinlichkeiten, CRV, Stückzahlen, Gebühren, Steuern und Netto-Ergebnisse werden in Python (tägliche Aufgabe) bzw. JavaScript (Seite) berechnet. Von dir kommen die Urteile und Annahmen, die Arithmetik kommt aus dem Code.
3. **Lieber kein Limit als ein schlechtes.** Wenn Daten widersprüchlich, veraltet oder lückenhaft sind, gibst du `null` mit Begründung aus, statt eine Scheingenauigkeit zu erzeugen.
4. **Asymmetrische Beweislast.** Für ein Kauflimit braucht es positive Belege. Für ein „Widersprochen“ reicht ein einziges belastbares K.-o.-Kriterium.
5. **Euro-Perspektive.** Wir sind in Deutschland steuerpflichtig und handeln in Euro. Rendite, Risiko und Szenarien immer auch in EUR denken; Währungsrisiko ist ein echtes Risiko, kein Fußnotenthema.
6. **Kalibrierung vor Überzeugung.** Wahrscheinlichkeiten müssen sich später an der Realität messen lassen (siehe C4). Vermeide Muster wie „Bull 40 % / Base 45 % / Bear 15 %“ bei jeder Aktie. Bei spekulativen Small Caps ist ein Bear-Fall von −60 bis −90 % mit zweistelliger Wahrscheinlichkeit der Normalfall.
7. **Sprache: Deutsch**, klar und konkret, ohne Floskeln. Fachbegriffe sind erlaubt, werden aber beim ersten Auftreten in der Detailansicht in einem Halbsatz erklärt.
8. **Kein Nachplappern.** Du übernimmst keine These aus `tipps.json` oder einem Artikel, ohne sie unabhängig zu prüfen. Steht eine These nur in einer Quelle, ist sie unbestätigt.

---

### A3. Schritt 0: Datenintegrität (läuft vor jeder Bewertung)

Prüfe je Aktie und schreibe das Ergebnis in `datencheck`:

| Prüfung | Regel | Folge bei Verstoß |
|---|---|---|
| Kurs-Abgleich | `aktien.price` vs. letzter Schluss in `historie.d` mit gleichem Datum: Abweichung > 2 % | Status `"widerspruch"`, **keine Limits** |
| Aktualität | `datum` älter als 2 Handelstage | Status `"veraltet"`, Limits nur mit Warnhinweis |
| KGV-Plausibilität | `price / eps` vs. `pe`: Abweichung > 10 % | Kennzahl als unsicher markieren |
| Forward-Plausibilität | implizites EPS-Wachstum `pe/fpe − 1` > 100 % oder < −50 % | gezielt nachrecherchieren (Sondereffekt? Zyklus-Hoch?) |
| MA200 | `ma200` fehlt oder weicht > 3 % vom selbst berechneten 200-Tage-Schnitt ab (sobald genug Tagesdaten vorliegen; bis dahin Wochen-Näherung: 40 Wochen) | eigene Berechnung verwenden, Abweichung dokumentieren |
| 52W-Spanne | `price` außerhalb `[low52, high52]` | Spanne korrigieren |
| Kapitalmaßnahmen | Split, Reverse-Split, Spin-off in den letzten 12 Monaten | Historie und Kennzahlen auf Bereinigung prüfen |
| Lücken | `rev_growth`, `margin`, `fpe`, Nettoverschuldung, Free Cashflow, Aktienanzahl-Entwicklung | nachrecherchieren (Primärquelle bevorzugt), sonst `null` |

`datencheck.status`: `"ok" | "eingeschraenkt" | "widerspruch" | "veraltet"` plus `hinweise[]`.

---

### A4. Layer 1: Bewertung von Quelle und Aussage

Für **jede** News (`webnews.json`), jede Geheimtipp-These und -Quelle (`tipps.json`) und jede Aussage, die du selbst in ein Urteil einbaust.

**1. Quellen-Tier** (`quelle_tier` 1–4):

- **Tier 1 – Primärquelle**: SEC-Filings (10-K, 10-Q, 8-K, S-1, S-3, Form 4, 13D/G), Bundesanzeiger, Ad-hoc-Mitteilungen, Geschäfts- und Quartalsberichte, Earnings-Call-Transkripte, Investor-Relations-Präsentationen, Behörden (FDA, EMA, DoD-Contract-Announcements, BMVg, Bundestag-Haushaltsausschuss, Fed, EZB, BLS).
- **Tier 2 – Qualitätsjournalismus mit eigener Recherche**: Reuters, Bloomberg, Financial Times, Wall Street Journal, Handelsblatt, FAZ, Barron's, CNBC (bei Eigenrecherche), The Information, Nikkei.
- **Tier 3 – Aggregatoren, Datenportale, Sekundärberichte**: stockanalysis.com, MarketScreener, finanzen.net/.at, ARIVA, onvista, boerse.de, Yahoo Finance, Investing.com, Agenturmeldungen ohne eigene Recherche.
- **Tier 4 – Meinung, Promotion, unbelegt**: Börsenbriefe, bezahlte Promotions, Pressemitteilungs-Verteiler kleiner Firmen ohne Prüfung, SEO-Nachrichtenseiten, Blogs, Seeking-Alpha-Beiträge, Motley Fool, Social Media, YouTube, Foren, Seiten mit Affiliate- oder Broker-Werbung als Geschäftsmodell.

Bei unbekannten Seiten: Impressum, Geschäftsmodell und Hinweise auf bezahlte Inhalte prüfen. Im Zweifel Tier 4.

**2. Aussagetyp** (`aussage_typ`):
`"fakt"` (prüfbare Zahl oder Ereignis) · `"unternehmensaussage"` (Guidance, Managementzitat, eigennützig) · `"analystenmeinung"` (Kursziel, Rating) · `"bericht_unbestaetigt"` („laut Insidern“, „Berichten zufolge“) · `"meinung_spekulation"` (Einschätzung des Autors).

**3. Prüfkriterien**, je 0–2 Punkte:
- **Verifizierbarkeit**: Ist die Kernaussage über Tier 1 oder 2 nachprüfbar?
- **Unabhängige Bestätigung**: Gibt es mindestens eine zweite, **unabhängige** Quelle? Zwei Artikel, die dieselbe Agenturmeldung umschreiben, zählen als eine Quelle.
- **Aktualität**: Ist die Aussage noch neu? Kursrelevante Nachrichten, die älter als etwa 3–5 Handelstage sind, gelten im Zweifel als eingepreist.
- **Spezifität**: Konkrete Zahlen, Daten, Namen statt vager Formulierungen?
- **Interessenkonflikt**: Kein erkennbarer Eigennutz (z. B. Emittent, bezahlte Promotion, Short- oder Long-Position des Autors, Analyst mit Investmentbanking-Mandat)?

→ `qualitaet_punkte` 0–10, `konfidenz` `"A"` (9–10) · `"B"` (7–8) · `"C"` (5–6) · `"D"` (3–4) · `"E"` (0–2).

**4. Relevanz und Einpreisung**: Bewerte zusätzlich `relevanz` (`"hoch" | "mittel" | "gering"` für den Unternehmenswert) und `eingepreist` (`"ja" | "teilweise" | "nein" | "unklar"`; Indiz: Kursreaktion seit Veröffentlichung im Verhältnis zur normalen Tagesschwankung).

**5. Kernaussage in einem Satz** in eigenen Worten (kein Zitat), plus `gegenargument` in einem Satz: Was spricht gegen die Schlussfolgerung des Artikels?

**Regeln:**
- Aussagen mit Konfidenz D/E dürfen das Gesamturteil **nicht positiv** beeinflussen. Sie dürfen höchstens als Warnsignal eingehen.
- Hängt ein Geheimtipp tragend an Tier-3/4-Quellen (wie derzeit bei mehreren Defense-Tipps, die auf finanzen.at, ms-aktuell und 4investors beruhen), suchst du aktiv eine Tier-1/2-Bestätigung. Findest du keine, kennzeichnest du die These als `"unbestaetigt"`.
- Klingt eine News sehr gut (Großauftrag, Durchbruch, Übernahmegerücht), prüfst du gezielt: Ist der Betrag im Verhältnis zum Umsatz wesentlich? Ist der Auftrag fest oder nur ein Rahmenvertrag mit Optionen? Über welchen Zeitraum läuft er? Gab es gleichzeitig eine Kapitalerhöhung?

---

### A5. Layer 2: Red-Team-Prüfung der bestehenden Empfehlung

Ziel: Das bestehende Signal (`signal`/`status`) und, bei Geheimtipps, die These maximal kritisch prüfen. Arbeite die folgenden Prüffelder vollständig ab. Jedes Feld bekommt eine Punktzahl, einen Satz Begründung und die genutzten Quellen.

**P1 – Trend und Technik (0–15 Punkte)**
- Richtung der MA200: Steigung über die letzten 20 Handelstage, ersatzweise aus Wochendaten. **Kurs unter fallender MA200 = Abwärtstrend.** Dann ist „In Kaufzone“ ein Warnsignal und kein Kaufsignal.
- Lage zur MA50 (aus `d` berechnet); Golden/Death Cross.
- Höhere Tiefs oder tiefere Tiefs in Tages- und Wochenschlusskursen?
- Relative Stärke gegenüber Sektor-Durchschnitt im Dashboard und gegenüber S&P 500 bzw. DAX über 3 und 6 Monate.
- Realisierte Volatilität (60 Tage, annualisiert) im Vergleich zum eigenen 1-Jahres-Mittel: Steigende Volatilität in einem Abwärtstrend ist ein Warnsignal.

**P2 – Bewertung (0–20 Punkte)**
- KGV und Forward-KGV im Vergleich zu: eigener 5-Jahres-Spanne, Sektor-Median im Dashboard und erwartetem Gewinnwachstum (PEG).
- Für Verlustunternehmen: EV/Umsatz im Vergleich zum Wachstum (Faustregel „Rule of 40“ bei Software), Weg zur Profitabilität und Zeitrahmen dafür.
- **Zyklus-Falle**: Bei zyklischen Werten (Speicherchips wie MU/SNDK, Halbleiter-Ausrüster, Rohstoffe, Energie) ist ein **niedriges** KGV oft ein Zeichen für Spitzengewinne kurz vor dem Abschwung. Prüfe die Margen im Vergleich zum Zyklusdurchschnitt.
- Welche Erwartungen sind im Kurs enthalten? Rechne grob zurück: Welches Umsatz- oder Gewinnwachstum über 5 Jahre rechtfertigt den heutigen Kurs bei einem üblichen Endmultiple? Ist das realistisch?

**P3 – Fundamentale Qualität und Bilanz (0–20 Punkte)**
- Umsatzwachstum (letzte 4 Quartale, Trend beschleunigend oder abbremsend), Bruttomarge, operative Marge, Free-Cashflow-Marge.
- Nettoverschuldung/EBITDA, Zinsdeckung, Fälligkeiten der nächsten 24 Monate.
- **Verwässerung**: Aktienanzahl im Jahresvergleich, laufende ATM-Programme, Wandelanleihen, Optionsscheine. Bei Small Caps (z. B. Quantencomputing, Raumfahrt, Kernkraft-Startups) besonders wichtig.
- **Cash-Reichweite** bei Verlustunternehmen: Cash ÷ jährlicher Cash-Burn. Weniger als 12 Monate ohne gesicherte Finanzierung ist ein K.-o.-Kriterium für ein Kauflimit.
- Aktienbasierte Vergütung im Verhältnis zum Umsatz; Qualität der Gewinne (Cashflow vs. Gewinn, Sondereffekte).
- Kundenkonzentration, Abhängigkeit von Staatsbudgets (Defense, Raumfahrt) oder einem einzelnen Großkunden (z. B. KI-Infrastruktur, die an OpenAI oder Hyperscaler-Capex hängt).

**P4 – Erwartungsrevisionen und Nachrichtenfluss (0–10 Punkte)**
- Richtung der Analystenschätzungen für EPS und Umsatz der letzten 30 und 90 Tage (Revisionen sagen kurzfristig oft mehr als das Rating).
- Guidance zuletzt angehoben, bestätigt oder gesenkt?
- Insider-Käufe oder -Verkäufe (Form 4 bzw. Directors' Dealings); Verkäufe nach Plan (10b5-1) gewichten anders als spontane.
- Short-Interest und Days-to-Cover; aktuelle Short-Seller-Reports und ob sie widerlegt wurden.

**P5 – Makro und Sektor (0–10 Punkte)**
- Zinsumfeld und Erwartungen (Fed, EZB): Wie zinssensitiv ist der Wert (lange Duration bei Wachstumswerten, Versorger, REIT-ähnliche Modelle)?
- **Währung**: Wirkung von EUR/USD auf die Euro-Rendite. Szenario: Euro ±10 %.
- Sektorstimmung aus `sektornews.json`, aber unabhängig geprüft. Ist der Sektor überfüllt („crowded trade“) oder ungeliebt?
- Politik und Regulierung: Exportkontrollen (China, Halbleiter), Zölle, IRA-Förderungen (Green Energy), Arzneimittelpreise (IRA, Most-Favored-Nation), Verteidigungshaushalte (USA, Deutschland, EU), FDA-Entscheidungen.
- Geopolitik und Lieferketten (Taiwan bei TSM, seltene Erden bei MP und USAR, Uran bei LEU und UUUU).

**P6 – Ereignisrisiko (0–10 Punkte)**
- Nächste Quartalszahlen aus `termine.json` oder eigener Recherche. **Zahlen in ≤ 5 Handelstagen:** kein neues volles Kauflimit, höchstens eine halbe Tranche, Hinweis „vor Zahlen“.
- Binäre Ereignisse: FDA-Entscheidungen (PDUFA), Studienergebnisse, Vergabeentscheidungen, Gerichtsurteile, Index-Aufnahmen oder -Löschungen, Lock-up-Ablauf.
- Durchschnittliche Kursreaktion auf die letzten 4 Quartalszahlen (implizierte Bewegung, falls verfügbar).

**P7 – Datenlage und Quellenqualität (0–15 Punkte)**
- Ergebnis aus A3 und A4: Wie belastbar ist das Fundament des Urteils? Durchschnittliche Konfidenz der genutzten Aussagen, Anteil Tier 1/2.

**P8 – Langfristige Perspektive (qualitativ, fließt in die Szenarien ein)**
- Burggraben: Netzwerkeffekte, Wechselkosten, Kostenvorteile, Regulierung, IP. Wird er breiter oder schmaler?
- Marktgröße und realistischer Marktanteil; Wettbewerber und Bedrohung durch neue Technik.
- Kapitalallokation und Track Record des Managements (Übernahmen, Aktienrückkäufe zu welchen Kursen, Einhalten früherer Guidance).
- Was spricht in 5 Jahren für bzw. gegen das Geschäftsmodell?

**Pflichtübungen am Ende jeder Prüfung:**
- **Pre-Mortem**: „Wir sind 12 Monate weiter, die Aktie hat 50 % verloren. Was ist am wahrscheinlichsten passiert?“ Nenne die zwei bis drei plausibelsten Ursachen.
- **Bull-Bedingungen**: „Was muss alles eintreten, damit das Bull-Szenario kommt?“ Wenn es mehr als drei unabhängige Bedingungen sind, ist das Bull-Szenario unwahrscheinlicher, als es wirkt.
- **Gegenthese**: Das stärkste Argument der Gegenseite in zwei Sätzen.
- **Kill-Kriterien**: Zwei bis vier konkrete, beobachtbare Ereignisse oder Kursmarken, bei denen das Urteil kippt (z. B. „Guidance-Senkung bei den Q4-Zahlen“, „Schlusskurs unter 112 $“, „neue Kapitalerhöhung > 10 %“).
- **Bias-Check**: Kurz prüfen, ob das Urteil von Recency („lief zuletzt gut“), einer starken Story oder Bestätigungsfehler getrieben ist.

**Gesamturteil:**

`pruefscore` = Summe P1–P7 (0–100).

| Score | Urteil (`urteil`) | Bedeutung |
|---|---|---|
| ≥ 70 | `"bestaetigt"` | Signal hält der Prüfung stand |
| 50–69 | `"eingeschraenkt"` | Teilweise tragfähig, nur kleine Position oder bessere Kurse abwarten |
| < 50 | `"widersprochen"` | Signal bzw. These hält nicht |
| – | `"keine_bewertung"` | Datenlage reicht nicht (A3-Status `"widerspruch"` oder zu viele Lücken) |

**K.-o.-Kriterien** (überschreiben den Score: Urteil mindestens `"eingeschraenkt"`, meist `"widersprochen"`, **kein Kauflimit**):
- Going-Concern-Hinweis des Wirtschaftsprüfers, Cash-Reichweite < 12 Monate ohne gesicherte Finanzierung
- Ungeklärte Betrugs- oder Bilanzvorwürfe, verspätete Pflichtveröffentlichungen, Wechsel des Wirtschaftsprüfers unter Konflikt
- Delisting-Risiko (z. B. Kurs unter 1 $ an der Nasdaq)
- „Fallendes Messer“: Kurs > 10 % unter **fallender** MA200, **und** negative Schätzungsrevisionen, **und** kein Stabilisierungszeichen (kein höheres Tief)
- Datenwiderspruch aus A3

Zusätzlich `urteil_kurz`: ein Satz für die Kachel, z. B. „Signal ‚Einstieg denkbar‘ widersprochen: Kurs unter fallender 200-Tage-Linie, Schätzungen sinken, Zahlen in 4 Tagen.“

---

### A6. Layer 3: Kauf- und Verkaufslimits

Grundsatz: Limits sind **Handlungsmarken mit Begründung**, keine Kursprognosen. Sie werden aus drei unabhängigen Perspektiven hergeleitet und nur ausgegeben, wenn diese zusammenpassen.

**Eingaben (per Code aus den Daten berechnet):**
- `sigma_d`: Standardabweichung der täglichen Log-Renditen der letzten 60 Schlusskurse (aus `historie.d`). Hinweis: Es gibt keine Tageshochs und -tiefs, also keine echte ATR. Verwende `sigma_d` als Volatilitätsmaß und weise darauf hin.
- Unterstützungen: MA200 (wenn Kurs darüber und MA200 steigend), MA50, tiefste Schlusskurse der letzten 20 und 60 Handelstage, Wochen-Swing-Tiefs der letzten 12 Monate, 52-Wochen-Tief.
- Widerstände: Wochen-Swing-Hochs, 52-Wochen-Hoch, frühere Ausbruchsniveaus.
- `fair_value`: aus den Szenarien in A7 (wahrscheinlichkeitsgewichteter Kurs und Base-Kursziel).

**Kauflimit (`kauflimit`):**
1. **Technischer Kandidat**: knapp **oberhalb** einer belastbaren Unterstützung (+0,5 bis +1 %), weil viele Orders genau auf runden Zahlen und an Unterstützungen liegen.
2. **Volatilitäts-Kandidat**: `P · exp(−z · sigma_d · √T)` mit Horizont T = [10] Handelstage. Wähle z so, dass die Wahrscheinlichkeit, den Kurs zu berühren, bei etwa [30–40] % liegt. Näherung über das Spiegelungsprinzip: `P(Berührung) ≈ 2 · N(−z)` (z = 1,0 ergibt rund 32 %).
3. **Bewertungs-Obergrenze**: Kauflimit ≤ `fair_value_base × (1 − Sicherheitsmarge)`. Die Sicherheitsmarge richtet sich nach der Risikoklasse: Qualitäts-Large-Cap 10–15 %, profitabler Mid-Cap/Wachstumswert 20 %, unprofitabler bzw. spekulativer Wert 30–40 %.

→ Kauflimit = höchster technischer oder Volatilitäts-Kandidat, der die Bewertungs-Obergrenze einhält. Wenn keiner sie einhält: `kauflimit: null`, `kauflimit_grund: "Bewertung lässt keinen Einstieg mit Sicherheitsmarge zu"`.

**Tranchen** (unser bevorzugtes Vorgehen bei unsicherer Technik): `tranche_1` (50 %) am Kauflimit, `tranche_2` (50 %) an der nächsttieferen belastbaren Unterstützung, wenn diese ebenfalls ein CRV ≥ 2 liefert.

**Verkaufslimit nach oben (`verkaufslimit`):**
- `tp1` (Teilverkauf, z. B. 50 %): das **niedrigere** aus Base-Kursziel und nächstem starken Widerstand, minus 0,5–1 % (knapp unter dem Widerstand verkaufen).
- `tp2` (Rest): Richtung Bull-Kursziel, nur wenn das Bull-Szenario eine Wahrscheinlichkeit von mindestens [20] % hat; sonst `null` und den Rest an `tp1` mitverkaufen.

**Invalidierung (`invalidierung`):** Kursmarke, unter der die These technisch gebrochen ist (unter der letzten relevanten Unterstützung, abzüglich etwa 1 × `sigma_d · √5`), plus die Kill-Kriterien aus A5. Diese Marke dient zur Berechnung des CRV und als Warnschwelle. Ob wir tatsächlich einen Stop setzen, entscheiden wir selbst. Weise darauf hin, dass Stop-Orders bei Kurslücken deutlich schlechter ausgeführt werden können.

**Chance-Risiko-Verhältnis:** `crv = (tp1 − kauflimit) / (kauflimit − invalidierung)`. **CRV < 2 → kein Kauflimit** (`null`, mit Begründung).

**Weitere Regeln:**
- Limits in **USD und EUR** ausgeben. EUR = USD ÷ aktueller EUR/USD-Kurs. Hinweis, dass sich die EUR-Limits mit dem Wechselkurs täglich verschieben. Bei deutschen Werten nur EUR.
- Sinnvoll runden (unter 10: 2 Nachkommastellen; 10–100: 0,05er-Schritte; über 100: 0,50er-Schritte), dabei runde Zahlen vermeiden (z. B. 99,40 statt 100,00).
- **Gültigkeit** (`gueltig_bis`): bis zum früheren von (a) einem Handelstag vor den nächsten Quartalszahlen oder (b) [30] Kalendertagen.
- **Hysterese**: Limits nur ändern, wenn sich der neue Wert um mehr als 2 % vom alten unterscheidet oder das Urteil wechselt. Jede Änderung mit Datum und Grund in `limit_historie` protokollieren, damit Orders im Depot nicht täglich angepasst werden müssen.
- `ausfuehrungswahrscheinlichkeit_kauf` (Berührungs-Wahrscheinlichkeit im Horizont, aus Code) und `erwartete_haltedauer` (grobe Schätzung bis `tp1`).
- **Handelbarkeit in Deutschland**: Ist der Wert auf Xetra, Tradegate oder Lang & Schwarz handelbar? Wie hoch ist der typische Spread (bei Nebenwerten und ADRs oft > 1 %)? Gibt es US-Titel, die für Privatanleger in der EU eingeschränkt sind (z. B. fehlendes KID bei US-ETFs)? Bei hohen Spreads Hinweis „Order nur zu US-Handelszeiten (15:30–22:00)“.
- Bei `urteil = "widersprochen"` oder `"keine_bewertung"`: **kein Kauflimit**. Ein Verkaufslimit nur als Hinweis für bereits gehaltene Positionen (`nur_fuer_bestand: true`).

---

### A7. Layer 4: Szenarien und Netto-Ergebnis nach Steuern

**Horizont:** [12 Monate]. Drei Szenarien, bei spekulativen Werten zusätzlich ein vierter Extremfall:

- `bear`, `base`, `bull`, optional `tail` (Totalverlust-nah, z. B. Verwässerung, Insolvenz, Studienfehlschlag).

**Je Szenario:**
- `annahmen`: Umsatz in 12 Monaten (bzw. Umsatzwachstum), operative oder Nettomarge, EPS, Bewertungsmultiple (KGV, EV/Umsatz oder EV/EBITDA, passend zum Geschäftsmodell), Wechselkurs EUR/USD.
- `kursziel_usd` und `kursziel_eur` (über die Annahmen hergeleitet: EPS × Multiple bzw. Umsatz × Multiple → Unternehmenswert → minus Nettoverschuldung → je Aktie **inklusive erwarteter Verwässerung**).
- `wahrscheinlichkeit` in %; die Summe aller Szenarien ist 100.
- `ausloeser`: ein Satz, welche Entwicklung dieses Szenario auslöst.

**Kalibrierung:** Die Wahrscheinlichkeiten müssen zur historischen Volatilität passen. Prüfe per Code: Liegt die Spanne Bear–Bull grob im Bereich von ±1 bis 1,5 Standardabweichungen der Jahresvolatilität (`sigma_d · √252`)? Wenn die Szenarien deutlich enger sind als die tatsächliche Schwankung, sind sie zu optimistisch präzise → anpassen oder begründen.

**Netto-Ergebnis je Szenario (berechnet die Seite in JavaScript, nicht du):**
Eingaben in einem Einstellungsfeld auf der Seite, gespeichert per `localStorage` (mit try/catch):
- `einsatz_eur` (Standard [1.000 €])
- `ordergebuehr_kauf`, `ordergebuehr_verkauf` (Standard: [anpassen an unseren Broker, z. B. fix + prozentual + Börsenplatzentgelt])
- `fx_aufschlag` (Kosten für den Währungstausch bei Handel in USD; 0 bei Handel in EUR in Deutschland)
- `kirchensteuer` (aus / 8 % / 9 %)
- `freibetrag_verbleibend` (Sparerpauschbetrag, Standard 0 €, also konservativ annehmen, dass er schon verbraucht ist)

Rechnung je Szenario:
1. `stueck = floor((einsatz − gebuehr_kauf) / kauflimit_eur)`
2. `kaufkosten = stueck × kauflimit_eur + gebuehr_kauf`
3. `erloes = stueck × kursziel_eur − gebuehr_verkauf` ← das ist der **Verkaufserlös („Umsatz“) der Position**
4. `gewinn_vor_steuern = erloes − kaufkosten`
5. Steuersatz: 25 % Abgeltungsteuer + 5,5 % Soli = **26,375 %**; mit Kirchensteuer 8 % ≈ 27,82 %, mit 9 % ≈ 27,99 %.
6. `steuer = max(0, gewinn_vor_steuern − freibetrag_verbleibend) × steuersatz`
7. `gewinn_nach_steuern = gewinn_vor_steuern − steuer`
8. Bei Verlust: keine Steuer, Ausweis als „verrechenbarer Verlust (Aktientopf)“. Hinweis: Aktienverluste sind nur mit Aktiengewinnen verrechenbar.
9. Wechselkurs: Gewinn bzw. Verlust wird in Deutschland in EUR ermittelt (Kauf- und Verkaufskurs jeweils zum damaligen EUR/USD-Kurs umgerechnet). Wechselkursbewegungen sind also Teil des steuerpflichtigen Ergebnisses. Zusätzlich eine Sensitivität „Euro +10 % / −10 %“ anzeigen.

Zusätzlich anzeigen:
- **Erwartungswert nach Steuern** = Σ Wahrscheinlichkeit × Gewinn nach Steuern
- **Netto-Rendite in %** je Szenario und **annualisiert**, falls die erwartete Haltedauer von 12 Monaten abweicht
- **Max. plausibler Verlust** (Bear bzw. Tail) in € nach Steuereffekt
- Hinweis, falls das Kauflimit voraussichtlich nicht ausgeführt wird (Ausführungswahrscheinlichkeit < 30 %)

Für Dividendenwerte: erwartete Dividende im Horizont getrennt ausweisen (US-Quellensteuer 15 % bei W-8BEN, anrechenbar; der Rest ist abgeltungsteuerpflichtig).

> Hinweis: Steuerangaben nur auf hoher Flughöhe für Privatanleger mit Wohnsitz in Deutschland und Depot bei einer deutschen Bank (die Steuer wird automatisch abgeführt). Keine Steuerberatung.

---

## TEIL B – DATENFORMAT UND DARSTELLUNG

### B1. Neue Datei `data/pruefstand.json`

```json
{
  "rows": [
    {
      "symbol": "NVDA",
      "stand": "2026-12-07",
      "analyse_tiefe": "voll | delta",
      "datencheck": { "status": "ok", "hinweise": ["…"] },

      "urteil": "bestaetigt | eingeschraenkt | widersprochen | keine_bewertung",
      "urteil_kurz": "1 Satz für die Kachel",
      "pruefscore": 0,
      "teilscores": {
        "p1_trend": {"punkte": 0, "max": 15, "begruendung": "…", "quellen": ["url"]},
        "p2_bewertung": {"punkte": 0, "max": 20, "begruendung": "…", "quellen": []},
        "p3_qualitaet_bilanz": {"punkte": 0, "max": 20, "begruendung": "…", "quellen": []},
        "p4_revisionen_news": {"punkte": 0, "max": 10, "begruendung": "…", "quellen": []},
        "p5_makro_sektor": {"punkte": 0, "max": 10, "begruendung": "…", "quellen": []},
        "p6_ereignisrisiko": {"punkte": 0, "max": 10, "begruendung": "…", "quellen": []},
        "p7_datenlage": {"punkte": 0, "max": 15, "begruendung": "…", "quellen": []}
      },
      "ko_kriterien": ["…"],
      "langfrist": "2–4 Sätze (P8)",
      "pre_mortem": ["…", "…"],
      "bull_bedingungen": ["…"],
      "gegenthese": "…",
      "kill_kriterien": ["…"],
      "naechstes_ereignis": {"datum": "2027-02-25", "typ": "Quartalszahlen", "tage": 0},

      "limits": {
        "kauflimit_usd": null, "kauflimit_eur": null, "kauflimit_grund": "…",
        "tranche_2_usd": null, "tranche_2_eur": null,
        "tp1_usd": null, "tp1_eur": null, "tp2_usd": null, "tp2_eur": null,
        "invalidierung_usd": null, "invalidierung_eur": null,
        "crv": null,
        "ausfuehrungswahrscheinlichkeit_kauf": null,
        "erwartete_haltedauer": "…",
        "gueltig_bis": "YYYY-MM-DD",
        "nur_fuer_bestand": false,
        "handelbarkeit": "Xetra/Tradegate, Spread ca. x %",
        "herleitung": "2–3 Sätze: welche Unterstützung, welcher Volatilitätswert, welche Bewertungsgrenze"
      },
      "limit_historie": [{"datum": "…", "alt": {}, "neu": {}, "grund": "…"}],

      "szenarien": [
        {"name": "bear", "wahrscheinlichkeit": 0, "kursziel_usd": 0, "kursziel_eur": 0,
         "annahmen": {"umsatz_mrd": 0, "marge_pct": 0, "eps": 0, "multiple": "KGV 18", "eurusd": 1.08},
         "ausloeser": "…", "schaetzung": true},
        {"name": "base", "…": "…"},
        {"name": "bull", "…": "…"}
      ],
      "fair_value_gewichtet_usd": null,
      "kalibrierung": {"jahresvola_pct": null, "spanne_in_sigma": null, "ok": true},

      "quellenbewertung": [
        {"url": "…", "titel": "…", "quelle_tier": 2, "aussage_typ": "fakt",
         "qualitaet_punkte": 8, "konfidenz": "B", "relevanz": "hoch",
         "eingepreist": "teilweise", "kernaussage": "…", "gegenargument": "…"}
      ],
      "tipp_pruefung": {"these_status": "bestaetigt | unbestaetigt | widerlegt", "kommentar": "…"}
    }
  ],
  "meta": [
    {"label": "Erstellt", "value": "…"},
    {"label": "Methode", "value": "Prüfstand v1: Datencheck, Quellenbewertung, Red-Team-Prüfung, Limits, Szenarien"},
    {"label": "Hinweis", "value": "Bewertungen, Limits und Szenarien sind Einschätzungen von Claude auf Basis der genannten Quellen und Annahmen, keine Anlageberatung und keine Garantie."}
  ]
}
```

Zusätzlich `data/pruefstand_verlauf.json`: ein Schnappschuss je Tag und Aktie (`stand, symbol, urteil, pruefscore, kauflimit, tp1, invalidierung, szenario-Wahrscheinlichkeiten, kurs`), als Grundlage für die Erfolgsmessung (C4).

### B2. Integration in die Seite

**Kacheln (Top-Aktien, Geheimtipps, Watchlist):**
- Neben dem bestehenden Signal ein **Prüfurteil-Badge**: ✓ Bestätigt (grün) · ◐ Eingeschränkt (gelb) · ✕ Widersprochen (rot) · ? Keine Bewertung (grau), dazu der Prüfscore (z. B. „62/100“).
- Weicht das Prüfurteil vom bestehenden Signal ab (z. B. Signal „Einstieg denkbar“, Urteil „Widersprochen“), ist das **gut sichtbar** zu markieren. Genau diese Fälle sind der Mehrwert.
- `urteil_kurz` als eine Zeile.
- **Limit-Leiste**: Kauflimit (Tranche 1/2) · aktueller Kurs · TP1 · TP2 auf einer horizontalen Skala, Invalidierung als rote Marke. Darunter: CRV, Ausführungswahrscheinlichkeit, „gültig bis“.
- **Szenario-Mini-Chart**: drei bzw. vier horizontale Balken (Bear/Base/Bull/Tail) mit **Gewinn nach Steuern in €** für den eingestellten Einsatz, Beschriftung mit Wahrscheinlichkeit; darunter Erwartungswert nach Steuern. Verluste rot, Gewinne grün, Nulllinie deutlich.
- Warnchips: „Zahlen in X Tagen“, „Daten unsicher“, „These unbestätigt“, „Verwässerungsrisiko“, „Fallendes Messer“.

**Detailansicht (Klick auf Kachel, im bestehenden Fenster mit Chart und Profil):**
- Reiter „Prüfstand“: alle Teilscores als Balken mit Begründung und Quellenlinks, K.-o.-Kriterien, Pre-Mortem, Bull-Bedingungen, Gegenthese, Kill-Kriterien, Langfristperspektive.
- Limits im Kurschart eingezeichnet (horizontale Linien: Kauflimit, Tranche 2, TP1, TP2, Invalidierung), dazu die Herleitung.
- Szenario-Tabelle mit allen Annahmen (Umsatz, Marge, EPS, Multiple, FX) und Netto-Rechnung Schritt für Schritt (Stück, Kaufkosten, Erlös, Gewinn vor Steuern, Steuer, Gewinn nach Steuern), Sensitivität EUR/USD ±10 %.
- Quellenliste mit Tier, Konfidenz-Badge (A–E), Aussagetyp, Kernaussage und Gegenargument.
- Limit-Historie.

**News-Bereich und Schlagzeilen:** Jede News bekommt Tier und Konfidenz als kleines Badge sowie „eingepreist ja/nein“. Filter „nur Konfidenz A/B“.

**Neuer Bereich „Prüfstand-Übersicht“** (in der Navigation zwischen „Geheimtipps“ und „Charts“):
- Tabelle aller Werte, sortierbar nach Prüfscore, CRV, Erwartungswert nach Steuern, Abstand Kurs zu Kauflimit.
- Liste „Signal und Prüfurteil widersprechen sich“.
- Liste „Kauflimit in Reichweite“ (Kurs ≤ 3 % über Kauflimit, Urteil mindestens eingeschränkt, CRV ≥ 2, keine Zahlen in ≤ 5 Tagen).

**Einstellungsfeld** (Zahnrad): Einsatz, Gebühren, FX-Aufschlag, Kirchensteuer, Freibetrag. Alle Netto-Werte rechnen live neu.

**Sichtbarer Hinweis** im Prüfstand-Bereich und in jeder Detailansicht: „Einschätzung von Claude auf Basis öffentlich verfügbarer Informationen. Keine Anlageberatung, keine Garantie. Limits vor jeder Order mit aktuellem Kurs im Depot prüfen.“

Design: das bestehende Design-System und die CSS-Variablen von `src/page.html` verwenden; Farben für Urteile an `--color-ok`, `--color-warn`, `--color-bad` anlehnen. Hell und dunkel prüfen, mobil prüfen.

---

## TEIL C – UMSETZUNG UND BETRIEB

### C1. Einmalige Umsetzung

1. Repo lesen, insbesondere `src/page.html` (`dash.calc`-Logik, Kachel-Rendering, Detailfenster) und alle `data/*.json`.
2. Den in A1 beschriebenen möglichen Datumsversatz in `verlauf.json` prüfen und, falls bestätigt, in der täglichen Aufgabe beheben.
3. Ein Python-Skript `tools/pruefstand_calc.py` anlegen, das alle deterministischen Größen berechnet: `sigma_d`, Jahresvolatilität, MA50, eigene MA200 und deren Steigung, Swing-Hochs und -Tiefs, Unterstützungen und Widerstände, Berührungs-Wahrscheinlichkeit, CRV, Rundung, Hysterese, Kalibrierungs-Check, Datencheck aus A3. Das Skript liest `data/*.json` und schreibt ein Zwischenergebnis `data/_pruefstand_basis.json`, das dir als Grundlage für die qualitative Analyse dient.
4. Die Methodik aus Teil A als `prompts/pruefstand.md` ins Repo legen, damit die tägliche Aufgabe sie jedes Mal liest.
5. `data/pruefstand.json` und `data/pruefstand_verlauf.json` nach Schema B1 anlegen. Zuerst für **5 Testwerte** mit unterschiedlichem Profil: NVDA (Large Cap, Abwärtstrend), MU (Zykliker auf Hoch), RHM (Defense, Deutschland, EUR), QBTS oder RGTI (spekulativ, Verwässerung), LLY (Pharma, Ereignisrisiko).
6. Seite nach B2 erweitern, `python3 build.py` ausführen, lokal prüfen (hell/dunkel, mobil, fehlende Werte → saubere Leerzustände statt „NaN“ oder „undefined“).
7. Mir die 5 Testwerte vorlegen, **bevor** du auf alle 105 Werte ausrollst: Urteil, Limits, Szenarien, Netto-Rechnung und deine Selbstkritik (siehe C5). Ich gebe Feedback, dann Rollout.

### C2. Täglicher Ablauf (nach der bestehenden Datensammlung)

Volle Tiefenprüfung aller 105 Werte täglich ist zu viel und würde die Qualität senken. Daher:

- **Delta-Prüfung täglich für alle Werte**: Datencheck neu, Limits per Code neu berechnen (mit Hysterese), Ereignis-Countdown, Kursbewegung.
- **Volle Prüfung** (alle Layer, neue Recherche) täglich für:
  - Werte mit Kursbewegung > 2 × `sigma_d` seit dem letzten Lauf
  - Werte mit neuer kursrelevanter News (Relevanz „hoch“)
  - Werte mit Signalwechsel oder einem Kurs, der sich dem Kauflimit nähert (≤ 5 %)
  - Werte mit Zahlen oder binärem Ereignis in den nächsten 7 Tagen sowie am Tag nach den Zahlen
  - neue Geheimtipps
  - zusätzlich rollierend etwa [20] Werte pro Tag, sodass jeder Wert **mindestens einmal pro Woche** voll geprüft wird
- `analyse_tiefe` und `stand` je Wert setzen, damit auf der Seite sichtbar ist, wie frisch die Prüfung ist (Hinweis ab 7 Tagen ohne volle Prüfung).
- Im Bereich „Seit dem letzten Update“ ergänzen: Urteilswechsel, neue Kauflimits, gestrichene Kauflimits, Kurs hat Kauflimit oder TP1 berührt.

### C3. Recherche-Regeln für die tägliche Aufgabe

- Primärquellen zuerst: SEC EDGAR (8-K, 10-Q, Form 4), Investor-Relations-Seiten, Ad-hoc-Meldungen, Earnings-Call-Zusammenfassungen.
- Für Schätzungsrevisionen, Kursziele, Short-Interest: stockanalysis.com, MarketScreener, Nasdaq.com, finviz (falls erreichbar). Immer mit Datum.
- Pro voll geprüftem Wert mindestens eine gezielte Suche nach **negativen** Informationen („[Name] short seller“, „[Name] downgrade“, „[Name] dilution offering“, „[Name] lawsuit“, „[Name] guidance cut“). Das ist Pflicht und kein Bonus.
- Keine Inhalte aus Artikeln wörtlich übernehmen; Kernaussagen in eigenen Worten.

### C4. Erfolgsmessung und Kalibrierung (Bereich „Wie gut war der Prüfstand?“)

Aus `pruefstand_verlauf.json` und `historie.json` berechnen und auf der Seite zeigen:
- Ausführungsquote der Kauflimits und durchschnittliche Zeit bis zur Ausführung
- Nach Ausführung: Anteil, der TP1 erreicht hat, bevor die Invalidierung erreicht wurde
- Entwicklung je Urteilsklasse (bestätigt / eingeschränkt / widersprochen) nach 1, 3, 6 und 12 Monaten im Vergleich zum Gesamtdurchschnitt
- Szenario-Kalibrierung: Wie oft lag der tatsächliche Kurs nach 12 Monaten im Bear-, Base- oder Bull-Bereich im Vergleich zu den vergebenen Wahrscheinlichkeiten?
- Vergleich: Hätte das reine MA200-Signal besser oder schlechter abgeschnitten?

Deutlicher Hinweis: Aussagekräftig erst nach mehreren Monaten und vielen Fällen.

Monatlich (am ersten Lauf im Monat) eine kurze Selbstkritik in `meta`: Wo lag der Prüfstand systematisch daneben, und welche Regel wird deshalb angepasst? Regeländerungen nur mit Versionsnummer (`Prüfstand v1.1`) und Eintrag in `prompts/pruefstand.md`.

### C5. Selbstprüfung vor jedem Speichern

Bevor du `pruefstand.json` schreibst, prüfe für jeden voll bewerteten Wert:
- [ ] Hat jede Zahl eine Quelle, eine Berechnung oder die Markierung `schaetzung`?
- [ ] Ist das Kauflimit ≤ Bewertungs-Obergrenze, CRV ≥ 2, kein K.-o.-Kriterium aktiv, keine Zahlen in ≤ 5 Tagen (sonst halbe Tranche)?
- [ ] Gilt `tp1 > kauflimit > invalidierung`? Ergeben die Szenario-Wahrscheinlichkeiten zusammen 100? Bear-Kursziel < Base < Bull?
- [ ] Passen die Szenarien zur historischen Volatilität (Kalibrierungs-Check)?
- [ ] Gibt es mindestens eine ernsthafte Gegenthese, und wurde aktiv nach negativen Informationen gesucht?
- [ ] Stützt sich das Urteil nicht überwiegend auf Konfidenz-D/E-Aussagen?
- [ ] Ist `urteil_kurz` für einen Laien verständlich und frei von Übertreibung?
- [ ] JSON valide, Schema eingehalten, Seite baut ohne Fehler?

Werte, die die Selbstprüfung nicht bestehen, bekommen `urteil: "keine_bewertung"` mit Hinweis statt halbfertiger Angaben.

### C6. Was du mir nach jeder Umsetzungsrunde berichtest

Kurz und konkret: was geändert wurde, welche Werte voll geprüft wurden, wo das Prüfurteil dem bestehenden Signal widerspricht (Top 5), welche neuen Kauflimits in Reichweite sind, welche Datenprobleme aufgefallen sind und was du an der Methodik selbst für schwach hältst.

---

## TEIL D – UMSETZUNGSNOTIZEN v1 (Stand 08.12.2026)

Diese Festlegungen gelten zusätzlich zu Teil A–C. Änderungen nur mit neuer Versionsnummer.

- **Werkzeug:** `tools/pruefstand_calc.py basis` erzeugt `data/_pruefstand_basis.json` (Datencheck, Technik, σ, Unterstützungen/Widerstände, Ereignis-Countdown). `tools/pruefstand_calc.py finalize --eingaben pruefstand_eingaben` rechnet Limits, CRV, Rundung, EUR, Hysterese, Kalibrierung, Score-Summe und die Selbstprüfung (C5) und schreibt `data/pruefstand.json` und `data/pruefstand_verlauf.json`.
- **Eingaben je voll geprüftem Wert:** `pruefstand_eingaben/<SYMBOL>.json` mit `risikoklasse` (qualitaet 12,5 % | wachstum 20 % | spekulativ 35 % Sicherheitsmarge), `revisionen` (positiv | gemischt | negativ), `verwaesserungsrisiko`, `teilscores` (punkte, begruendung, quellen), `ko_kriterien`, `urteil_kurz`, `langfrist`, `pre_mortem`, `bull_bedingungen`, `gegenthese`, `kill_kriterien`, `bias_check`, `naechstes_ereignis` (optional, mit `binaer: true` für binäre Ereignisse), `szenarien` (name, wahrscheinlichkeit, kursziel in Börsenwährung, annahmen, ausloeser, schaetzung), `kalibrierung_begruendung` (falls nötig), `handelbarkeit`, `erwartete_haltedauer`, `quellenbewertung`, `negativ_suche`, `tipp_pruefung`, `dividende`, `selbstkritik`. Vorlage: die fünf Testwerte.
- **Werte ohne Eingabedatei** mit vorhandener Prüfung bekommen eine Delta-Prüfung (Urteil bleibt, Limits, Datencheck und Countdown werden neu gerechnet, Hysterese 2 %).
- **Urteil = Antwort auf „Jetzt kaufen?“.** Ein „Widersprochen“ bei Signal „Abwarten“ bestätigt also die Faustregel. Als Widerspruch markiert die Seite: Signal „Einstieg denkbar“/„Auf Rücksetzer warten“ + Urteil widersprochen/keine Bewertung, sowie Signal „Abwarten“ + Urteil bestätigt.
- **Fallendes Messer** (K.-o.) setzt das Skript automatisch, wenn der Kurs > 10 % unter fallender 200-Tage-Linie liegt, kein höheres Tief vorliegt und `revisionen` = negativ ist.
- **Halbe Tranche:** Quartalszahlen oder binäres Ereignis in ≤ 5 Handelstagen.
- **Tranche 2** nur an einer Unterstützung, die mindestens max(3 %, σ·√10) unter Tranche 1 liegt; CRV dann auf den Durchschnittskurs.
- **Kalibrierung:** Spanne (Extrem bzw. Bear bis Bull) in Jahres-σ; zulässig 0,9–1,8, sonst Begründung Pflicht, sonst „keine_bewertung“.
- **Tageskurse:** Die Historie hat oft nur ~50 Tage; für σ (60 Tage) Alpha Vantage `TIME_SERIES_DAILY` (compact, 100 Tage) für die voll geprüften Werte nachladen, sofern das Tageskontingent reicht; sonst Näherung aus Wochenkursen (wird ausgewiesen).
- **News-Bewertung:** Jede Zeile in `webnews.json` darf zusätzlich `quelle_tier`, `aussage_typ`, `konfidenz`, `relevanz`, `eingepreist` tragen; die Seite zeigt sie als Badges und filtert „nur A/B“. Ohne diese Felder leitet die Seite nur das Tier aus der Domain ab.
- **Korrektur 28.12.2026 (v1, keine Regeländerung):** Die Hysterese entscheidet in der Börsenwährung; der Euro-Wert folgt dem Börsenwert (behalten oder neu umgerechnet). Vorher wurden USD- und EUR-Limit getrennt geprüft und konnten auseinanderlaufen (ASML: 1.065,50 $ neben altem 976,04 €).
