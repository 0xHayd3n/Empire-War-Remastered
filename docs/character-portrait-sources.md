# Character portraits in Surface Command

The card can show a local high-detail illustration of an exact character. Its mounted miniature, company, orders and combat data stay intact. The two earlier cosplay photographs have been removed. The reference source for the new cutouts is **StarWars.com’s Databank**, not Wikipedia, fan photography or an actor out of character. Source URLs and pinned image hashes for each prepared portrait are in [`tools/databank-portrait-recipes.json`](../tools/databank-portrait-recipes.json). The project does not include or relicense the site's photographic assets.

To install the complete roster set alongside its parent overhaul, see [Roster portrait companions](roster-companions.md). The ZIP contains the usable art, not just source URLs.

## Private preparation

With a current Universal launcher running, prepare artwork you are entitled to use (Pillow, NumPy, ONNX Runtime, and Chrome/`playwright-core` for installation):

```
python tools/build-databank-hd.py --out <private-portrait-folder>
node tools/capture-character-models.cjs <private-portrait-folder>
node tools/install-character-portraits.mjs --images <private-portrait-folder>
node tools/check-reviewed-roster.cjs
```

The second command is optional. It photographs the installed cinematic Mon Mothma, Fall of the Republic Padmé and Nute Gunray, and Thrawn’s Revenge’s Thrawn at 1536px, resolving to 768px. These are genuine model captures, not higher-polygon remeshes or additional playable units. Mon Mothma’s actual cinematic pose can also represent her on the placement map. The card prefers the first-party illustration where both are available.

**Automatic background removal:** the preparation step runs [BiRefNet-lite](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX) locally. Each recipe specifies a **rectangle**, never a foreground polygon: it selects the right person in the shot. The model produces the alpha matte; the color pixels come from the original-resolution source. The 768px PNG has a soft lower hem and feathered cut edges. An already cropped hat, waist behind a rail or partially occluded arm cannot be reconstructed by background removal. The output size is not a claim of new source detail. For offline processing use `--model <pinned-model.onnx> --sources <folder>` with originals named `<slug>.image`. Publication/distribution of the photographs is not implied by their being on an official site. The normal game neither contacts the site nor runs neural inference.

**Coverage:** The local library is mount-, revision- and edition-scoped. Only exact unit/type aliases are served, not ships, place names or people who merely share a family name. When no approved high-detail likeness is available, the existing mounted model or icon stays in place. Bodyless administrator medallions keep their original face without the ornamental rim; a 50px medallion is not relabelled HD. The pack set includes characters without a verified Databank likeness. No alternate person, cosplay or generic 3D body is substituted. Restart a launcher predating `swr-still-library` before looking for installed PNGs.
