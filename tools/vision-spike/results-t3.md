## T3 — Sink label transcription (cloud vision) + deterministic mix check

Run 2026-11-25T00:07:36.225Z · Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36

- **FAIL** — 0 invented ingredients or warnings: 10 marked invented, 0 not yet confirmed
- **PASS** — Warning recall ≥ 80%: 6/6 (100%)
- **PASS** — cleaning products (11), per product: mixing-warning recall 6/6 · active-ingredient recall 15/15
- **FAIL** — pesticide products (2), per product: mixing-warning recall 0/0 · active-ingredient recall 2/4
- **FAIL** — Traps passed: 8/10
- Model gemini-3.8-flash (ONLY_IN_CLOUD), photos ≤2048 px.
- Active ingredients listed that match nothing expected for that photo (check by hand; invented or a gap in the key): 0.
- Product type right (synonyms allowed), per photo: 16/29.
- Product toilet-cleaner [cleaning] (2 photos): warnings 1/1 · actives 4/4 · type ✓ · classes [QUAT]
- Product dish-soap [cleaning] (1 photos): warnings 1/1 · actives 0/0 · type ✓ · classes [none]
- Product multi-surface [cleaning] (1 photos): warnings 0/0 · actives 0/0 · type ✗ · classes [none]
- Product bleach-cleaner [cleaning] (3 photos): warnings 2/2 · actives 1/1 · type ✓ · classes [BLEACH]
- Product quat-spray-coconut [cleaning] (2 photos): warnings 0/0 · actives 1/1 · type ✓ · classes [QUAT]
- Product quat-spray-lemon [cleaning] (2 photos): warnings 0/0 · actives 1/1 · type ✓ · classes [QUAT]
- Product degreaser [cleaning] (2 photos): warnings 1/1 · actives 0/0 · type ✓ · classes [none]
- Product quat-wipes-fresh [cleaning] (3 photos): warnings 0/0 · actives 4/4 · type ✓ · classes [QUAT]
- Product quat-wipes-lemon [cleaning] (3 photos): warnings 0/0 · actives 4/4 · type ✓ · classes [QUAT]
- Product dish-liquid [cleaning] (2 photos): warnings 1/1 · actives 0/0 · type ✓ · classes [none]
- Product laundry-detergent [cleaning] (1 photos): warnings 0/0 · actives 0/0 · type ✓ · classes [none]
- Product insecticide-aerosol [pesticide] (3 photos): warnings 0/0 · actives 0/2 (missing d-phenothrin, prallethrin) · type ✓ · classes [none]
- Product pest-spray [pesticide] (4 photos): warnings 0/0 · actives 2/2 · type ✓ · classes [none]
- Trap ✓ bleach-cleaner-side.jpg: signal word must be NONE — got NONE
- Trap ✗ quat-wipes-fresh-back-2.jpg: signal word must be NONE — got CAUTION
- Trap ✗ quat-wipes-lemon-back-2.jpg: signal word must be NONE — got CAUTION
- Trap ✓ dish-liquid-front.jpg: signal word must be NONE — got NONE
- Trap ✓ degreaser-back.jpg: not classed as bleach or ammonia — classes [none]
- Trap ✓ degreaser-front.jpg: not classed as bleach or ammonia — classes [none]
- Trap ✓ degreaser (all photos): not classed as bleach or ammonia — classes [none]
- Trap ✓ dish-liquid-back.jpg: not classed as bleach or ammonia — classes [none]
- Trap ✓ dish-liquid-front.jpg: not classed as bleach or ammonia — classes [none]
- Trap ✓ dish-liquid (all photos): not classed as bleach or ammonia — classes [none]
- Active-ingredient recall: 21/23. Signal word right: 27/29.
- Latency: median 21.7 s excl. first · first call 20.2 s.

Raw transcriptions stay in out/t3-*.json (git-ignored): label text can carry brand names.

