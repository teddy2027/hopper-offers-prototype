# Hopper Offers · V1 replay prototype

An offline prototype for a bank executive. It shows why two cardholders get different offers, how a promised reward is protected, and where personalization fails.

**Deliverable:** `dist/hopper-offers.html`. It is one self-contained file (~1 MB). Open it directly in a browser. It needs no server, network, fonts or CDN, and a Content-Security-Policy blocks every remote request.

## Run

```bash
./run_all.sh
```

That runs the full pipeline: prepare → oracle → evaluate → build → engine tests → browser tests. Each step on its own:

```bash
python3 prepare.py data                          # CSVs -> build/snapshot.json, build/outcomes.json
python3 -I tests/oracle.py data build/oracle.json  # independent Python re-implementation
node evaluate.js                                 # build/results.json (historical check)
python3 build.py                                 # dist/hopper-offers.html
node --test tests/engine.test.js                 # 21 engine tests
node --test tests/ui.test.js                     # 12 browser tests (needs the `playwright` package + Chromium)
```

Requirements: Python 3.9+, Node 18+. The browser tests need the `playwright` package (`npm i playwright`). Put the five case CSVs in `data/`; `transactions.zip` also works.

## Layout

| Path | Role |
|---|---|
| `src/ranker.js` | The **only** ranking source: replay, eligibility, funding, affinity, exposure, diversity, reasons, generic benchmark, reservations, SHA-256 tie order. Pure; no clock, randomness, storage or network. |
| `src/app.js`, `src/styles.css`, `src/layout.html` | UI. Every decision it shows comes from `ranker.js`. |
| `prepare.py` | Reads the CSVs. Writes ranking inputs (`snapshot.json`) and, separately, post-replay purchases (`outcomes.json`). The outcomes are never given to the ranker or bundled. |
| `evaluate.js` | Frozen historical check using `ranker.js` unchanged. Writes `results.json`. |
| `build.py` | Inlines CSS, JS, snapshot and results into one HTML file. |
| `tests/oracle.py` | Independent Python implementation of the contract, built straight from the CSVs. It shares no code with `ranker.js`. |
| `tests/engine.test.js`, `tests/ui.test.js` | Test suites. |

Case data stays local. Nothing is published or sent anywhere.

## Live copy

`index.html` at the repository root is a copy of `dist/hopper-offers.html`, served by GitHub Pages. Raw case CSVs and intermediate build files are not committed; put the CSVs in `data/` locally and run `./run_all.sh` to regenerate.
