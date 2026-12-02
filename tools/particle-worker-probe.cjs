// Inject timers into the disposable mounted benchmark worker only. Refuse
// unknown layouts so an uninstrumented worker cannot masquerade as measured.
function instrumentWorker(source) {
  if (source.includes('__perfStep') || source.includes('__probeReply')) throw Error('Particle worker already probed');
  const replace = (anchor, body) => {
    const at = source.indexOf(anchor);
    if (at < 0 || source.lastIndexOf(anchor) !== at) throw Error(`Particle timing marker missing or ambiguous: ${anchor}`);
    source = source.slice(0, at) + body + source.slice(at + anchor.length);
  };
  source = source.replace(/\r\n/g, '\n');
  const branch = "  } else if (m.type === 'step') {";
  const step = '    const dead = sim.step(m.dt, m.frames);';
  const reply = "    postMessage({ type: 'drawn', batches, dead, total: sim.total, framesBuf }, move);";
  replace(branch, `${branch}
    const __probe = Number.isInteger(m.__perfStep);
    const __handlerStart = __probe ? performance.now() : 0;`);
  replace(step, `    const __simStart = __probe ? performance.now() : 0;
${step}
    const __packStart = __probe ? performance.now() : 0;`);
  replace(reply, `    const __probeEnd = __probe ? performance.now() : 0;
    const __probeReply = { type: 'drawn', batches, dead, total: sim.total, framesBuf };
    if (__probe) __probeReply.probe = {
      id: m.__perfStep,
      simMs: __packStart - __simStart,
      packMs: __probeEnd - __packStart,
      handlerMs: __probeEnd - __handlerStart
    };
    postMessage(__probeReply, move);`);
  return source;
}

module.exports = { instrumentWorker };
