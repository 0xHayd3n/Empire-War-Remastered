# Dantooine ground and painted pasture

This pack contains the native 2K [Leafy Grass](https://polyhaven.com/a/leafy_grass) terrain scan under [CC0](https://polyhaven.com/license). [`sources.json`](sources.json) pins the terrain scans' original four channels and credits; [`materials.json`](materials.json) pins the local cooked color/height and normal/roughness DDS files. The developer map brief's reference images are not runtime art.

Rebuild from the repository root using the pinned inputs and reviewed material scales:

```sh
python tools/remaster/cook-polyhaven.py cook tools/remaster/terrain/5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4.json
```

The recipe also references existing native 2K packs, including [Dry Ground Rocks](https://polyhaven.com/a/dry_ground_rocks) for the unchanged muster and worn tracks and [Forest Ground 05](https://polyhaven.com/a/forest_ground_05) for fine loam. The loam replaces unsupported sward inside the map and on the unplanted outskirts; a restrained share of the sward remains as thatch under real grass. The grass above the scan is generated from map-specific polygon density paint, not tuft models. Earlier padded tuft cutouts and their cook are not used by the current binding. The nine hand-placed broadleaf anchors still use the licensed [Jacaranda geometry and atlas](../yavin-jungle/SOURCES.md).
