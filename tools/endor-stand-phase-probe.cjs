// Instrument only the mounted benchmark's response for endor-thicket.js.
// Open/close every span on the original path, including early rejections.
function addStandPhaseProbes(source) {
  const replace = (from, to) => {
    const i = source.indexOf(from);
    if (i < 0 || i !== source.lastIndexOf(from)) throw Error('Missing or ambiguous Endor stand phase anchor: ' + from.trim().split('\n')[0]);
    source = source.slice(0, i) + to + source.slice(i + from.length);
  };
  const begin = 'if (__sample) __mark = performance.now();';
  const finish = key => `if (__sample) __sample.${key} += performance.now() - __mark;`;
  replace('      lastCasters = casterKey;', `      lastCasters = casterKey;
      __probe?.standRebuild(rebuildCasters);`);
  replace('      const order = layout.chunks', `      const __chunkStart = __probe?.phaseStart();
      const order = layout.chunks`);
  replace('        .sort((a, b) => a[1] - b[1]);', `        .sort((a, b) => a[1] - b[1]);
      __probe?.phaseEnd('chunkSelection', __chunkStart);`);
  const root = '          const d = (p.x - x) ** 2 + (p.y - y) ** 2,';
  replace(root, `          const __sample = __probe?.sampleRoot(p.kind);
          let __mark;
          ${begin}
${root}`);
  replace(`            if (!p.inBrush) continue;
          }
          const height=`, `            if (!p.inBrush) {
              ${finish('rootFilter')}
              continue;
            }
          }
          ${finish('rootFilter')}
          ${begin}
          const height=`);
  replace(`          const shown=frustum.intersectsSphere(sphere);
          if(!shown && !casts)continue;`, `          ${finish('boundsAndShadowEligibility')}
          ${begin}
          const shown=frustum.intersectsSphere(sphere);
          ${finish('sphereTest')}
          if (__sample) __probe.recordSphere(frustum, sphere, shown);
          if(!shown && !casts)continue;
          ${begin}`);
  replace(`          for (const kind of tree ? ['trunk', 'crown'] : [p.kind]) {
            const slot=shadows[kind];`, `          ${finish('detailAndTransform')}
          for (const kind of tree ? ['trunk', 'crown'] : [p.kind]) {
            ${begin}
            const slot=shadows[kind];`);
  replace(`            if(!shown)continue;
            // Keep the view`, `            ${finish('shadowPacking')}
            if(!shown)continue;
            ${begin}
            // Keep the view`);
  replace(`lateral<(9*p.s+7)**2)))continue;
            } else if (raw < 1.03 && dz > lo && dz < hi + 6 && lateral < room * room) continue;
            const rows = batches[kind];`, `lateral<(9*p.s+7)**2))) {
                ${finish('canopyCutaway')}
                continue;
              }
            } else if (raw < 1.03 && dz > lo && dz < hi + 6 && lateral < room * room) {
              ${finish('canopyCutaway')}
              continue;
            }
            ${finish('canopyCutaway')}
            ${begin}
            const rows = batches[kind];`);
  replace(`            b.tint.setXYZW(i, shade, shade, shade, -1);
          }
        }
      let tris = 0;`, `            b.tint.setXYZW(i, shade, shade, shade, -1);
            ${finish('visiblePacking')}
          }
        }
      const __publishStart = __probe?.phaseStart();
      let tris = 0;`);
  replace('      stats.triangles = tris;', `      stats.triangles = tris;
      __probe?.phaseEnd('publish', __publishStart);`);
  return source;
}

module.exports = { addStandPhaseProbes };
