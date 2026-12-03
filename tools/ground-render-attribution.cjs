// Private profiling adapter. Playwright installs it only for --breakdown=1;
// the renderer and object data are never modified outside that disposable page.
function installGroundAttribution() {
  window.__startGroundAttribution = (g, r, hook) => {
    const B = g.batches;
    let active = false, transfer, roots, poolOwners, effectMeshes, parts, ranges, shared, collection;
    let owner = 'unclassified', storage = 'instance-arena', source = 'units', pending;
    const add = (map, key, n) => { if (n) map[key] = (map[key] || 0) + n; };
    const empty = () => Object.create(null);
    const byOwner = empty(), byKind = empty(), ownerByKind = empty(), sceneryGeometry = empty(), effectBatchBytes = empty();
    let unstretchedDirectionBytes = 0;
    const cpuSamples = { units: [], scenery: [], shared: [] };
    let measuredBytes = 0, mismatchedDraws = 0, draws = 0;
    const note = (category, kind, bytes) => {
      if (!bytes) return;
      add(transfer.owners, category, bytes);
      add(transfer.kinds, kind, bytes);
      add((transfer.cross[category] ||= empty()), kind, bytes);
    };
    const tag = (object, category) => {
      if (!object) return;
      const was = roots.get(object);
      roots.set(object, was && was !== category ? 'mixed' : category);
    };
    const ownerOf = object => {
      for (let node = object; node; node = node.parent) {
        const match = roots.get(node);
        if (match) return match;
      }
      return 'unclassified';
    };
    if (B) {
      hook(B, 'collect', old => function (units, look, extras, eye, loose) {
        if (!active) return old.apply(this, arguments);
        for (const u of units) tag(u.holder, 'units');
        for (const list of extras || []) for (const item of list) tag(item.holder || item.grp, 'scenery');
        for (const item of loose || []) tag(item, 'scenery');
        const start = performance.now();
        try { return old.apply(this, arguments); }
        finally {
          collection += performance.now() - start;
          for (const [pool, category] of poolOwners) tag(pool.im, category);
        }
      });
      hook(B, 'putLoose', old => function (...args) {
        if (!active) return old.apply(this, args);
        const was = source;
        source = 'scenery';
        try { return old.apply(this, args); }
        finally { source = was; }
      });
      hook(B, 'poolFor', old => function (...args) {
        const pool = old.apply(this, args);
        if (pending && pool) { pending.pool = pool; pending.n = pool.n; }
        return pool;
      });
      for (const method of ['put', 'putMerged']) hook(B, method, old => function (item, ...args) {
        if (!active) return old.call(this, item, ...args);
        const pool = method === 'put' ? item._batch?.pool : item.pool;
        const ctx = { pool, n: pool?.n };
        const was = pending;
        pending = ctx;
        const start = performance.now();
        try { return old.call(this, item, ...args); }
        finally {
          parts[source] += performance.now() - start;
          if (ctx.pool?.n > ctx.n) {
            const category = poolOwners.get(ctx.pool);
            poolOwners.set(ctx.pool, category && category !== source ? 'mixed' : source);
          }
          pending = was;
        }
      });
    }
    let scenerySource = null, effectKey = null, unstretchedDir = null, isUnstretchedDir = false;
    hook(r, 'prepare', old => function (object, geometry, ...args) {
      if (!active) return old.call(this, object, geometry, ...args);
      const was = owner, lastSource = scenerySource, lastEffect = effectKey, lastDir = unstretchedDir;
      owner = ownerOf(object);
      effectKey = owner === 'effects' ? effectMeshes.get(object) || '(unclassified)' : null;
      // ParticleSim batch keys end in |A/|B/|H, with N and S for no-depth and stretch.
      unstretchedDir = /\|[ABH]N?$/.test(effectKey || '') ? geometry.attributes.dir : null;
      if (owner === 'scenery') {
        scenerySource = 'other-scenery';
        for (let node = object; node; node = node.parent) {
          if (node === g.ground) { scenerySource = 'ground'; break; }
          if (node === g.sky) { scenerySource = 'sky'; break; }
          if (node === g.water) { scenerySource = 'water'; break; }
        }
      } else scenerySource = null;
      try { return old.call(this, object, geometry, ...args); }
      finally { owner = was; scenerySource = lastSource; effectKey = lastEffect; unstretchedDir = lastDir; }
    });
    hook(r, 'framed', old => function (key, ...args) {
      if (!active || !unstretchedDir || key !== unstretchedDir) return old.call(this, key, ...args);
      isUnstretchedDir = true;
      try { return old.call(this, key, ...args); }
      finally { isUnstretchedDir = false; }
    });
    for (const [method, kind] of [['geometryOf', 'geometry'], ['indexBuffer', 'geometry'], ['residentAttribute', 'resident-instance'], ['framedRows', 'bone-rows']]) {
      hook(r, method, old => function (...args) {
        if (!active) return old.apply(this, args);
        const was = storage;
        storage = kind;
        try { return old.apply(this, args); }
        finally { storage = was; }
      });
    }
    hook(r, 'arena', old => function (floats) {
      const at = old.call(this, floats);
      if (active && this.arenaObj.used > at) {
        const { buffer, used: end } = this.arenaObj;
        let spans = ranges.get(buffer);
        if (!spans) ranges.set(buffer, (spans = []));
        spans.push({ at, end, payloadEnd: Math.min(end, at + floats * 4), owner, kind: storage, effectKey, isUnstretchedDir });
      }
      return at;
    });
    hook(r, 'endFrame', old => function (...args) {
      if (!active) return old.apply(this, args);
      // The renderer defers actual uploads. These buffers really are shared;
      // tagging them with the last object drawn would misattribute the traffic.
      for (const C of this.chunks) if (C.used) shared.set(C.buffer, 'draw-uniform');
      for (const [P, I] of this.retiredSlots) {
        shared.set(P.buffer, 'draw-uniform');
        shared.set(I.buffer, 'indirect');
      }
      shared.set(this.pslots.buffer, 'draw-uniform');
      shared.set(this.indirect.buffer, 'indirect');
      shared.set(this.passChunk.buffer, 'pass-uniform');
      for (const [P] of this.retiredPass) shared.set(P.buffer, 'pass-uniform');
      try { return old.apply(this, args); }
      finally { ranges.clear(); shared.clear(); }
    });
    return {
      begin() {
        active = true;
        transfer = { owners: empty(), kinds: empty(), cross: empty() };
        ranges = new Map();
        shared = new Map();
        roots = new WeakMap();
        poolOwners = new Map();
        effectMeshes = new WeakMap();
        parts = { units: 0, scenery: 0 };
        collection = 0;
        tag(g.ground, 'scenery');
        tag(g.water, 'scenery');
        tag(g.sky, 'scenery');
        for (const [key, batch] of g.fx?.batches || []) {
          tag(batch.mesh, 'effects');
          effectMeshes.set(batch.mesh, key);
        }
      },
      write(buffer, offset, length) {
        if (!active || !length) return;
        const spans = ranges.get(buffer);
        if (!spans) {
          const group = shared.get(buffer);
          const kind = group || ((buffer.usage & GPUBufferUsage.UNIFORM) !== 0 ? 'other-uniform' : storage === 'instance-arena' ? 'other-buffer' : storage);
          note(group ? 'shared' : owner, kind, length);
          if (scenerySource && !group && kind === 'geometry') add(transfer.sceneryGeometry ||= empty(), scenerySource, length);
          if (effectKey && !group) add(transfer.effects ||= empty(), effectKey, length);
          return;
        }
        let rest = length;
        const end = offset + length;
        for (const span of spans) {
          const intersect = (a, b) => Math.max(0, Math.min(b, end) - Math.max(a, offset));
          const payload = intersect(span.at, span.payloadEnd);
          const padding = intersect(span.payloadEnd, span.end);
          rest -= payload + padding;
          note(span.owner, span.kind, payload);
          if (span.effectKey) add(transfer.effects ||= empty(), span.effectKey, payload);
          if (span.isUnstretchedDir) transfer.unstretchedDirectionBytes = (transfer.unstretchedDirectionBytes || 0) + payload;
          note('shared', 'arena-padding', padding);
        }
        note('unclassified', 'arena-gap', rest);
      },
      end(bytes, drew) {
        active = false;
        if (!drew) return;
        draws++;
        measuredBytes += bytes;
        const classified = Object.values(transfer.owners).reduce((n, b) => n + b, 0);
        if (classified !== bytes) mismatchedDraws++;
        for (const [k, n] of Object.entries(transfer.owners)) add(byOwner, k, n);
        for (const [k, n] of Object.entries(transfer.kinds)) add(byKind, k, n);
        for (const [k, n] of Object.entries(transfer.sceneryGeometry || {})) add(sceneryGeometry, k, n);
        for (const [k, n] of Object.entries(transfer.effects || {})) add(effectBatchBytes, k, n);
        unstretchedDirectionBytes += transfer.unstretchedDirectionBytes || 0;
        for (const [category, kinds] of Object.entries(transfer.cross)) {
          const total = (ownerByKind[category] ||= empty());
          for (const [kind, n] of Object.entries(kinds)) add(total, kind, n);
        }
        cpuSamples.units.push(parts.units);
        cpuSamples.scenery.push(parts.scenery);
        cpuSamples.shared.push(Math.max(0, collection - parts.units - parts.scenery));
      },
      report(dist) {
        return {
          status: draws && !mismatchedDraws ? 'measured' : 'incomplete',
          draws,
          upload: {
            measuredBytes, accountedBytes: Object.values(byOwner).reduce((n, b) => n + b, 0), mismatchedDraws,
            byOwner, byKind, ownerByKind, sceneryGeometry, effectBatchBytes, unstretchedDirectionBytes
          },
          cpu: {
            collectionCallsMs: B ? Object.fromEntries(Object.entries(cpuSamples).map(([key, rows]) => [key, dist(rows)])) : null,
            sharedIncludes: 'visibility, poses, scene traversal, batch finalization and attribution overhead'
          }
        };
      }
    };
  };
}

module.exports = { installGroundAttribution };
