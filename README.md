# Card Offers — offline prototype (30-day lookback, replay Oct 15, 2026)

**Runnable file:** `dist/card-offers.html`. It is a single self-contained HTML file. Double-click it to run. It uses no network: the CSP sets `default-src 'none'` and `connect-src 'none'`. Every "API call" is a local simulation with visible counters.

## Rebuild and test (one command)

```bash
./run_all.sh            # CSVs in ./input (cardholders, merchants, offers, offer_events, transactions)
```

| Step | Command | Output |
|---|---|---|
| Prepare | `python3 prepare.py input` | `build/snapshot.json` (lookback Sep 15 – Oct 14 only) and `build/eval_inputs.json` (Oct 15 – Nov 13 purchases, used only for evaluation) |
| Oracle | `python3 -I tests/oracle.py input build/oracle.json` | Independent Python re-implementation built from the raw CSVs |
| Evaluate | `node evaluate.js` | `build/results.json` (75/400 vs 73/400) |
| Build | `python3 build.py` | `dist/card-offers.html` |
| Tests | `node --test tests/engine.test.js` and `node --test tests/ui.test.js` | 18 engine and 15 browser tests. UI tests need Node 18+ and the `playwright` package with Chromium |

## Design notes

- **Unbranded:** written as the issuing bank's own app. There is no third-party branding; "Offers" is the page title.
- **Premium visual system:** ivory canvas, navy text and actions, champagne-gold accents. Display type is Cormorant Garamond and body text is Inter, both embedded under the Open Font License (`src/fonts/`). Merchant marks are original round serif monograms keyed by merchant_id.
- **Card strip (one line):** "Standard Card ••6266 ⌄ … $20.00 earned". The card name opens the card selector; the underlined "earned" opens the cashback activity sheet. There is no separate View activity link.
- **Above the fold:** offers are prioritized for impressions and discovery. Four full tiles show on a 390 × 844 phone and in the desktop frame, and a test enforces this.
- **Tiles:** every tile is identical in size (126 px), with the logo in the same place, across both the discovery and Activated lists. Reward (bold), merchant and terms take one line each; an "Expires today / in N days" tag replaces the date when expiry is within 7 days. The personal insight sits under a hairline and always fits in two lines. A test renders all 7,016 distinct lines across the 4,000 cardholders at desktop and 360 px widths.
- **Activation:** tapping anywhere on a discovery tile activates it, and the + does the same; the + is the keyboard and screen-reader control. A double tap activates once. Tapping an activated tile opens its details.
- **After activation:** the sheet shows the merchant logo at the left, with the merchant name and "✓ Added to card" stacked beside it (all left-aligned), then the reward centered below. It says "Pay with Standard Card ••6266", then Go to website and View activated offers.
- **Card digits:** "Standard Card ••6266". The case data has no card numbers, so the last four digits are illustrative, derived deterministically from the cardholder ID.
- **Customer one-liner:** shown on the tile and in the offer sheet. It turns the customer's own last-30-day habit into this offer's payoff, using only lookback data:
  - "4 of your last 8 retail purchases were $75+. The next one here earns $5 back."
  - "Your last travel purchase was $704.26. The next one here earns $100 back."
  - "You spent $387.63 on dining in the last 30 days. Spend $75 here for $15 back."

  With no spend in the category, it states the terms only. The brief's factual line ("You spent $808.42 on retail in the last 30 days.") is still computed and shown in the reviewer's "Why these five?" table. An independent Python oracle reproduces all 20,000 one-liners.
- **After activation:** the sheet's primary action is **Go to website**, which opens an offline merchant-page preview with the activated terms and a Back button. **View activated offers** remains. Dismiss with X, swipe, backdrop, Escape or device Back; none of these make a call.

## Layout

- `src/ranker.js`: the only ranking logic, pure and deterministic, shared by Node and the browser. It covers eligibility, funding, ordering (unseen first → 30-day category spend → SHA-256(cid|offer_id) → offer_id), one merchant overall, one offer per category per pass, atomic idempotent activation, the activated list, cashback, and reason text.
- `src/app.js`, `src/layout.html` and `src/styles.css`: the banking UI and the reviewer panel. The app handles the refresh rules, impressions (≥50% visible for 1 s, or a direct interaction), bottom sheets and the judge panel.
- `prepare.py` streams the CSVs. Future purchases are never written into the bundled snapshot.
- `tests/oracle.py` is an independent implementation, compared on all 4,000 IDs.
- The workbook positions appear only in `tests/engine.test.js` as expectations. They are never inputs.

