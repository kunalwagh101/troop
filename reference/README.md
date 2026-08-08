# reference/

`purelane-homepage.html` is the design prototype exactly as supplied, byte for
byte. It is committed here for three reasons:

1. **The port is reproducible.** `tools/port-prototype-css.mjs` reads this file
   and regenerates every Purelane stylesheet. Run it and you should get the
   committed output back unchanged.
2. **Fidelity is testable.** `tests/visual/` loads this file in a real browser
   alongside the built sections and compares computed styles, so "pixel
   accurate" is an assertion rather than a claim.
3. **It is the spec.** The brief says "the design is the spec, the code is
   not". When the two disagree, this file wins on appearance and
   `docs/PROTOTYPE-AUDIT.md` records where the code was changed and why.

Do not edit it.
