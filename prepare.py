#!/usr/bin/env python3
"""Build compact ranking inputs from the five raw case CSVs (streamed from disk).

Writes:
  build/snapshot.json  ranking inputs only (bundled into the app)
  build/eval_inputs.json  post-replay purchases and alternate lookbacks for the
                          offline evaluation only (never bundled, never ranked on)
Usage: python3 prepare.py [csv_dir]   (default: ./input, then ./)
"""
import csv, json, os, sys
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
REPLAY = date(2026, 10, 15)
LOOKBACK_DAYS = 30
EPOCH = date(2026, 1, 1)
EVAL_END = '2026-11-13'
EXAMPLES = ['H02819', 'H00561', 'H01899', 'H00763']
FILES = ['cardholders.csv', 'merchants.csv', 'offers.csv', 'offer_events.csv', 'transactions.csv']

def locate():
    cands = [sys.argv[1]] if len(sys.argv) > 1 else [os.path.join(ROOT, 'input'), ROOT]
    for d in cands:
        if all(os.path.exists(os.path.join(d, f)) for f in FILES):
            return d
    missing = [f for f in FILES if not any(os.path.exists(os.path.join(d, f)) for d in cands)]
    sys.exit('Missing source file(s): ' + ', '.join(missing))

def stream(d, name):
    with open(os.path.join(d, name), newline='', encoding='utf-8') as fh:
        yield from csv.DictReader(fh)

def cents(s):
    if s is None or s.strip() == '':
        return None
    neg = s.strip().startswith('-')
    whole, _, frac = s.strip().lstrip('-').partition('.')
    v = int(whole or 0) * 100 + int((frac + '00')[:2])
    return -v if neg else v

def day(s):
    return -1 if not s else (date.fromisoformat(s) - EPOCH).days

def trim(q):
    q = list(q)
    while q and q[-1] == 0:
        q.pop()
    return q

def main():
    d = locate()
    lb_from = (REPLAY - timedelta(days=LOOKBACK_DAYS)).isoformat()   # 2026-09-15
    lb_to = (REPLAY - timedelta(days=1)).isoformat()                 # 2026-10-14
    lb60_from = (REPLAY - timedelta(days=60)).isoformat()            # 2026-08-16
    holders, tiers = [], []
    for r in stream(d, 'cardholders.csv'):
        holders.append(r['cardholder_id']); tiers.append(r['card_tier'])
    hidx = {h: i for i, h in enumerate(holders)}
    merchants = {r['merchant_id']: r for r in stream(d, 'merchants.csv')}
    offers = []
    for r in stream(d, 'offers.csv'):
        m = merchants[r['merchant_id']]
        offers.append({'id': r['offer_id'], 'merchantId': r['merchant_id'], 'merchant': m['merchant_name'],
                       'category': m['category'], 'type': r['reward_type'], 'value': int(r['reward_value']),
                       'minSpendCents': cents(r['min_spend']), 'start': r['start_date'], 'end': r['end_date'],
                       'budgetCents': cents(r['merchant_budget'])})
    oidx = {o['id']: i for i, o in enumerate(offers)}
    events, n_events = {}, 0
    for r in stream(d, 'offer_events.csv'):
        if r['cardholder_id'] not in hidx:
            sys.exit('offer_events references unknown cardholder ' + r['cardholder_id'])
        rp = cents(r['reward_paid'])
        events.setdefault(r['cardholder_id'], []).append(
            [oidx[r['offer_id']], day(r['shown_date']), day(r['activated_date']), day(r['redeemed_date']), -1 if rp is None else rp])
        n_events += 1
    cats = sorted({m['category'] for m in merchants.values()})
    cidx = {c: i for i, c in enumerate(cats)}
    spend30 = [[0] * len(cats) for _ in holders]
    spend60 = [[0] * len(cats) for _ in holders]
    count30 = [[0] * len(cats) for _ in holders]
    # Purchase counts at or above each distinct offer minimum, per category (for the customer-facing one-liner).
    thr = {c: sorted({o['minSpendCents'] for o in offers if o['category'] == c and o['minSpendCents'] > 0}) for c in cats}
    qual30 = [[[0] * len(thr[c]) for c in cats] for _ in holders]
    cohort = set(holders) - set(events)          # no recorded impressions in the full event file
    later, prior = {}, {}
    n_tx = 0
    for t in stream(d, 'transactions.csv'):
        n_tx += 1
        cid, dt = t['cardholder_id'], t['date']
        i, c, a = hidx[cid], cidx[t['merchant_category']], cents(t['amount'])
        if lb_from <= dt <= lb_to:
            spend30[i][c] += a
            if a > 0:
                count30[i][c] += 1
                q = qual30[i][c]
                for k, m in enumerate(thr[t['merchant_category']]):
                    if a >= m:
                        q[k] += 1
        if lb60_from <= dt <= lb_to:
            spend60[i][c] += a
        if dt >= REPLAY.isoformat() and dt <= EVAL_END and (cid in cohort or cid in EXAMPLES):
            later.setdefault(cid, []).append([dt, t['merchant_id'], a])
        if cid in EXAMPLES and lb60_from <= dt < lb_from:
            prior.setdefault(cid, []).append([dt, t['merchant_id'], t['merchant_category'], a])
    os.makedirs(os.path.join(ROOT, 'build'), exist_ok=True)
    snap = {'replayDate': REPLAY.isoformat(), 'epoch': EPOCH.isoformat(), 'lookback': [lb_from, lb_to],
            'cashbackFrom': '2026-09-01', 'categories': cats, 'cardholders': holders, 'tiers': tiers,
            'offers': offers, 'events': events, 'spend': spend30, 'count': count30, 'qualify': {'thresholds': [thr[c] for c in cats], 'counts': [[trim(q) for q in row] for row in qual30]}, 'dataComplete': True}
    with open(os.path.join(ROOT, 'build', 'snapshot.json'), 'w') as fh:
        json.dump(snap, fh, separators=(',', ':'))
    with open(os.path.join(ROOT, 'build', 'eval_inputs.json'), 'w') as fh:
        json.dump({'evalEnd': EVAL_END, 'cohort': sorted(cohort), 'examples': EXAMPLES, 'later': later,
                   'priorOutsideLookback': prior, 'spend60': spend60, 'lookback60': [lb60_from, lb_to]},
                  fh, separators=(',', ':'))
    print(f'prepared: {len(holders)} cardholders, {len(offers)} offers, {n_events} events, {n_tx} transactions; '
          f'lookback {lb_from}..{lb_to}; cohort {len(cohort)}')

if __name__ == '__main__':
    main()
