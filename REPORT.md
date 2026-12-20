# Verification report

## Passed (automated, `./run_all.sh`)
- **Pipeline:** 4,000 cardholders, 200 offers, 39,621 events and 571,800 transactions prepared. Lookback is 2026-09-15..2026-10-14 and the cohort is 400.
- **Engine (18/18).**
  - All 20,000 customer one-liners match the independent Python oracle, and every wording branch is tested.
  - All 25 workbook positions plus the "H02819 next" list.
  - The engine matches the independent Python oracle on all 4,000 IDs, with five distinct merchants each and stable repeats.
  - Catalog: 173 live offers, 90 percentage, 4 unfunded.
  - H02819: 75 unseen / 2 seen; funding $1,970 / 394 slots → $1,965 / 393 slots; $20.00 cashback from F1185 on Oct 9; F1187 expires today.
  - Evaluation: 75/400 vs 73/400; 67 / 8 / 6 / 319.
  - Percentage-offer activation is blocked.
  - Zero-dollar redemption, missing data vs zero, idempotency, the last slot, strict-before dates and expiry boundaries.
  - A static check that no future data reaches the bundle.
- **Browser (15/15, Chromium, file://, every non-file request aborted, 0 external requests, 0 console errors).**
  - One-line card strip; identical tile size and logo placement in both lists; all 7,016 distinct one-liners fit in two lines at desktop and 360 px; tap-anywhere activation activates once on a double tap; "Added to card" sits under the merchant name with the amount centered.
  - No third-party branding anywhere on the page or in its title; no cashback period on the main screen; three full tiles visible before scrolling (desktop and 390 px).
  - Go to website after activation for every offer (and before activation for online offers), with focus returning on Back and zero calls.
  - Both activation paths and the direct "View activated offers" route.
  - All five dismissal paths with zero calls.
  - Refresh counts (1 → 2) with the refreshed IDs F1092 F1153 F1008 F1060 F1144.
  - Search and pills, including empty results with Clear filters.
  - Website preview for CartCloud Plus only.
  - Failed reservation; duplicate taps reserving once.
  - Reviewer notes for H00561, H01899 and H00763; Why table only for H02819.
  - ID lookup (valid, invalid, stale responses); judge panel (state preserved, no impressions while covered); Reset.
  - Keyboard focus trap and return.
  - 390 px mobile: no horizontal scroll, 44 px targets, drawer with Why first.
  - H02122 percent formatting (10% back, $20 minimum, Nov 3).

## Not completed / not verifiable here
- Real phones, Safari/WebKit and Firefox: only Chromium was run (desktop and 390 px emulation).
- Screen readers (VoiceOver/NVDA): ARIA labels, live regions and focus order were checked programmatically only.
- The Excel workbook was not available here. Positions were checked against the tables in the brief, not against the file.
- The GitHub Pages copy cannot be fetched from this sandbox (host not allowlisted). Deployment was confirmed via the GitHub API status only.
- Impression timing is simulated with IntersectionObserver in a headless browser. Real-device scroll behaviour is unverified.
