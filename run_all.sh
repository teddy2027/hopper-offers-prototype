#!/usr/bin/env bash
# Regenerate inputs from the CSVs (if present), evaluate, build, and test.
set -euo pipefail
cd "$(dirname "$0")"
if [ -f data/transactions.csv ] || [ -f data/transactions.zip ]; then
  python3 prepare.py data
  python3 -I tests/oracle.py data build/oracle.json
fi
node evaluate.js > /dev/null
python3 build.py
node --test tests/engine.test.js
node --test tests/ui.test.js
