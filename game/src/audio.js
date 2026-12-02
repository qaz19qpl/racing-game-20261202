// Sound, all synthesised in WebAudio — no audio files to ship. An engine
// hum that follows the car's speed, tyre noise when the car slides, and
// short blips for the countdown, checkpoints and the finish.
export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseSrc = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // Engine: a sawtooth through a low-pass filter, pitch follows speed.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    // Skid: looped white noise through a band-pass, gain follows sliding.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buf;
    noiseSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.8;
    noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    noiseSrc.connect(bp).connect(noiseGain).connect(ctx.destination);
    noiseSrc.start();
    return ctx;
  }

  function blip(freq, dur, vol, when = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    // Call on the first key press or click: browsers only allow audio
    // after a user gesture.
    unlock() { ensure(); if (ctx && ctx.state === 'suspended') void ctx.resume(); },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (noiseGain) noiseGain.gain.value = 0;
      return muted;
    },
    get muted() { return muted; },
    // Called every frame while racing: engine pitch and skid volume.
    update(speed01, sliding, racing) {
      if (!ensure() || muted) return;
      if (ctx.state === 'suspended') return;
      const target = racing ? 0.045 + speed01 * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(52 + speed01 * 165, ctx.currentTime, 0.06);
      noiseGain.gain.setTargetAtTime(sliding && racing ? 0.06 : 0, ctx.currentTime, 0.05);
    },
    countBeep(final) { blip(final ? 880 : 440, final ? 0.5 : 0.18, 0.16); },
    checkpoint() { blip(660, 0.12, 0.12); blip(990, 0.18, 0.1, 0.07); },
    finish() {
      blip(523, 0.16, 0.14);
      blip(659, 0.16, 0.14, 0.14);
      blip(784, 0.3, 0.16, 0.28);
    },
    scrape() { blip(180, 0.1, 0.08); },
  };
}
