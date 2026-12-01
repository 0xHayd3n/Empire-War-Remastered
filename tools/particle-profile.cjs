// Benchmark-only probe for the live land ParticleManager. Browser transport,
// worker CPU, applying batch data, and WebGPU writes are distinct measurements.
function installParticleProfile() {
  window.__startParticleProfile = (manager, hook, running) => {
    if (!manager?.worker) throw Error('No mounted particle worker');
    const sim = [], pack = [], handler = [], roundTrip = [], apply = [], counts = [], sendDt = [], payloadBytes = [], transferBytes = [];
    const batchPayload = Object.create(null), batchInstances = Object.create(null);
    let sent = 0, missingTiming = 0, busyUpdates = 0, updateCalls = 0, pending = null;
    hook(manager, 'update', old => function (dt, ...args) {
      if (running() && dt > 0) {
        updateCalls++;
        if (this.busy) busyUpdates++;
      }
      return old.call(this, dt, ...args);
    });
    hook(manager.worker, 'postMessage', old => function (message, ...args) {
      if (!running() || message.type !== 'step') return old.call(this, message, ...args);
      const id = ++sent;
      sendDt.push(message.dt * 1000);
      pending = { id, time: performance.now() };
      return old.call(this, { ...message, __perfStep: id }, ...args);
    });
    hook(manager, 'drawn', old => function (message) {
      if (!pending || !running()) return old.call(this, message);
      const arrived = performance.now(), step = pending;
      pending = null;
      const result = old.call(this, message);
      apply.push(performance.now() - arrived);
      roundTrip.push(arrived - step.time);
      const probe = message.probe;
      if (probe?.id === step.id && [probe.simMs, probe.packMs, probe.handlerMs].every(n => Number.isFinite(n) && n >= 0)) {
        sim.push(probe.simMs);
        pack.push(probe.packMs);
        handler.push(probe.handlerMs);
      } else missingTiming++;
      counts.push(message.total);
      let dataTotal = 0, packetTotal = message.framesBuf?.byteLength || 0;
      for (const b of message.batches) {
        let bytes = 0;
        for (const a of [b.center, b.tint, b.cell, b.slot, b.dir]) if (a) {
          bytes += a.byteLength;
          packetTotal += a.buffer.byteLength;
        }
        batchPayload[b.key] = (batchPayload[b.key] || 0) + bytes;
        batchInstances[b.key] = (batchInstances[b.key] || 0) + b.count;
        dataTotal += bytes;
      }
      payloadBytes.push(dataTotal);
      transferBytes.push(packetTotal);
      return result;
    });
    return dist => ({
      sent, received: apply.length, pendingAtStop: Number(Boolean(pending)), missingTiming, updateCalls, busyUpdates,
      workerSimMs: dist(sim), workerPackMs: dist(pack), workerHandlerMs: dist(handler),
      roundTripMs: dist(roundTrip), mainApplyMs: dist(apply),
      simulationDtPerRequestMs: dist(sendDt), workerParticleCount: dist(counts),
      logicalBatchPayloadBytesPerReply: dist(payloadBytes), transferBufferCapacityBytesPerReply: dist(transferBytes),
      batchPayload, batchInstances
    });
  };
}

module.exports = { installParticleProfile };
