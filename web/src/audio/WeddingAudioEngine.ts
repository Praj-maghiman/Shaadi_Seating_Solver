/**
 * Optional, muted-by-default Web Audio API wedding ambience & shutter synthesizer.
 * Zero external audio CDN dependencies; activates only when user enables sound.
 */
class WeddingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private enabled = false;

  public setEnabled(on: boolean, masterVol = 0.5, musicVol = 0.4, crowdVol = 0.35) {
    this.enabled = on;
    if (!on) {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.crowdGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.crowdGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Soft warm tanpura-inspired harmonic drone (Sa - Pa - Sa)
      [130.81, 196.0, 261.63].forEach((freq, i) => {
        if (!this.ctx || !this.musicGain) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = i === 1 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        g.gain.value = i === 0 ? 0.07 : 0.035;
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start();
      });

      // Soft filtered pink-ish crowd murmur
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + white * 0.04;
        data[i] = b0 * 0.45;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.7;
      noise.connect(filter);
      filter.connect(this.crowdGain);
      noise.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.updateVolumes(masterVol, musicVol, crowdVol);
  }

  public updateVolumes(masterVol: number, musicVol: number, crowdVol: number) {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.crowdGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.enabled ? masterVol : 0, t, 0.08);
    this.musicGain.gain.setTargetAtTime(musicVol, t, 0.08);
    this.crowdGain.gain.setTargetAtTime(crowdVol, t, 0.08);
  }

  public playShutter() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1600, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.045);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }
}

export const weddingAudio = new WeddingAudioEngine();
