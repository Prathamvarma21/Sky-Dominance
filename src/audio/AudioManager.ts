import type { AudioSettings } from '../types/settings.ts';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private envGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private musicBuffer: AudioBuffer | null = null;
  private thunderBuffer: AudioBuffer | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicPlaying = false;

  // Continuous flight audio nodes
  private turbineOsc: OscillatorNode | null = null;
  private turbineSubOsc: OscillatorNode | null = null;
  private turbineFilter: BiquadFilterNode | null = null;
  private turbineGain: GainNode | null = null;
  private jetNoiseFilter: BiquadFilterNode | null = null;
  private jetNoiseGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private runwayGain: GainNode | null = null;

  private settings: AudioSettings;
  private initialized = false;
  private suspendedByLifecycle = false;

  constructor(initialSettings: AudioSettings) {
    this.settings = { ...initialSettings };
  }

  async unlockAndInit(): Promise<void> {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.suspendedByLifecycle) {
        await this.ctx.resume();
      }
      if (!this.musicPlaying && this.musicBuffer) {
        this.startMusicLoop();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.engineGain = this.ctx.createGain();
    this.envGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();

    this.musicGain.connect(this.masterGain);
    this.engineGain.connect(this.masterGain);
    this.envGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.applySettings(this.settings);
    this.setupContinuousSynthNodes();
    this.initialized = true;

    await this.preloadAudioAssets();
    if (!this.musicPlaying && this.musicBuffer) {
      this.startMusicLoop();
    }
  }

  private async preloadAudioAssets(): Promise<void> {
    if (!this.ctx) return;
    const loadBuf = async (url: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return await this.ctx!.decodeAudioData(arr);
      } catch {
        return null;
      }
    };

    const [theme, thunder] = await Promise.all([
      loadBuf('./assets/audio/sky_dominance_theme.wav'),
      loadBuf('./assets/audio/thunder_crack.wav'),
    ]);
    this.musicBuffer = theme;
    this.thunderBuffer = thunder;
  }

  private createNoiseBuffer(seconds = 3): AudioBuffer {
    const sr = this.ctx!.sampleRate;
    const len = sr * seconds;
    const buf = this.ctx!.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.12) * 1.4));
    }
    return buf;
  }

  private setupContinuousSynthNodes(): void {
    if (!this.ctx || !this.engineGain || !this.envGain) return;
    const noiseBuf = this.createNoiseBuffer(3);

    // 1. Jet Turbine Whine + Sub Exhaust
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'sawtooth';
    this.turbineOsc.frequency.value = 110;

    this.turbineSubOsc = this.ctx.createOscillator();
    this.turbineSubOsc.type = 'triangle';
    this.turbineSubOsc.frequency.value = 55;

    this.turbineFilter = this.ctx.createBiquadFilter();
    this.turbineFilter.type = 'lowpass';
    this.turbineFilter.frequency.value = 420;

    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.value = 0;

    this.turbineOsc.connect(this.turbineFilter);
    this.turbineSubOsc.connect(this.turbineFilter);
    this.turbineFilter.connect(this.turbineGain);
    this.turbineGain.connect(this.engineGain);
    this.turbineOsc.start();
    this.turbineSubOsc.start();

    // 2. Jet Afterburner Roar Noise
    const jetNoise = this.ctx.createBufferSource();
    jetNoise.buffer = noiseBuf;
    jetNoise.loop = true;
    this.jetNoiseFilter = this.ctx.createBiquadFilter();
    this.jetNoiseFilter.type = 'bandpass';
    this.jetNoiseFilter.frequency.value = 280;
    this.jetNoiseFilter.Q.value = 0.7;
    this.jetNoiseGain = this.ctx.createGain();
    this.jetNoiseGain.gain.value = 0;
    jetNoise.connect(this.jetNoiseFilter);
    this.jetNoiseFilter.connect(this.jetNoiseGain);
    this.jetNoiseGain.connect(this.engineGain);
    jetNoise.start();

    // 3. Wind & Atmospheric Ambience
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 600;
    this.windFilter.Q.value = 1.2;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.04;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.envGain);
    windSrc.start();

    // 4. Rain Sheet Ambience
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1600;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.envGain);
    rainSrc.start();

    // 5. Runway Tire Rolling Rumble
    const runwaySrc = this.ctx.createBufferSource();
    runwaySrc.buffer = noiseBuf;
    runwaySrc.loop = true;
    const runwayFilter = this.ctx.createBiquadFilter();
    runwayFilter.type = 'lowpass';
    runwayFilter.frequency.value = 135;
    this.runwayGain = this.ctx.createGain();
    this.runwayGain.gain.value = 0;
    runwaySrc.connect(runwayFilter);
    runwayFilter.connect(this.runwayGain);
    this.runwayGain.connect(this.envGain);
    runwaySrc.start();
  }

  private startMusicLoop(): void {
    if (!this.ctx || !this.musicGain || !this.musicBuffer || this.musicPlaying) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true;
    src.connect(this.musicGain);
    src.start(0);
    this.musicSource = src;
    this.musicPlaying = true;
  }

  applySettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(settings.masterVolume, t, 0.04);
    this.musicGain?.gain.setTargetAtTime(settings.musicVolume, t, 0.04);
    this.engineGain?.gain.setTargetAtTime(settings.engineVolume, t, 0.04);
    this.envGain?.gain.setTargetAtTime(settings.environmentVolume, t, 0.04);
    this.sfxGain?.gain.setTargetAtTime(settings.effectsVolume, t, 0.04);
  }

  updateFlightAudio(
    inFlight: boolean,
    throttle: number,
    speedKts: number,
    boostActive: boolean,
    onGround: boolean,
    rainIntensity: number,
    hangarMode: boolean,
    twinEngine = true
  ): void {
    if (!this.ctx || !this.initialized) return;
    const t = this.ctx.currentTime;

    if (!inFlight) {
      this.turbineGain?.gain.setTargetAtTime(0, t, 0.08);
      this.jetNoiseGain?.gain.setTargetAtTime(0, t, 0.08);
      this.windGain?.gain.setTargetAtTime(hangarMode ? 0.025 : 0, t, 0.12);
      this.rainGain?.gain.setTargetAtTime(0, t, 0.08);
      this.runwayGain?.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const rpm = Math.max(0.15, throttle);
    const speedRatio = Math.min(1.4, speedKts / 900);
    const pitchScale = twinEngine ? 0.94 : 1.15;
    this.turbineOsc?.frequency.setTargetAtTime((92 + rpm * 165 + (boostActive ? 55 : 0)) * pitchScale, t, 0.08);
    this.turbineSubOsc?.frequency.setTargetAtTime((46 + rpm * 82) * (twinEngine ? 0.9 : 1.08), t, 0.08);
    this.turbineFilter?.frequency.setTargetAtTime(340 + rpm * 950 + (boostActive ? 650 : 0), t, 0.08);
    this.turbineGain?.gain.setTargetAtTime(0.055 + rpm * 0.075, t, 0.08);

    this.jetNoiseFilter?.frequency.setTargetAtTime(220 + rpm * 420 + (boostActive ? 360 : 0), t, 0.08);
    this.jetNoiseGain?.gain.setTargetAtTime(0.08 + rpm * 0.24 + (boostActive ? 0.22 : 0), t, 0.08);

    this.windFilter?.frequency.setTargetAtTime(380 + speedRatio * 900, t, 0.1);
    this.windGain?.gain.setTargetAtTime(0.03 + speedRatio * 0.16, t, 0.1);

    this.rainGain?.gain.setTargetAtTime(rainIntensity * 0.22, t, 0.15);
    const rollGain = onGround && speedKts > 8 ? Math.min(0.45, speedKts / 140) : 0;
    this.runwayGain?.gain.setTargetAtTime(rollGain, t, 0.08);
  }

  playSfx(
    type:
      | 'ui_hover'
      | 'ui_click'
      | 'gear'
      | 'boost'
      | 'fire'
      | 'lock'
      | 'hit'
      | 'checkpoint'
      | 'thunder'
      | 'mission_win'
      | 'mission_fail'
      | 'boss_warn'
      | 'beacon_ping'
      | 'radio_beep'
      | 'collect'
      | 'flare'
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (type === 'thunder' && this.thunderBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.thunderBuffer;
      const g = this.ctx.createGain();
      g.gain.value = 0.72;
      src.connect(g);
      g.connect(this.envGain ?? this.sfxGain);
      src.start(now);
      return;
    }

    const playTone = (
      freq0: number,
      freq1: number,
      dur: number,
      wave: OscillatorType,
      vol: number,
      delay = 0
    ) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq0, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), now + delay + dur);
      g.gain.setValueAtTime(vol, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    switch (type) {
      case 'ui_hover':
        playTone(720, 880, 0.045, 'sine', 0.08);
        break;
      case 'ui_click':
        playTone(540, 260, 0.08, 'triangle', 0.16);
        break;
      case 'gear':
        playTone(130, 85, 0.55, 'sawtooth', 0.18);
        playTone(210, 140, 0.45, 'triangle', 0.12, 0.12);
        break;
      case 'boost':
        playTone(180, 65, 0.45, 'sawtooth', 0.28);
        break;
      case 'fire':
        playTone(860, 180, 0.13, 'sawtooth', 0.22);
        break;
      case 'lock':
        playTone(1350, 1350, 0.08, 'sine', 0.16);
        break;
      case 'hit':
        playTone(140, 38, 0.32, 'square', 0.28);
        break;
      case 'checkpoint':
        playTone(587, 880, 0.16, 'triangle', 0.22);
        playTone(880, 1175, 0.22, 'sine', 0.2, 0.09);
        break;
      case 'mission_win':
        playTone(523, 523, 0.22, 'triangle', 0.22, 0);
        playTone(659, 659, 0.22, 'triangle', 0.22, 0.14);
        playTone(784, 1046, 0.48, 'triangle', 0.26, 0.28);
        break;
      case 'mission_fail':
        playTone(340, 180, 0.35, 'sawtooth', 0.24, 0);
        playTone(220, 110, 0.48, 'sawtooth', 0.22, 0.22);
        break;
      case 'boss_warn':
        playTone(220, 110, 0.28, 'sawtooth', 0.26, 0);
        playTone(220, 110, 0.28, 'sawtooth', 0.26, 0.32);
        playTone(330, 165, 0.4, 'square', 0.22, 0.64);
        break;
      case 'beacon_ping':
        playTone(1240, 1240, 0.09, 'sine', 0.14, 0);
        break;
      case 'radio_beep':
        playTone(1680, 1420, 0.055, 'sine', 0.1, 0);
        break;
      case 'collect':
        playTone(660, 990, 0.14, 'triangle', 0.2, 0);
        playTone(990, 1320, 0.16, 'sine', 0.18, 0.07);
        break;
      case 'flare':
        playTone(920, 320, 0.09, 'sawtooth', 0.18, 0);
        playTone(1040, 380, 0.09, 'sawtooth', 0.16, 0.08);
        playTone(880, 290, 0.1, 'sawtooth', 0.15, 0.16);
        break;
    }
  }

  async suspendForLifecycle(): Promise<void> {
    this.suspendedByLifecycle = true;
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
  }

  async resumeFromLifecycle(): Promise<void> {
    this.suspendedByLifecycle = false;
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  dispose(): void {
    this.musicSource?.stop();
    this.turbineOsc?.stop();
    this.turbineSubOsc?.stop();
    void this.ctx?.close();
    this.initialized = false;
  }
}