## Refresh rules (shown live in the reviewer counters)

| Action | Ranking requests | Activation requests |
|---|---|---|
| Launch | 1 | 0 |
| Activate (+ or Activate offer) | 0 | 1 |
| Close any sheet: X, swipe, backdrop, Escape, device Back; open or leave the website preview | 0 | 0 |
| Search, or a category pill within discovery | 0 (filters the saved snapshot) | 0 |
| Enter Activated | 0 (local state) | 0 |
| Leave Activated | exactly 1 | 0 |
| Tap the already-selected pill | 0 | 0 |

## Three-minute demo script

**0:00–1:30 · Main walkthrough · H02819 (90 s)**
1. (10 s) "This is a simulated replay at the start of Oct 15, 2026. It's an offline banking view, and nothing calls a bank. The counters on the right show one ranking request."
2. (15 s) Point at Atlas Sport Plus: "$5 back, spend $75 or more by Nov 26. *4 of your last 8 retail purchases were $75+. The next one here earns $5 back.*" Then: "Every line is the customer's own 30-day data; the ranking itself uses the $808.42 of retail spend."
3. (15 s) Open **Why these five?**: "75 unseen offers, 2 previously viewed. We show unseen first. Order follows 30-day category spend: retail, travel, groceries, dining, online retail. Reward size doesn't affect rank. Home improvement has $422.96 of spend but no eligible offer, so it's skipped." Click a row to highlight its tile.
4. (20 s) Tap the Atlas tile. The sheet reads "Added to card" with "Pay with Standard Card ••6266", "Expires on November 26, 2026" and "$5 back on a purchase of $75 or more". Point at the funding box: $2,000 − 6×$5 = $1,970 (394 slots) → $1,965 (393 slots). Note one activation request and zero ranking requests.
5. (10 s) Tap **Go to website** to show the hand-off to the merchant (offline preview), then **Back** and close with **X**. The same five stay in the same order, with a green check on Atlas, Activated (2), and $20.00 earned unchanged.
6. (10 s) Tap **Activated (2)**. Junction Market is first with "Expires today", then Atlas. Zero requests.
7. (10 s) Tap **All**. That's exactly one new ranking request. Lumen Beauty, Coastline Hotels, Valley Express, Diner Express and Clickwise Place now lead, because viewed offers drop behind unseen ones.

**1:30–1:50 · Personalization · H00561 (20 s)**
"PetroMax is #4 here, and the generic list omits it. This customer later bought $57.95 of fuel, which clears the $50 minimum. That is personalization finding a real purchase the benchmark missed."

**1:50–2:20 · Missed opportunity · H01899 (30 s)**
"V1 misses Wayfare Rentals, which generic ranked #2. A $404.85 purchase followed on Oct 18. Their travel spend ($689.23 on Sep 8) fell just outside the 30-day window. A 60-day lookback would put Wayfare first and displace Junction Market. The trade-off: a longer window recovers infrequent categories but gives more weight to stale behavior."

**2:20–3:00 · How we judge V1 (40 s)**
1. "Historically V1 matched 75 of 400 (18.75%) versus 73 (18.25%). That's 0.50 points, which settles nothing."
2. "The live experiment decides: A gets no new offers, B gets today's ordering, C gets V1. B vs A values the program; C vs B isolates personalization."
3. Read the decision quote: "Adopt V1 if customers spend meaningfully more on the card, the bank earns more after costs and customers and merchants remain protected."
4. Close the panel. State is preserved. Press **Reset demo** if needed.

Optional: More examples → H00763 · Travel ($0.00 earned, 0 activated; RailNorth House moves from generic #2 to V1 #1).

## Live copy
https://teddy2027.github.io/hopper-offers-prototype/ (the repository name is unchanged; the page itself carries no third-party branding)
