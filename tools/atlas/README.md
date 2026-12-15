# World Generator release notes

The portfolio links to `/world-generator/atlas/`. The earlier M3 generator remains at `/world-generator/`, including all its original assets. The link in How it works leads back to that version. The Astro build copies the atlas as static files. There is no generation server, API key, external font or runtime download.

## What a seed does

The browser picks a completed 180-million-year simulation and deforms its elevation and plate fields together on a sphere. Six smooth twists preserve surface area in the continuous transformation. Seeded changes to regional uplift, relative sea level and relief alter shorelines and exposed land. A smooth depth adjustment, zero above 500 m depth and below 4,500 m, lowers intermediate submarine rises by up to 255 m. The original simulation files stay unchanged.

The plate overlay follows the same spherical transformation. Linework is an approximation using the nearest physical samples, lightly smoothed for display. Display plate numbers start at 1. The compact ID mapping and source hashes are in `sources.json`. The terrain grid is 2,048 × 1,024, roughly 20 km per equatorial pixel. Local elevations are illustrative, especially near coasts.

Different seeds can share recognizable continents and plate adjacencies. They do not simulate new plate motion. New world avoids the three most recently used source layouts. Entering a seed directly replays it. Decimal seeds up to 2⁶⁴−1 are accepted and hashed down to 32 bits, so collisions are possible. Preserve the source order and transformation parameters for this release. Future incompatible changes should use a new versioned route to keep shared links meaningful.

## Release checks

Use Node 22.12+ with the repository dependencies installed. From the root run the following.

```sh
node tools/atlas/test.cjs
node tools/atlas/view-test.cjs
node tools/atlas/home-preview.cjs
node tools/atlas/sweep.cjs 64
node --test tests/*.test.js
npm run build
python3 tools/atlas/standalone.py World-Generator.html
node tools/atlas/package-test.cjs dist/world-generator/atlas World-Generator.html
```

The first three tests check seeded output, input and rendering logic with an in-memory canvas, and the landing-page mesh. The sweep checks repeat avoidance, image coverage, plate IDs, land fraction and uniqueness. The package test compares transferred terrain, plate, elevation and ID buffers in separate JS workers for every source, using the actual offline document and Astro build.

For a real-browser check, use `npm run preview`. Follow the homepage link, also open the standalone HTML directly, and check these cases on a desktop and phone.

- Time a cold load and New world through first visible terrain. Target 10–15 seconds with a 60-second ceiling. One uncached source transfers around 2.2 MB. Network speed and browser rendering are additional to worker test times.
- Change seed, press Return, generate again, then use Back. Inspect a coast and toggle Plates. Confirm that the same location stays selected. Test drag, wheel, pinch, keyboard controls and Reset.
- Check the flat map across the longitude seam. Save a PNG with and without Plates. Verify a 2,048 × 1,024 image. Copy a view link and open it in another tab. The standalone edition copies a seed instead of a local path.
- Check that the original generator remains reachable and that the portfolio preview still rotates. Publish via the existing GitHub Pages workflow after review. Revert the atlas change to undo the new route and restore the previous project link.

## Source data and validation

The published .bin files are sufficient for deployment. The research workspace is needed only to add or repack source worlds. Let W be the absolute path to ocean-surface-repair. Existing Recipe 22 review snapshots can be reproduced with these commands.

```sh
"$W/run.zsh" tools/atlas/pack.py "$W/fresh/22/seed-7" "$W/fresh/22/seed-2019" "$W/fresh/22/seed-7619"
"$W/run.zsh" tools/atlas/pack.py --stage demo1 /path/to/another/seed-directory
```

Each input needs the complete physical world plus its corresponding display-stage INPUTS.json and RASTER.npz. The exporter checks time, seed and physical hashes, the alignment of physical and display elevations, and plate mask preservation. It delta-encodes height in 4 m steps and writes plate labels, then compresses both with gzip. Rebuild the small homepage globe with `node tools/atlas/home-preview.cjs --write` after any intentional change to seed 0.

The review sources 7, 2019 and 7619 passed the eight ocean checks but missed four to six older checks per source. The default research launcher still selects Recipe 13. The Recipe 22 research verifier expects a saved reference for each of the original three seeds. Extra source worlds use the same physical configuration and Recipe 22 display treatment in a separate export path. It reads each world's actual pre-ocean input. The export path reproduced the saved seed 7 raster, surface heights and normals byte for byte. Additional worlds have no paired historical qualification.

For independent display checks, generate variations and compare seven absolute ocean criteria. The eighth criterion compares shelf width against a previous build of the same source and is inapplicable to new variations.

```sh
node tools/atlas/sample.cjs /tmp/atlas-samples 5 820033
"$W/run.zsh" tools/atlas/ocean-audit.py "$W" /tmp/atlas-samples/*.i16
```

Each output contains the actual measurements and any misses. These checks describe only the selected seeds. They do not establish general physical accuracy.

## Opening view

![Opening globe and plate overlay rendered from seed 0](preview.jpg)

## December 15, 2026 release candidate

Seven independent source histories are included. The four new export seeds are 31415, 57721, 27182 and 10091. Two raw sources (57721 and 10091) missed the remote shallow-water threshold. Seed 27182 met 29 of 32 regional land clauses in its last display-stage pass. The additional worlds are demo inputs, with no claim of meeting the full historical or ten-minute research contract.

After fixing the depth curve, five fresh browser-style seed variations per source met all seven absolute ocean checks. [Per-seed measurements](validation.json) record the resulting 35 checksheets. The sample command above reproduces the cohort. These are new variations of the same source histories, so they do not validate independent geological simulations.

A separate 64-seed local test took 382–432 ms per generation (median 390 ms), with land fractions of 24.6–31.8%. This includes reading local data, decoding and producing the image buffers. The offline and site workers matched byte for byte. The Astro build and all 60 portfolio tests passed. Browser controls were exercised through a memory canvas. Real desktop and phone loading, interaction and download checks remain open.
