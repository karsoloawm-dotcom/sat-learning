const files = ['rain','concrete','metal','step'];

export function createRainAudio(onError) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  const ctx = new Context(), master = ctx.createGain();
  master.connect(ctx.destination);
  const layers = [], buffers = {}, abort = new AbortController();
  let density = 1, rainy = true, muted = false, closed = false;
  function mix() {
    master.gain.setTargetAtTime(muted || !rainy ? 0 : .90,ctx.currentTime,.08);
    for (const {gain,base,exponent} of layers) {
      gain.gain.setTargetAtTime(base*Math.pow(density,exponent),ctx.currentTime,.22);
    }
  }
  function loop(name,base,exponent,point,offset=0) {
    const src=ctx.createBufferSource(), gain=ctx.createGain();
    src.buffer=buffers[name]; src.loop=true; src.connect(gain);
    if (point) {
      const pan=ctx.createPanner();
      pan.panningModel='equalpower'; pan.refDistance=1.3; pan.rolloffFactor=.76;
      pan.setPosition(point.x,point.y,point.z);
      gain.connect(pan).connect(master);
    } else gain.connect(master);
    layers.push({src,gain,base,exponent});
    gain.gain.value=0;
    src.start(0,offset);
  }
  const ready = Promise.all(files.map(async name => {
    const res=await fetch(new URL('./audio/'+name+'.m4a',import.meta.url),{signal:abort.signal});
    if (!res.ok) throw new Error('Rain audio unavailable');
    buffers[name]=await ctx.decodeAudioData(await res.arrayBuffer());
  }));
  ready.catch(() => { if (!closed) onError(); });
  return {
    async place(surface) {
      try { await ready; } catch { return; }
      if (closed) return;
      layers.splice(0).forEach(({src,gain})=>{src.stop();src.disconnect();gain.disconnect();});
      loop('rain',.56,.54);
      loop('concrete',.34,.9);
      if (surface.rail) loop('metal',.60,.8,surface.rail);
      if (surface.tank) loop('metal',.72,.9,surface.tank,3.71);
      mix();
    },
    resume() { if (!closed && ctx.state==='suspended') ctx.resume().catch(()=>{}); },
    weather(on,amount,silent) { rainy=on; density=amount; muted=silent; mix(); },
    listener(p,forward) {
      const l=ctx.listener;
      if (l.positionX) {
        l.positionX.value=p.x; l.positionY.value=p.y; l.positionZ.value=p.z;
        l.forwardX.value=forward.x; l.forwardY.value=forward.y; l.forwardZ.value=forward.z;
      } else {
        l.setPosition(p.x,p.y,p.z); l.setOrientation(forward.x,forward.y,forward.z,0,1,0);
      }
    },
    step() {
      if (!buffers.step || !rainy || muted || closed) return;
      const src=ctx.createBufferSource(), gain=ctx.createGain();
      src.buffer=buffers.step; src.playbackRate.value=.88+.24*Math.random(); gain.gain.value=.55;
      src.connect(gain).connect(master); src.start();
      src.onended=()=>{src.disconnect();gain.disconnect();};
    },
    dispose() { closed=true; abort.abort(); layers.forEach(({src})=>src.stop()); ctx.close().catch(()=>{}); },
  };
}
