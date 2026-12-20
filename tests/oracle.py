#!/usr/bin/env python3
"""Independent re-implementation of the V1 contract, straight from the raw CSVs.
It shares no code or intermediate files with src/ranker.js. tests/engine.test.js
compares every cardholder's V1 and generic top five, terms and reasons to it.
Usage: python3 -I tests/oracle.py data_dir out.json"""
import csv, hashlib, json, sys, os
from collections import defaultdict
from decimal import Decimal

D, OUT = sys.argv[1], sys.argv[2]
R = '2026-10-15'
rd = lambda n: list(csv.DictReader(open(os.path.join(D, n), newline='', encoding='utf-8')))
merchants = {m['merchant_id']: m for m in rd('merchants.csv')}
offers = rd('offers.csv')
for o in offers:
    o['category'] = merchants[o['merchant_id']]['category']
    o['merchant_name'] = merchants[o['merchant_id']]['merchant_name']
live = [o for o in offers if o['start_date'] <= R <= o['end_date']]
before = lambda s: bool(s) and s < R
ev = defaultdict(dict); commit = defaultdict(int)
for e in rd('offer_events.csv'):
    ev[e['cardholder_id']][e['offer_id']] = e
    if before(e['activated_date']): commit[e['offer_id']] += 1
spend = defaultdict(lambda: defaultdict(Decimal)); total = defaultdict(Decimal)
for t in csv.DictReader(open(os.path.join(D, 'transactions.csv'), newline='', encoding='utf-8')):
    if '2026-08-02' <= t['date'] <= '2026-08-31':
        a = Decimal(t['amount']); spend[t['cardholder_id']][t['merchant_category']] += a; total[t['merchant_category']] += a
PHRASE = {'grocery': 'groceries', 'retail': 'retail shopping', 'online retail': 'online shopping', 'pharmacy': 'pharmacy purchases'}
def dollars(x):
    x = Decimal(x).quantize(Decimal('0.01'))
    return f'${x:,.0f}' if x == x.to_integral_value() else f'${x:,.2f}'
def reason(o, s):
    if s > 0: return f"You spent {dollars(s)} on {PHRASE.get(o['category'], o['category'])} in August."
    rv = dollars(o['reward_value']) if o['reward_type'] == 'cashback_fixed' else o['reward_value'] + '%'
    ms = Decimal(o['min_spend'])
    terms = f'a single purchase of {dollars(ms)} or more' if ms > 0 else 'a single purchase'
    return f"Earn {rv} back on {terms} at {o['merchant_name']}."
def rank(cid, generic):
    e = ev.get(cid, {}); groups = [[], []]
    for o in live:
        x = e.get(o['offer_id'])
        if x and (before(x['redeemed_date']) or before(x['activated_date'])): continue
        if o['reward_type'] != 'cashback_fixed': continue
        rv = int(o['reward_value'])
        if int(o['merchant_budget']) - commit[o['offer_id']] * rv < rv: continue
        w = total[o['category']] if generic else spend[cid].get(o['category'], Decimal(0))
        key = (-w, hashlib.sha256(f"{cid}|{o['offer_id']}".encode('utf-8')).hexdigest(), o['offer_id'])
        groups[1 if x and before(x['shown_date']) else 0].append((key, o))
    out, used = [], set()
    for g in groups:
        rem = [o for _, o in sorted(g, key=lambda k: k[0])]
        while rem and len(out) < 5:
            cats, nxt, any_pick = set(), [], False
            for o in rem:
                if o['merchant_id'] in used: continue
                if len(out) < 5 and o['category'] not in cats:
                    out.append(o); used.add(o['merchant_id']); cats.add(o['category']); any_pick = True
                else: nxt.append(o)
            rem = nxt
            if not any_pick: break
    return out
res = {}
for h in rd('cardholders.csv'):
    cid = h['cardholder_id']
    v1 = rank(cid, False)
    res[cid] = {
        'v1': [[o['offer_id'], reason(o, spend[cid].get(o['category'], Decimal(0))), o['merchant_name'], o['reward_value'], o['min_spend'], o['end_date']] for o in v1],
        'generic': [o['offer_id'] for o in rank(cid, True)]}
json.dump(res, open(OUT, 'w'))
print(f'oracle: {len(res)} cardholders')
