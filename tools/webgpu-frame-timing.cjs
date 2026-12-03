// Benchmark-only instrumentation. Both functions run in the mounted game iframe;
// enabling this probe never changes a player setting or ships a new renderer path.
function requestTimestampQueries() {
  const proto = window.GPUAdapter?.prototype;
  if (!proto) return;
  const request = proto.requestDevice;
  proto.requestDevice = async function (descriptor = {}) {
    const features = descriptor.requiredFeatures || [];
    if (!this.features.has('timestamp-query') || features.includes('timestamp-query')) return request.call(this, descriptor);
    try {
      return await request.call(this, { ...descriptor, requiredFeatures: [...features, 'timestamp-query'] });
    } catch {
      return request.call(this, descriptor);
    }
  };
}

async function measureBattle({ ticks, timing, landSeconds = 0, breakdown = false, terrainTrial = false, particleProfile = false }) {
  const g = window.game, w = g.world;
  const land = landSeconds > 0;
  const holder = land ? g : g.renderer;
  const r = land ? (g.gpuOn ? g.gpu : g.renderer) : holder.renderer;
  if (!g.paused || g.mirror || document.hidden || !r || r.isMirror) throw Error('Expected a visible, paused battle with direct rendering');
  const raf = () => new Promise(requestAnimationFrame);
  // Draw the staged forces for a few frames to upload textures and warm their pipelines.
  for (let i = 0; i < 45; i++) await raf();

  const restore = [], uploads = [], render = [], sceneCpu = [], renderCalls = [], collection = [];
  const particleFrontend = [], submit = [], sim = [], frames = [];
  const gpuFrames = [], gpuGroups = new Map(), inFlight = new Set();
  const device = r.device, queue = device?.queue;
  const useQueries = timing && !!device?.features.has('timestamp-query');
  const slots = [], maxPasses = 32, sampleEvery = 4;
  let passGroup = 'other', running = false, active = null, stopped = false;
  let dropped = 0, overflow = 0, readErrors = 0, drawFrames = 0, maxProjectiles = 0, hidden = false;
  const hook = (object, key, wrap) => {
    const old = object[key];
    const saved = Object.getOwnPropertyDescriptor(object, key);
    object[key] = wrap(old);
    restore.push(() => saved ? Object.defineProperty(object, key, saved) : delete object[key]);
  };
  const dist = data => {
    if (!data.length) return null;
    const s = data.slice().sort((a, b) => a - b);
    const pct = p => +s[Math.ceil(s.length * p) - 1].toFixed(3);
    return { n: s.length, p50: pct(.5), p95: pct(.95), p99: pct(.99), max: pct(1) };
  };
  const census = () => w.units.filter(u => !u.dead && (land || (u.player.id >= 0 && !u.isPad && !u.isStation)));
  const hp = u => (u.health ?? 0) + (u.shield ?? 0);
  const startUnits = census();
  const health = new Map(startUnits.map(u => [u, hp(u)]));
  const fromSimTime = w.time;
  const warmAfterSimSeconds = 3, warmDrawIntervals = [], impactDrawIntervals = [];
  const terrainIndex = { initializationBytes: 0, updateBytes: 0, updateDraws: 0, fullDraws: 0, partialDraws: 0 };
  let drawUpdateBytes = 0, drawIndexBytes = 0, lastWarmDraw = null;
  let bytes = 0, sceneMs = 0, renderMs = 0, drew = false;
  let liveStarted = false, attribution, particleReport;
  try {
    if (useQueries) {
      for (let i = 0; i < 4; i++) {
        const size = maxPasses * 16;
        const slot = { busy: false, names: [] };
        slots.push(slot);
        slot.queries = device.createQuerySet({ type: 'timestamp', count: maxPasses * 2 });
        slot.resolve = device.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
        slot.read = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      }
      hook(r, 'begin', old => function (...args) {
        const existing = this.encoder;
        const value = old.apply(this, args);
        if (!running || existing || !this.encoder || active || drawFrames % sampleEvery !== 0) return value;
        const slot = slots.find(s => !s.busy);
        if (!slot) { dropped++; return value; }
        slot.busy = true;
        slot.names.length = 0;
        slot.copied = false;
        slot.incomplete = false;
        active = slot;
        const enc = this.encoder, beginPass = enc.beginRenderPass, finish = enc.finish;
        enc.beginRenderPass = function (desc) {
          const n = slot.names.length;
          if (desc.timestampWrites || n >= maxPasses) {
            overflow++;
            slot.incomplete = true;
            return beginPass.call(this, desc);
          }
          slot.names.push(passGroup);
          return beginPass.call(this, {
            ...desc,
            timestampWrites: { querySet: slot.queries, beginningOfPassWriteIndex: 2 * n, endOfPassWriteIndex: 2 * n + 1 }
          });
        };
        enc.finish = function (...params) {
          const n = slot.names.length;
          if (n && !slot.incomplete) {
            this.resolveQuerySet(slot.queries, 0, n * 2, slot.resolve, 0);
            this.copyBufferToBuffer(slot.resolve, 0, slot.read, 0, n * 16);
            slot.copied = true;
          }
          return finish.apply(this, params);
        };
        return value;
      });
    }
    if (typeof r.endFrame === 'function') hook(r, 'endFrame', old => function (...args) {
      const start = performance.now();
      const slot = active;
      try {
        return old.apply(this, args);
      } finally {
        if (running) {
          const ms = performance.now() - start;
          submit.push(ms);
          renderMs += ms;
        }
        if (slot) {
          active = null;
          if (!slot.copied) slot.busy = false;
          else {
            const job = slot.read.mapAsync(GPUMapMode.READ).then(() => {
              if (stopped) return;
              const values = new BigUint64Array(slot.read.getMappedRange());
              const groups = new Map();
              let total = 0;
              for (let i = 0; i < slot.names.length; i++) {
                const elapsed = values[i * 2 + 1] - values[i * 2];
                if (elapsed < 0n || elapsed > 1_000_000_000n) { readErrors++; return; }
                const ms = Number(elapsed) / 1e6;
                const group = slot.names[i];
                groups.set(group, (groups.get(group) || 0) + ms);
                total += ms;
              }
              for (const [group, ms] of groups) {
                if (!gpuGroups.has(group)) gpuGroups.set(group, []);
                gpuGroups.get(group).push(ms);
              }
              gpuFrames.push(total);
            }).catch(() => { if (!stopped) readErrors++; }).finally(() => {
              if (!stopped && slot.read.mapState === 'mapped') slot.read.unmap();
              slot.busy = false;
              inFlight.delete(job);
            });
            inFlight.add(job);
          }
        }
      }
    });
    if (queue) hook(queue, 'writeBuffer', old => function (buffer, offset, data, dataOffset = 0, size, ...rest) {
      if (running) {
        const length = (size ?? ((data.length ?? data.byteLength) - dataOffset)) * (data.BYTES_PER_ELEMENT ?? 1);
        bytes += length;
        attribution?.write(buffer, offset, length);
        if (terrainTrial) {
          const index = g.craters?.groundIndex;
          const gpuIndex = r.instBufs.get(index);
          if (buffer === gpuIndex?.buffer) {
            if (gpuIndex.version === undefined) terrainIndex.initializationBytes += length;
            else {
              drawUpdateBytes += length;
              drawIndexBytes = index.array.byteLength;
            }
          }
        }
      }
      if (size === undefined) return old.call(this, buffer, offset, data, dataOffset);
      return old.call(this, buffer, offset, data, dataOffset, size, ...rest);
    });
    const timeCalls = (object, key, samples) => {
      if (!object || typeof object[key] !== 'function') return;
      hook(object, key, old => function (...args) {
        const start = performance.now();
        try { return old.apply(this, args); }
        finally { if (running) samples.push(performance.now() - start); }
      });
    };
    timeCalls(land ? g.batches : holder.instances, 'collect', collection);
    timeCalls(land ? g.fx : holder.fxParticles, 'update', particleFrontend);
    if (particleProfile) particleReport = window.__startParticleProfile(land ? g.fx : holder.fxParticles, hook, () => running);
    if (land) {
      timeCalls(w, 'update', sim);
      hook(g, 'castShadows', old => function (...args) {
        const was = passGroup;
        passGroup = 'land-shadow';
        try { return old.apply(this, args); }
        finally { passGroup = was; }
      });
    }
    hook(r, 'render', old => function (scene, ...args) {
      const was = passGroup;
      const post = land ? g.extraFx : holder.post;
      if (was === 'land-shadow') passGroup = was;
      else if (scene === holder.scene && (!land || args[0] === g.camera)) passGroup = 'battle-scene';
      else if (scene === (land ? g.sky : holder.bgScene)) passGroup = 'background';
      else if (scene === holder.shadows?.scene) passGroup = 'fleet-shadow';
      else if (scene === post?.quadScene || scene === post?.heatScene || scene === post?.flares?.scene) passGroup = 'post';
      else passGroup = 'other';
      const start = performance.now();
      try { return old.call(this, scene, ...args); }
      finally {
        if (running) {
          drew = true;
          const ms = performance.now() - start;
          renderMs += ms;
          if (passGroup === 'battle-scene') sceneMs += ms;
        }
        passGroup = was;
      }
    });
    if (breakdown && land && device) attribution = window.__startGroundAttribution(g, r, hook);
    hook(holder, land ? 'frame' : 'render', old => function (...args) {
      if (!running) return old.apply(this, args);
      bytes = sceneMs = renderMs = 0;
      drawUpdateBytes = drawIndexBytes = 0;
      drew = false;
      attribution?.begin();
      const start = performance.now();
      try {
        // For the staged fleet, age visuals by the same fixed dt as combat.
        // The land offensive instead uses the normal unpaused game loop.
        if (!land) args[1] = 1 / 30;
        return old.apply(this, args);
      } finally {
        attribution?.end(bytes, drew);
        if (!land || drew) {
          render.push(performance.now() - start);
          sceneCpu.push(sceneMs);
          renderCalls.push(renderMs);
          if (queue) uploads.push(bytes);
          if (terrainTrial) {
            if (drawUpdateBytes) {
              terrainIndex.updateBytes += drawUpdateBytes;
              terrainIndex.updateDraws++;
              if (drawUpdateBytes >= drawIndexBytes) terrainIndex.fullDraws++;
              else terrainIndex.partialDraws++;
            }
            if (w.time - fromSimTime >= warmAfterSimSeconds) {
              const now = args[0];
              if (lastWarmDraw !== null) {
                const interval = now - lastWarmDraw;
                warmDrawIntervals.push(interval);
                // A missed animation callback can show up on the next draw.
                if (drawUpdateBytes) impactDrawIntervals.push(interval);
              }
              lastWarmDraw = now;
            }
          }
          drawFrames++;
        }
      }
    });
    let last = await raf();
    running = true;
    if (land) {
      g.togglePause(false);
      liveStarted = !g.paused;
      if (!liveStarted) throw Error('Ground offensive did not resume');
    }
    for (let i = 0; land ? w.time - fromSimTime < landSeconds : i < ticks; i++) {
      if (!land) {
        const start = performance.now();
        w.update(1 / 30);
        sim.push(performance.now() - start);
      }
      const next = await raf();
      maxProjectiles = Math.max(maxProjectiles, (land ? w.shots : w.projectiles).length);
      frames.push(next - last);
      last = next;
      hidden ||= document.hidden;
      if (land && (g.over || g.paused || hidden)) throw Error('Ground offensive stopped during the sample');
    }
    running = false;
    if (liveStarted) g.togglePause(false);
    // Never wait for query results in the measured loop. Give already-submitted
    // maps a bounded drain after it, then mark missing data rather than inventing it.
    let timeout;
    try {
      await Promise.race([Promise.allSettled([...inFlight]), new Promise(resolve => (timeout = setTimeout(resolve, 1500)))]);
    } finally { clearTimeout(timeout); }
    const damagedAtEnd = startUnits.filter(u => u.dead || hp(u) < health.get(u) - .01).length;
    const hasTime = gpuFrames.some(ms => ms > 0);
    return {
      fromSimTime, toSimTime: w.time, ...(land ? { landSeconds } : { ticks }), drawFrames, hidden,
      combat: { unitsAtStart: startUnits.length, unitsAtEnd: census().length, maxProjectiles, damagedAtEnd },
      frameIntervalMs: dist(frames),
      ...(terrainTrial ? {
        terrainIndex, warmAfterSimSeconds,
        warmDrawIntervalMs: dist(warmDrawIntervals),
        warmDrawsOver33ms: warmDrawIntervals.filter(ms => ms > 33.4).length,
        uploadDrawIntervalMs: dist(impactDrawIntervals)
      } : {}),
      cpu: {
        worldStepMs: dist(sim), ...(land ? { landFrameMs: dist(render) } : { rendererMs: dist(render) }),
        renderCallsMs: dist(renderCalls), battleSceneCallMs: dist(sceneCpu),
        instanceCollectionMs: dist(collection), particleFrontendMs: dist(particleFrontend),
        finishAndSubmitMs: dist(submit)
      },
      writeBufferBytesPerDraw: dist(uploads),
      ...(particleReport ? { particles: particleReport(dist) } : {}),
      ...(breakdown ? { breakdown: attribution ? attribution.report(dist) : { status: 'not-webgpu', upload: null, cpu: null } } : {}),
      gpu: {
        status: !timing ? 'off' : !device ? 'not-webgpu' : !useQueries ? 'timestamp-query-unavailable' : hasTime ? 'measured' : 'no-valid-samples',
        sampleEvery, completed: gpuFrames.length, dropped, overflow, readErrors, pending: inFlight.size,
        passSumMs: hasTime ? dist(gpuFrames) : null,
        passGroupsMs: Object.fromEntries([...gpuGroups].map(([key, ms]) => [key, dist(ms)]))
      }
    };
  } finally {
    running = false;
    stopped = true;
    if (liveStarted && !g.paused) g.togglePause(false);
    for (const undo of restore.reverse()) undo();
    for (const slot of slots) {
      slot.queries?.destroy();
      slot.resolve?.destroy();
      slot.read?.destroy();
    }
  }
}

module.exports = { requestTimestampQueries, measureBattle, measureFleet: measureBattle };
