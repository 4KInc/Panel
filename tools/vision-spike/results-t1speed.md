## Panel round 3 — T1 speed variants (cloud vision)

Run 2026-11-24T17:05:28.830Z · Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36

Baseline (round 1 maps): gemini-3.8-flash, default thinking, 1536 px, ~15 recipes.

- **PASS** — thinking LOW: median 12.9 s (max 22.7 s) · right controls 8/9 · no invented 9/9 · boxes same as rated baseline (median) 87%, given on a 0–1000 scale on 6/9 photos (rescaled) · tokens: thinking —, output 1842 · errors 0
- **PASS** — thinking LOW, no recipes: median 8.8 s (max 37.4 s) · right controls 9/9 · no invented 9/9 · boxes same as rated baseline (median) 39%, given on a 0–1000 scale on 7/9 photos (rescaled) · tokens: thinking —, output 1032 · errors 0
- **PASS** — thinking LOW, no recipes, 1024 px: median 9.2 s (max 16.5 s) · right controls 9/9 · no invented 8/9 · boxes same as rated baseline (median) 35%, given on a 0–1000 scale on 7/9 photos (rescaled) · tokens: thinking —, output 1085 · errors 0
- **PASS** — thinking LOW, no recipes, native box_2d: median 10.4 s (max 20.8 s) · right controls 9/9 · no invented 8/9 · boxes same as rated baseline (median) 79%, given on a 0–1000 scale on 0/9 photos (rescaled) · tokens: thinking —, output 1011 · errors 0
- **PASS** — default thinking, no recipes: median 19.7 s (max 25.5 s) · right controls 8/9 · no invented 9/9 · boxes same as rated baseline (median) 86%, given on a 0–1000 scale on 2/9 photos (rescaled) · tokens: thinking 976, output 1460 · errors 0
- **PASS** — thinking LOW, native box_2d, ~15 recipes: median 12.3 s (max 16.0 s) · right controls 8/9 · no invented 7/9 · boxes same as rated baseline (median) 94%, given on a 0–1000 scale on 0/9 photos (rescaled) · tokens: thinking —, output 1433 · errors 0
- **PASS** — thinking LOW, native box_2d, ~5 recipes: median 10.3 s (max 17.5 s) · right controls 9/9 · no invented 9/9 · boxes same as rated baseline (median) 90%, given on a 0–1000 scale on 0/9 photos (rescaled) · tokens: thinking —, output 1188 · errors 0
- **FAIL** — round 4 split: fast map (LOW, box_2d, no recipes) + text-only recipes call (default thinking): median 25.7 s [map with boxes 10.4 s + recipes call 16.2 s, medians] (max 41.5 s) · right controls 9/9 · no invented 8/9 · boxes same as rated baseline (median) 79%, given on a 0–1000 scale on 0/9 photos (rescaled) · tokens: thinking 787, output 1260 · errors 0

T2 below ran on maps from: Round 3: round 4 split: fast map (LOW, box_2d, no recipes) + text-only recipes call (default thinking).
