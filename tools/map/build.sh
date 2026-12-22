#!/bin/sh
# Rebuild /world from open data. About 250 MB of downloads and a few minutes.
#   pip install numpy opencv-python-headless shapely pyarrow
set -e
cd "$(dirname "$0")"
for s in 1_buildings 2_photos 3_terrain 4_towers 5_landmark_parts 6_streets 7_pack 8_courses; do echo "== $s"; python3 $s.py; done
