# Verification report

## Important deviation: the reference kit was not supplied
The brief refers to `ranker.js`, `snapshot.json`, `results.json`, `layout.html`, `build.py`, `expected.json`, `top_five.csv`, `prepare.py`, `check.js`, `evaluate.py`, `fixtures.js`, a decision memo and an Excel file. **None of these were in the uploads.** Only the five CSVs and the PDF brief were. Following the brief's fallback ("If starting from the CSVs alone, implement the following exact contract"), I built the engine from the contract.

Consequences:
- **Not verified: byte-for-byte match with the reference `reason` function and fixtures.** The 25 acceptance IDs and the 68/73 result are reproduced exactly. Reason text follows the brief's template, and the brief's own example (`You spent $934.51 on dining in August.`) is reproduced verbatim for H00454 #1. It could not be compared to `expected.json` / `top_five.csv`, though, because those files were not supplied.
- **The zero-history wording is my own.** I wrote: `Earn $50 back on a single purchase of $300 or more at RailNorth House.` It appears in 92 of the 20,000 recommendation slots, across 82 cardholders. None of the 25 acceptance slots uses it. If the kit's wording differs, change `reason()` in `src/ranker.js` (one function) and the oracle's `reason()`.
- **The tie order is computed in the page, not stored in the snapshot.** It uses a dependency-free SHA-256 that is tested against Node's `crypto`. All 4,000 × 5 orderings are cross-checked against Python `hashlib` through the oracle.
- No memo or Excel file was touched. None was present.

## Passed (33 automated tests, all green)
**Engine (21):**
- All 25 acceptance ranks match, plus terms (checked against the raw `offers.csv`) and exact reasons.
- All 4,000 IDs match the independent Python oracle: V1 IDs, V1 reasons and generic IDs.
- Frozen check: 4,000/4,000 IDs get five distinct, unseen, fundable offers. No reservation is made.
- Historical check: V1 68/400 (17.00%), generic 73/400 (18.25%), gap −1.25 pp. The H00763 failure case is reproduced: no August travel spend, F1152 RailNorth House ranked #2 by the generic benchmark, $859.19 purchase on Oct 26 against a $300 minimum, offer ends Oct 27.
- SHA-256 vectors, including non-ASCII input.
- Money formatting.
- ID normalization: all 4,000 IDs work in lower case with stray spaces; 12 invalid inputs are rejected, and none resolves to another customer.
- Refresh is stable.
- "Next visit" marks exactly the five shown offers as seen.
- A redemption excludes the offer even when reward_paid is 0. Tested on the first live real row with a $0 reward.
- The four over-committed live offers are excluded and cannot be activated.
- No history gives a terms-only reason.
- Fewer than five merchants returns what exists, without weakening any rule.
- Unseen offers come before seen ones.
- Category rotation works across passes.
- An event dated exactly on the replay date is ignored.
- Funding: redeemed activations still commit; duplicate event rows commit once; the last funded slot works with a shared balance; duplicate activation is refused; customers are isolated; Reset restores everything.
- The seven-day flag boundary is correct (6 days flagged, 7 not).
- Percentage offers can never be reserved.
- A static check confirms the ranker has no clock, randomness or network, and never reads outcomes.

**Mutation check:** five deliberate bugs were injected into `ranker.js`. Four were caught immediately. The fifth was equivalent under the data's event order, but it revealed an untested path (duplicate event rows). I added a test for it, and it now fails as expected.

**Browser (12), Chromium, opening `file://` with every non-file request blocked:**
- No external requests and no console errors.
- Opens on H00454 with replay date, labeled input, examples and Reset.
- Cards show exactly one engine reason each, and no IDs, reservation data or causal claims.
- Messy input works; invalid IDs show an error and no customer.
- The acceptance IDs and seven other IDs render the engine order.
- The plus button reserves once despite three rapid clicks, removes the card, fills the gap, confirms, and moves the offer to Activated, sorted by expiry with an "Ends today" flag.
- Customer isolation and the shared balance hold; Reset works.
- Refresh and next visit behave as specified.
- Reviewer panel: counts, exclusions, dollars, benchmark, H00763 callout.
- Draining one cardholder's inventory shows the limited notice, then the empty state, and the activations stay visible.
- Keyboard: visible focus, Enter activates, focus moves to the next offer, arrow keys switch tabs.
- 390 px mobile: no horizontal scroll, and the cardholder view comes before the reviewer panel.
- The judge view has the required content, and "Inspect H00763" works.

## Not verified
- Safari, Firefox, real iOS/Android devices and screen readers (VoiceOver/NVDA). Only headless Chromium was tested. ARIA roles, labels and live regions are in place but were not heard through a screen reader.
- Comparison with the missing reference fixtures (see above).
- Visual review was done on screenshots only (desktop 1360×900, mobile 390×844).