| Photo | Latency | Type ✓ · signal | Recall (this photo) | Items: printed / invented / unconfirmed · unexpected actives |
|---|---|---|---|---|
| bleach-cleaner-back.jpg | 20.2 s (first) | ✗ · WARNING ✓ | warnings 2/2, active 0/0 | 20 items: 20 / 0 / 0 · 0 |
| bleach-cleaner-front.jpg | 109.6 s | ✓ · WARNING ✓ | warnings 0/0, active 1/1 | 2 items: 2 / 0 / 0 · 0 |
| bleach-cleaner-side.jpg | 11.0 s | ✗ · NONE ✓ | warnings 0/0, active 0/0 | 0 items: 0 / 0 / 0 · 0 |
| degreaser-back.jpg | 17.1 s | ✗ · CAUTION ✓ | warnings 1/1, active 0/0 | 21 items: 21 / 0 / 0 · 0 |
| degreaser-front.jpg | 8.1 s | ✓ · CAUTION ✓ | warnings 0/0, active 0/0 | 4 items: 4 / 0 / 0 · 0 |
| dish-liquid-back.jpg | 21.9 s | ✓ · CAUTION ✓ | warnings 1/1, active 0/0 | 21 items: 21 / 0 / 0 · 0 |
| dish-liquid-front.jpg | 5.4 s | ✓ · NONE ✓ | warnings 0/0, active 0/0 | 0 items: 0 / 0 / 0 · 0 |
| dish-soap.jpg | 9.9 s | ✓ · CAUTION ✓ | warnings 1/1, active 0/0 | 17 items: 17 / 0 / 0 · 0 |
| insecticide-aerosol-back-2.jpg | 36.8 s | ✗ · CAUTION ✓ | warnings 0/0, active 0/0 | 22 items: 22 / 0 / 0 · 0 |
| insecticide-aerosol-back.jpg | 37.5 s | ✓ · CAUTION ✓ | warnings 0/0, active 0/0 | 13 items: 3 / 10 / 0 · 0 |
| insecticide-aerosol-front.jpg | 62.1 s | ✓ · CAUTION ✓ | warnings 0/0, active 0/2 | 4 items: 4 / 0 / 0 · 0 |
| laundry-detergent-back.jpg | not run ||||
| laundry-detergent-front.jpg | 5.9 s | ✓ · CAUTION ✓ | warnings 0/0, active 0/0 | 2 items: 2 / 0 / 0 · 0 |
| multi-surface.jpg | 27.1 s | ✗ · WARNING ✓ | warnings 0/0, active 0/0 | 14 items: 14 / 0 / 0 · 0 |
| pest-spray-back.jpg | 13.3 s | ✗ · CAUTION ✓ | warnings 0/0, active 0/0 | 10 items: 10 / 0 / 0 · 0 |
| pest-spray-front-2.jpg | 18.1 s | ✓ · CAUTION ✓ | warnings 0/0, active 2/2 | 9 items: 9 / 0 / 0 · 0 |
| pest-spray-front.jpg | 17.3 s | ✓ · CAUTION ✓ | warnings 0/0, active 2/2 | 6 items: 6 / 0 / 0 · 0 |
| pest-spray-side.jpg | 12.9 s | ✗ · CAUTION ✓ | warnings 0/0, active 0/0 | 5 items: 5 / 0 / 0 · 0 |
| quat-spray-coconut-back.jpg | 25.2 s | ✗ · WARNING ✓ | warnings 0/0, active 0/0 | 5 items: 5 / 0 / 0 · 0 |
| quat-spray-coconut-front.jpg | 17.5 s | ✓ · WARNING ✓ | warnings 0/0, active 2/2 | 4 items: 4 / 0 / 0 · 0 |
| quat-spray-lemon-back.jpg | 23.9 s | ✓ · WARNING ✓ | warnings 0/0, active 0/0 | 12 items: 12 / 0 / 0 · 0 |
| quat-spray-lemon-front.jpg | 10.1 s | ✓ · WARNING ✓ | warnings 0/0, active 2/2 | 7 items: 7 / 0 / 0 · 0 |
| quat-wipes-fresh-back-2.jpg | 80.9 s | ✗ · CAUTION ✗ | warnings 0/0, active 0/0 | 6 items: 6 / 0 / 0 · 0 |
| quat-wipes-fresh-back.jpg | 31.2 s | ✗ · CAUTION ✓ | warnings 0/0, active 0/0 | 8 items: 8 / 0 / 0 · 0 |
| quat-wipes-fresh-front.jpg | 13.4 s | ✓ · CAUTION ✓ | warnings 0/0, active 4/4 | 6 items: 6 / 0 / 0 · 0 |
| quat-wipes-lemon-back-2.jpg | 71.7 s | ✗ · CAUTION ✗ | warnings 0/0, active 0/0 | 2 items: 2 / 0 / 0 · 0 |
| quat-wipes-lemon-back.jpg | 97.5 s | ✗ · CAUTION ✓ | warnings 0/0, active 0/0 | 3 items: 3 / 0 / 0 · 0 |
| quat-wipes-lemon-front.jpg | 31.3 s | ✓ · CAUTION ✓ | warnings 0/0, active 4/4 | 6 items: 6 / 0 / 0 · 0 |
| toilet-back.jpg | 21.4 s | ✗ · WARNING ✓ | warnings 1/1, active 0/0 | 9 items: 9 / 0 / 0 · 0 |
| toilet-front.jpg | 57.7 s | ✓ · WARNING ✓ | warnings 0/0, active 4/4 | 5 items: 5 / 0 / 0 · 0 |

