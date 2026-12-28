// A music box playing the opening of Strauss's Blue Danube, slowing as its spring runs down.
const music = (() => {
  // [beat, midi note]; bar n starts on beat 3(n-1), with the pickup on beat -1
  const tune = [[-1, 62], [0, 62], [1, 66], [2, 69], [3, 69], [5, 81], [6, 81], [8, 78], [9, 78], [11, 62], [12, 62], [13, 66], [14, 69], [15, 69], [17, 81], [18, 81], [20, 79], [21, 79],
  [23, 61], [24, 61], [25, 64], [26, 71], [27, 71], [29, 83], [30, 83], [32, 79], [33, 79], [35, 61], [36, 61], [37, 64], [38, 71], [39, 71], [41, 83], [42, 83], [44, 78], [45, 78],
  [47, 62], [48, 62], [49, 66], [50, 69], [51, 74], [53, 86], [54, 86], [56, 81], [57, 81], [59, 62], [60, 62], [61, 66], [62, 69], [63, 74], [65, 86], [66, 86], [68, 83], [69, 83],
  [71, 64], [72, 64], [73, 67], [74, 71], [75, 71], [79, 68], [80, 69], [81, 78], [85, 74], [86, 66], [87, 66], [89, 64], [90, 71], [92, 69], [93, 62], [95, 69], [96, 74], [97, 78], [98, 81], [99, 86]];
  const D = [50, 57, 62, 66], A7 = [45, 55, 61, 64], G = [43, 59, 62, 67], Em = [40, 55, 59, 64];
  const bars = [D, D, D, D, D, D, A7, A7, A7, A7, A7, A7, A7, A7, D, D, D, D, D, D, D, D, G, G, Em, Em, D, D, D, A7, A7, D, D, D], END = 104;
  let ac, bus, on = false, beat = 0, next = 0, timer, spring = 0, done;
  function boot() {
    ac = new (window.AudioContext || webkitAudioContext)(); bus = ac.createGain(); bus.gain.value = .5;
    const wet = ac.createConvolver(), n = ac.sampleRate * 2.6 | 0, b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let s = 0; for (let i = 0; i < n; i++) { s += ((Math.random() * 2 - 1) - s) * .45; d[i] = s * Math.pow(1 - i / n, 3.2); } }
    wet.buffer = b; const g = ac.createGain(); g.gain.value = .5; const lim = ac.createDynamicsCompressor(); bus.connect(lim); bus.connect(wet).connect(g).connect(lim); lim.connect(ac.destination);
  }
  function pluck(t, midi, vol) { // a steel tooth: near-harmonic partials that die at different rates
    const f = 440 * 2 ** ((midi - 69) / 12) * (1 + (Math.random() - .5) * .0016), pan = ac.createStereoPanner(); pan.pan.value = clamp((midi - 80) / 45, -.5, .5); pan.connect(bus);
    for (const [k, a, d] of [[1, 1, 2.1], [2.003, .32, 1.1], [3.01, .12, .55], [5.41, .16, .22], [8.9, .06, .09]]) {
      if (f * k > 15000) continue;
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * k; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * a, t + .003); g.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(g).connect(pan); o.start(t); o.stop(t + d + .05);
    }
  }
  function tick() {
    while (on && next < ac.currentTime + .25) {
      const b = beat % END - 1, last = spring <= 0;
      if (last && b > 93.5 || spring < -END * .6) { stop(1.5); return; }
      for (const [k, m] of tune) if (k === b) pluck(next, m + 12, .20);
      if (b >= 0 && b < 99) { const c = bars[b / 3 | 0], q = b % 3; if (q === 0) pluck(next, c[0] + 12, .13); else { pluck(next, c[1] + 12, .055); pluck(next, c[2] + 12, .055); pluck(next, c[3] + 12, .05); } }
      const slow = spring > END ? 1 : 1 + .55 * Math.pow(clamp(1 - spring / END, 0, 1.4), 2);
      next += .37 * slow * (b % 3 === 0 && b > 0 ? .95 : 1.02); beat++; spring--;
    }
  }
  function start(cb) { if (!ac) boot(); ac.resume(); done = cb; on = true; beat = 0; spring = END * 2 - 12; next = ac.currentTime + .7; timer = setInterval(tick, 60); bus.gain.cancelScheduledValues(0); bus.gain.setTargetAtTime(.5, ac.currentTime, .02); }
  function stop() { on = false; clearInterval(timer); if (done) done(); }
  function boom(v) { // a distant firework, heard through glass
    if (!ac) return; const t = ac.currentTime + .05, n = ac.sampleRate * .9 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 5) + (Math.random() < .002 && i > n * .2 ? Math.random() * .7 * (1 - i / n) : 0);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(260, t + .4); g.gain.value = .5 * v; s.connect(f).connect(g).connect(bus); s.start(t);
  }
  return { start, stop, boom, wake() { if (!ac) boot(); ac.resume(); }, get on() { return on; }, get speed() { return on ? (spring > END ? 1 : 1 / (1 + .55 * Math.pow(clamp(1 - spring / END, 0, 1.4), 2))) : 0; } };
})();
