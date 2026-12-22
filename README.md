# Dex over San Francisco

A hard flying game in the browser. Dex sold a smart toaster company for $40B and bought himself the ability to fly. The city would like him to stop.

**[Play it](https://partnerships2-ship-it.github.io/dex-over-sf/)** in desktop Chrome. No install, about 25 MB to load.

![Flying through the south tower of the Golden Gate Bridge](docs/bridge.jpg)

The city is real: about 115,000 buildings at their measured heights, real hills, real aerial photos, 12,000 street sections. It's all open data.

| | |
|---|---|
| ![Downtown slalom](docs/downtown.jpg) | ![Sutro storm](docs/storm.jpg) |

## Five courses

1. **Bridge run:** under the deck, over the traffic, through both towers.
2. **The Rock:** Alcatraz has missile launchers now.
3. **Downtown slalom:** 30 gates between the real towers of the financial district.
4. **Salesforce climb:** spiral up the tallest tower in the city, then land on it.
5. **Sutro storm:** crosswinds, lightning, missiles, drones.

Miss five gates and you're done. Three on Brutal.

## Controls

| Key | Does |
|---|---|
| Mouse | Steer |
| W / S | Fly / brake |
| A / D | Slide left / right |
| Space / C | Up / down. Come in slowly to land, then walk or run |
| Shift | Boost. Smashes drones, but it runs out |
| Q / E | Roll. Dodges anything and shakes off missiles |
| R / M / Esc | Restart, sound, pause |

## Run it yourself

It's plain JavaScript, with no build step. Any static server works:

```sh
git clone https://github.com/partnerships2-ship-it/dex-over-sf.git
cd dex-over-sf
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How it's put together

| File | What's in it |
|---|---|
| `main.js` | Game loop, flight, camera, HUD, menus |
| `missions.js` | The courses and everything that tries to kill you |
| `city.js` | Streams the city in 1 km tiles: buildings, streets, traffic, trees |
| `landmarks.js` | Both bridges, Sutro Tower, the Ferry Building clock, boats |
| `atmosphere.js` | Sky, haze, fog bank, water |
| `hero.js` | Dex. All his movement is computed, there are no animation files |
| `world/` | The packed map |
| `tools/map/` | Scripts that rebuild `world/` from public data. Run `build.sh` |
| `tools/dex/` | Scripts that build Dex |
| `tools/bot.py` | A bot that flies every course, to check they're beatable |

To add a course, copy an entry in `makeCourses()` in `missions.js` and change the gates.

## Good to know

- Building walls and windows are generated. The shapes and heights are real, the faces aren't.
- It looks best from the air. Streets are simple up close.
- Phones can fly around, but the courses are built for a keyboard and mouse.

## License

Code is MIT. The building and street data is ODbL. Full list in [CREDITS.md](CREDITS.md).

Built with Claude Opus 5.6.