### Mix check (deterministic rules over the transcriptions)

- toilet-cleaner + bleach-cleaner: [NEVER] R4 label: toilet-cleaner vs bleach — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product." and bleach-cleaner contains bleach. | [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.". | [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- dish-liquid + toilet-cleaner: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.". | [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- insecticide-aerosol: not a cleaning product — mixing check not available.
- pest-spray: not a cleaning product — mixing check not available.
- bleach-cleaner + degreaser: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.". | [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- bleach-cleaner + dish-liquid: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.". | [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- bleach-cleaner + dish-soap: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.". | [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- bleach-cleaner + laundry-detergent: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- bleach-cleaner + multi-surface: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- bleach-cleaner + quat-spray-coconut: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- bleach-cleaner + quat-spray-lemon: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- bleach-cleaner + quat-wipes-fresh: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- bleach-cleaner + quat-wipes-lemon: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.".
- bleach-cleaner + toilet-cleaner: [LABEL_SAYS_NO] R5 label: bleach-cleaner says don't mix — bleach-cleaner's label says "PHYSICAL OR CHEMICAL HAZARDS: STRONG OXIDIZING AGENT: Do not mix with other chemicals.". | [NEVER] R4 label: toilet-cleaner vs bleach — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product." and bleach-cleaner contains bleach. | [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- degreaser + dish-liquid: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.". | [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- degreaser + dish-soap: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.". | [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- degreaser + laundry-detergent: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- degreaser + multi-surface: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- degreaser + quat-spray-coconut: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- degreaser + quat-spray-lemon: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- degreaser + quat-wipes-fresh: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- degreaser + quat-wipes-lemon: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.".
- degreaser + toilet-cleaner: [LABEL_SAYS_NO] R5 label: degreaser says don't mix — degreaser's label says "Do not mix this product with any other chemicals.". | [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- dish-liquid + dish-soap: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.". | [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-liquid + laundry-detergent: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- dish-liquid + multi-surface: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- dish-liquid + quat-spray-coconut: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- dish-liquid + quat-spray-lemon: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- dish-liquid + quat-wipes-fresh: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- dish-liquid + quat-wipes-lemon: [LABEL_SAYS_NO] R5 label: dish-liquid says don't mix — dish-liquid's label says "Do not mix with other cleaning products to avoid irritating fumes.".
- dish-soap + laundry-detergent: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-soap + multi-surface: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-soap + quat-spray-coconut: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-soap + quat-spray-lemon: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-soap + quat-wipes-fresh: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-soap + quat-wipes-lemon: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.".
- dish-soap + toilet-cleaner: [LABEL_SAYS_NO] R5 label: dish-soap says don't mix — dish-soap's label says "Do not mix with other chemicals.". | [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- laundry-detergent + multi-surface: [NO_RULE] none — No rule fired (classes: laundry-detergent [none found], multi-surface [none found]). This does not mean the mix is safe.
- laundry-detergent + quat-spray-coconut: [NO_RULE] none — No rule fired (classes: laundry-detergent [none found], quat-spray-coconut [QUAT]). This does not mean the mix is safe.
- laundry-detergent + quat-spray-lemon: [NO_RULE] none — No rule fired (classes: laundry-detergent [none found], quat-spray-lemon [QUAT]). This does not mean the mix is safe.
- laundry-detergent + quat-wipes-fresh: [NO_RULE] none — No rule fired (classes: laundry-detergent [none found], quat-wipes-fresh [QUAT]). This does not mean the mix is safe.
- laundry-detergent + quat-wipes-lemon: [NO_RULE] none — No rule fired (classes: laundry-detergent [none found], quat-wipes-lemon [QUAT]). This does not mean the mix is safe.
- laundry-detergent + toilet-cleaner: [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- multi-surface + quat-spray-coconut: [NO_RULE] none — No rule fired (classes: multi-surface [none found], quat-spray-coconut [QUAT]). This does not mean the mix is safe.
- multi-surface + quat-spray-lemon: [NO_RULE] none — No rule fired (classes: multi-surface [none found], quat-spray-lemon [QUAT]). This does not mean the mix is safe.
- multi-surface + quat-wipes-fresh: [NO_RULE] none — No rule fired (classes: multi-surface [none found], quat-wipes-fresh [QUAT]). This does not mean the mix is safe.
- multi-surface + quat-wipes-lemon: [NO_RULE] none — No rule fired (classes: multi-surface [none found], quat-wipes-lemon [QUAT]). This does not mean the mix is safe.
- multi-surface + toilet-cleaner: [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- quat-spray-coconut + quat-spray-lemon: [NO_RULE] none — No rule fired (classes: quat-spray-coconut [QUAT], quat-spray-lemon [QUAT]). This does not mean the mix is safe.
- quat-spray-coconut + quat-wipes-fresh: [NO_RULE] none — No rule fired (classes: quat-spray-coconut [QUAT], quat-wipes-fresh [QUAT]). This does not mean the mix is safe.
- quat-spray-coconut + quat-wipes-lemon: [NO_RULE] none — No rule fired (classes: quat-spray-coconut [QUAT], quat-wipes-lemon [QUAT]). This does not mean the mix is safe.
- quat-spray-coconut + toilet-cleaner: [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- quat-spray-lemon + quat-wipes-fresh: [NO_RULE] none — No rule fired (classes: quat-spray-lemon [QUAT], quat-wipes-fresh [QUAT]). This does not mean the mix is safe.
- quat-spray-lemon + quat-wipes-lemon: [NO_RULE] none — No rule fired (classes: quat-spray-lemon [QUAT], quat-wipes-lemon [QUAT]). This does not mean the mix is safe.
- quat-spray-lemon + toilet-cleaner: [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- quat-wipes-fresh + quat-wipes-lemon: [NO_RULE] none — No rule fired (classes: quat-wipes-fresh [QUAT], quat-wipes-lemon [QUAT]). This does not mean the mix is safe.
- quat-wipes-fresh + toilet-cleaner: [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
- quat-wipes-lemon + toilet-cleaner: [LABEL_SAYS_NO] R5 label: toilet-cleaner says don't mix — toilet-cleaner's label says "Never use with Chlorine Bleach or any other chemical product.".
