#!/usr/bin/env bash
# One command: prepare from the CSVs in ./input, independent oracle, evaluation, single-file build, tests.
# Usage: ./run_all.sh            (CSV folder defaults to ./input)
#        ./run_all.sh /path/to/csvs
set -euo pipefail
cd "$(dirname "$0")"
CSV="${1:-input}"
python3 prepare.py "$CSV"
python3 -I tests/oracle.py "$CSV" build/oracle.json
node evaluate.js
python3 build.py
node --test tests/engine.test.js
node --test tests/ui.test.js
echo "Open: $(pwd)/dist/hopper-offers.html"
