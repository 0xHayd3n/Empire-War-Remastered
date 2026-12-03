"""Give pinned Poly Haven cutouts an RGB gutter without altering their silhouettes."""
from pathlib import Path
from PIL import Image
import numpy as np

ART = Path(__file__).resolve().parents[1] / 'public' / 'art'
for stem in ('grass', 'meadow'):
    source = np.asarray(Image.open(ART / 'endor-grove' / (stem + '.png')).convert('RGBA'))
    work = source.copy()
    covered = work[:, :, 3] >= 128
    # Propagate nearest available RGB along the four neighbors. Do not wrap the
    # atlas, change alpha, or overwrite any opaque texel.
    for _ in range(24):
        old = covered.copy()
        for a, b in ((np.s_[1:, :], np.s_[:-1, :]), (np.s_[:-1, :], np.s_[1:, :]),
                     (np.s_[:, 1:], np.s_[:, :-1]), (np.s_[:, :-1], np.s_[:, 1:])):
            add = ~covered[a] & old[b]
            work[a][add, :3] = work[b][add, :3]
            covered[a][add] = True
    assert np.array_equal(source[:, :, 3], work[:, :, 3])
    opaque = source[:, :, 3] >= 128
    assert np.array_equal(source[opaque], work[opaque])
    Image.fromarray(work).save(ART / 'dantooine-ground' / (stem + '-cutout.png'))
