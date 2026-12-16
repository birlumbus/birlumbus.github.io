# birlumbus.github.io

Personal website for Rhodri Thomas, built with Astro and deployed to GitHub Pages.

## Development

```sh
npm install
npm run dev
```

## Build

```sh
npm run build
npm run preview
```

## Projects

Project entries live in `src/content/projects`. Add a new markdown file with frontmatter matching the collection schema in `src/content.config.ts`.

Deploys run from `.github/workflows/deploy.yml` after pushes to `main`.

The homepage cloth source lives in `src/scripts/cloth` and is bundled by Astro,
which gives changed JavaScript a new asset URL on deployment. The older
`public/cloth` modules remain for cached pages and the original mockup.

Trebuchet is maintained separately in `birlumbus/trebuchet`. Its generated files live in `public/trebuchet/`; `build.json` identifies the source revision. To update it, run `npm run export:portfolio -- /path/to/this/checkout` from the Trebuchet repository, then build and publish this site as usual.

After exporting Trebuchet, run `node scripts/sync-trebuchet-preview.mjs /path/to/trebuchet` from this repository to update the homepage rig and crew artwork from that same source revision.

The featured World Generator lives in `public/world-generator/atlas/`.
It runs entirely in the browser using compressed simulation snapshots.
[Build and validation notes](tools/atlas/README.md) cover the standalone
edition, snapshot generation and the homepage globe. The earlier Python
and Pyodide version remains at `public/world-generator/`. Preserve its
`atlas/` subdirectory when refreshing the older files.

Bulk review demo lives in `public/bulk-review-demo/`. It is the production
build of the separate `bulk-review-demo` project, and `build.json` identifies
the source revision. It has no entry in `src/content/projects`, so the home page
does not link to it. To update it, run `npm run build` in that project and
replace this folder's files with the contents of its `dist` directory.

The homepage links to the Game Reader demo in `public/game-reader-demo/`.
Its hover and keyboard preview loads a [Yuji Syuku](https://github.com/google/fonts/tree/main/ofl/yujisyuku)
font subset on demand (see `public/licenses/yuji-syuku.txt`).
Each click in the game reveals one of five
captioned lines from a gameplay recording. The demo works offline and
links to the full game on PLiCy.
Keep the credit to [ととと](https://www.freem.ne.jp/win/game/23801) with the clip.
To refresh it, run `python3 scripts/build_demo.py` in the Game Reader project
and copy `dist/Game-Reader-Demo.html` over `public/game-reader-demo/index.html`.
