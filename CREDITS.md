# Credits and licenses

The code is MIT (see `LICENSE`). These parts come from other people and keep their own terms.

| What | Files | Source | License |
|---|---|---|---|
| Building shapes and heights | `world/buildings.json` | City of San Francisco, [DataSF Building Footprints](https://data.sfgov.org/d/ynuv-fyni), plus newer towers and detailed parts from [Overture Maps](https://overturemaps.org), © OpenStreetMap contributors | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) for the combined file |
| Streets | `world/roads.json` | Overture Maps, © OpenStreetMap contributors | ODbL 1.0 |
| Course routes | `world/courses.json` | Computed here from the building data | ODbL 1.0 |
| Aerial photos | `world/base.jpg`, `world/p*.jpg` | [USGS The National Map](https://basemap.nationalmap.gov), color adjusted | Public domain |
| Terrain | `world/terrain.json` | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (USGS 3DEP and other sources) | See the [attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| Trees | `world/trees.json` | Placed here where the aerial photos are green | MIT, same as the code |
| Dex's body and skeleton | `assets/dex.json` | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), `Police_Male_01`, with the head and gear removed | MIT, see `assets/ROCKETBOX_LICENSE.md` |
| Dex's suit and helmet | `assets/suit.jpg`, `assets/dex.json` | Suit projected from two AI-generated reference pictures (`tools/dex`), helmet modelled in code | MIT, same as the code |
| Water ripples | `assets/waternormals.jpg` | [three.js](https://github.com/mrdoob/three.js) examples | MIT, see `lib/THREE_LICENSE` |
| 3D engine | `lib/` | [three.js](https://threejs.org) r187 | MIT, see `lib/THREE_LICENSE` |

If you share a changed version of the ODbL files, share it under ODbL too and keep the credit
"© OpenStreetMap contributors, Overture Maps Foundation, City of San Francisco". The game shows it on the start screen.

Everyone in the game is made up. Real buildings appear because the map is real. Nobody who owns them is involved.
