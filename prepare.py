#!/usr/bin/env python3
"""Regenerate build/snapshot.json and build/outcomes.json from the five case CSVs.

snapshot.json holds ranking inputs only (cardholders, offers, raw offer events,
August category spend in integer cents). All ranking, eligibility, funding and
reason logic lives in src/ranker.js. outcomes.json holds post-replay purchases
for the evaluation only; it is never given to the ranker or bundled in the app.
Usage: python3 prepare.py [data_dir]
"""
import csv, json, sys, zipfile, io, os
from datetime import date

DATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'data')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build')
REPLAY = '2026-10-15'
SPEND_FROM, SPEND_TO = '2026-08-02', '2026-08-31'
OUTCOME_TO = '2026-11-13'
EPOCH = date(2026, 1, 1)

def day(s):
    return -1 if not s else (date.fromisoformat(s) - EPOCH).days

def rows(name):
    return list(csv.DictReader(open(os.path.join(DATA, name), newline='', encoding='utf-8')))

def transactions():
    p = os.path.join(DATA, 'transactions.csv')
    if os.path.exists(p):
        return csv.DictReader(open(p, newline='', encoding='utf-8'))
    z = zipfile.ZipFile(os.path.join(DATA, 'transactions.zip'))
    return csv.DictReader(io.TextIOWrapper(z.open('transactions.csv'), encoding='utf-8'))

def cents(s):
    whole, _, frac = s.partition('.')
    frac = (frac + '00')[:2]
    sign = -1 if whole.startswith('-') else 1
    return sign * (abs(int(whole)) * 100 + int(frac))

def main():
    holders = [r['cardholder_id'] for r in rows('cardholders.csv')]
    merchants = {r['merchant_id']: r for r in rows('merchants.csv')}
    offers = []
    for r in rows('offers.csv'):
        m = merchants[r['merchant_id']]  # join on merchant_id; merchant file is authoritative
        offers.append({
            'id': r['offer_id'], 'merchantId': r['merchant_id'], 'merchant': m['merchant_name'],
            'category': m['category'], 'type': r['reward_type'], 'value': int(r['reward_value']),
            'minSpendCents': cents(r['min_spend']), 'start': r['start_date'], 'end': r['end_date'],
            'budgetCents': cents(r['merchant_budget'])})
    oidx = {o['id']: i for i, o in enumerate(offers)}
    hset = set(holders)
    events = {}
    for r in rows('offer_events.csv'):
        assert r['cardholder_id'] in hset
        events.setdefault(r['cardholder_id'], []).append(
            [oidx[r['offer_id']], day(r['shown_date']), day(r['activated_date']), day(r['redeemed_date'])])
    cats = sorted({m['category'] for m in merchants.values()})
    cidx = {c: i for i, c in enumerate(cats)}
    spend = {h: [0] * len(cats) for h in holders}
    cohort = set(holders) - set(events)          # no recorded offer impressions
    outcomes = {}
    for t in transactions():
        d = t['date']
        if SPEND_FROM <= d <= SPEND_TO:
            spend[t['cardholder_id']][cidx[t['merchant_category']]] += cents(t['amount'])
        elif REPLAY <= d and (t['cardholder_id'] in cohort or t['cardholder_id'] == 'H00763'):
            outcomes.setdefault(t['cardholder_id'], []).append([d, t['merchant_id'], cents(t['amount']), t['txn_id']])
    os.makedirs(OUT, exist_ok=True)
    snap = {'replayDate': REPLAY, 'epoch': EPOCH.isoformat(), 'spendWindow': [SPEND_FROM, SPEND_TO],
            'categories': cats, 'cardholders': holders, 'offers': offers,
            'events': events, 'spend': [spend[h] for h in holders]}
    json.dump(snap, open(os.path.join(OUT, 'snapshot.json'), 'w'), separators=(',', ':'))
    json.dump({'replayDate': REPLAY, 'windowEnd': OUTCOME_TO, 'cohort': sorted(cohort), 'purchases': outcomes},
              open(os.path.join(OUT, 'outcomes.json'), 'w'), separators=(',', ':'))
    print(f'snapshot: {len(holders)} cardholders, {len(offers)} offers, {sum(map(len, events.values()))} events; cohort {len(cohort)}')

if __name__ == '__main__':
    main()
