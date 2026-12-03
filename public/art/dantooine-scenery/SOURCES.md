# Dantooine stock scenery finishes

For the exact stock FoC **Dantooine Uprising** skirmish, use two [Poly Haven CC0](https://polyhaven.com/license) scans. The ALO meshes, placement, stock cutout plants, and shadow/collision geometry are not included or modified.

| Reviewed surface | Scan | Native master | Mounted repeat |
|---|---|---:|---:|
| `W_TempRockClstr00..03` · exposed fractures | [Rock Face 03](https://polyhaven.com/a/rock_face_03), reuse the `tatooine-ground` cook | 2048² | 5.4 m |
| `W_Ruins00..03` · weathered, jointed masonry | [Old Stone Wall](https://polyhaven.com/a/old_stone_wall) | 2048² | 6 m |

`materials.json` records the source-scale cook and cooked hashes; `sources.json` pins and credits the four first-party input channels. The larger mounted repeats are deliberate: keep large fissures legible from squad height and several irregular joints visible on a ruin face. The renderer uses world-space triplanar projection on the stock faces, with signed normal slopes and packed roughness; it does not displace the geometry or bake new shadows. The [scenery binding](../../../tools/remaster/terrain/5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4.scenery.json) pins the mounted model and texture winners, expected placements, donor hashes and render scales. Only the matching opaque textured surfaces are swapped; hidden/untextured slots and unrelated props are excluded.

Rebuild the local art from the repository root:

```sh
python tools/remaster/cook-polyhaven.py cook public/art/dantooine-scenery/cook.json
node tools/remaster/bind-land.mjs 5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4
```
