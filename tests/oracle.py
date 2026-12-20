#!/usr/bin/env python3
"""Independent re-implementation of the V1 contract from the raw CSVs (no shared code
with src/ranker.js). Writes every cardholder's V1 and generic lists with reasons.
Usage: python3 -I tests/oracle.py csv_dir out.json"""
import csv, hashlib, json, os, sys
from collections import defaultdict
from decimal import Decimal

D, OUT = sys.argv[1], sys.argv[2]
R, LB0, LB1 = '2026-10-15', '2026-09-15', '2026-10-14'
def rows(n):
    with open(os.path.join(D, n), newline='', encoding='utf-8') as fh:
        yield from csv.DictReader(fh)
merch = {m['merchant_id']: m for m in rows('merchants.csv')}
offers = list(rows('offers.csv'))
for o in offers:
    o['category'] = merch[o['merchant_id']]['category']; o['name'] = merch[o['merchant_id']]['merchant_name']
live = [o for o in offers if o['start_date'] <= R <= o['end_date']]
pre = lambda s: bool(s) and s < R
ev = defaultdict(dict); commit = defaultdict(int)
for e in rows('offer_events.csv'):
    if (e['cardholder_id'], e['offer_id']) not in [(k, x) for k in [e['cardholder_id']] for x in ev[e['cardholder_id']]] and pre(e['activated_date']):
        commit[e['offer_id']] += 1
    ev[e['cardholder_id']][e['offer_id']] = e
spend = defaultdict(lambda: defaultdict(Decimal)); tot = defaultdict(Decimal)
amounts = defaultdict(lambda: defaultdict(list))      # 30-day purchase amounts, for the customer one-liner
for t in rows('transactions.csv'):
    if LB0 <= t['date'] <= LB1:
        a = Decimal(t['amount']); spend[t['cardholder_id']][t['merchant_category']] += a; tot[t['merchant_category']] += a
        if a > 0: amounts[t['cardholder_id']][t['merchant_category']].append(a)
PH = {'grocery': 'groceries', 'online retail': 'online shopping', 'pharmacy': 'pharmacy purchases'}
def usd(x, dec):
    x = Decimal(x).quantize(Decimal('0.01'))
    return f'${x:,.2f}' if dec or x != x.to_integral_value() else f'${x:,.0f}'
def reward(o): return (usd(o['reward_value'], False) if o['reward_type'] == 'cashback_fixed' else o['reward_value'] + '%') + ' back'
def reason(o, s):
    if s > 0: return f"You spent {usd(s, True)} on {PH.get(o['category'], o['category'].lower())} in the last 30 days."
    m = Decimal(o['min_spend'])
    return f"Earn {reward(o)}" + (f" when you spend {usd(m, False)} or more" if m > 0 else ' on a purchase') + f" at {o['name']}."
NOUN = {'grocery': 'grocery', 'online retail': 'online'}
def pitch(cid, o):
    s = spend[cid].get(o['category'], Decimal(0)); am = amounts[cid].get(o['category'], [])
    if s <= 0 or not am: return reason(o, Decimal(0))
    noun, m, pay = NOUN.get(o['category'], o['category'].lower()), Decimal(o['min_spend']), reward(o)
    n = len(am); q = sum(1 for a in am if a >= m) if m > 0 else n
    if n == 1:
        return f"Your last {noun} purchase was {usd(s, True)}. " + (f"The next one like it here earns {pay}." if q else f"Spend {usd(m, False)} here and get {pay}.")
    if m == 0: return f"You made {n} {noun} purchases in the last 30 days. Your next one here earns {pay}."
    if q == n: return f"Your last {n} {noun} purchases were {'both' if n == 2 else 'all'} {usd(m, False)} or more. The next one here earns {pay}."
    if q: return f"{q} of your last {n} {noun} purchases {'was' if q == 1 else 'were'} {usd(m, False)} or more. Your next one here earns {pay}."
    return f"You spent {usd(s, True)} on {PH.get(o['category'], o['category'].lower())} in the last 30 days. Spend {usd(m, False)} here and get {pay}."
def rank(cid, generic=False, seen=(), act=()):
    e = ev.get(cid, {}); g = ([], [])
    for o in live:
        x = e.get(o['offer_id'])
        if x and (pre(x['redeemed_date']) or pre(x['activated_date'])) or o['offer_id'] in act: continue
        if o['reward_type'] != 'cashback_fixed': continue
        rv = int(o['reward_value'])
        if int(o['merchant_budget']) - commit[o['offer_id']] * rv < rv: continue
        w = tot[o['category']] if generic else spend[cid].get(o['category'], Decimal(0))
        k = (-w, hashlib.sha256(f"{cid}|{o['offer_id']}".encode()).hexdigest(), o['offer_id'])
        g[1 if (x and pre(x['shown_date'])) or o['offer_id'] in seen else 0].append((k, o))
    out, used = [], set()
    for grp in g:
        rem = [o for _, o in sorted(grp, key=lambda z: z[0])]
        while rem and len(out) < 5:
            cats, nxt, hit = set(), [], False
            for o in rem:
                if o['merchant_id'] in used: continue
                if len(out) < 5 and o['category'] not in cats:
                    out.append(o); used.add(o['merchant_id']); cats.add(o['category']); hit = True
                else: nxt.append(o)
            rem = nxt
            if not hit: break
    return out
res = {}
for h in rows('cardholders.csv'):
    c = h['cardholder_id']; v = rank(c)
    res[c] = {'v1': [[o['offer_id'], reason(o, spend[c].get(o['category'], Decimal(0))), reward(o), o['min_spend'], o['end_date'], pitch(c, o)] for o in v],
              'generic': [o['offer_id'] for o in rank(c, True)]}
first = [r[0] for r in res['H02819']['v1']]
res['_H02819_next'] = [o['offer_id'] for o in rank('H02819', seen=set(first), act={'F1108'})]
json.dump(res, open(OUT, 'w'))
print('oracle:', len(res) - 1, 'cardholders')
