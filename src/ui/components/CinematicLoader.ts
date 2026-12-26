import gsap from 'gsap';
import { tryEnterMobileLandscape } from '../../core/mobileViewport.ts';

export class CinematicLoader {
  public readonly el: HTMLDivElement;
  private video: HTMLVideoElement;
  private tapHintEl: HTMLDivElement;
  private loadComplete = false;
  private clickedStart = false;
  private completed = false;
  private onEnterHangar: () => void;

  constructor(onEnterHangar: () => void) {
    this.onEnterHangar = onEnterHangar;
    this.el = document.createElement('div');
    this.el.className = 'loader-screen';

    this.video = document.createElement('video');
    this.video.className = 'loader-video';
    this.video.src = './assets/video/intro.mp4';
    this.video.poster = './assets/art/loading_bg.jpg';
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    this.video.loop = true;

    const scrim = document.createElement('div');
    scrim.className = 'loader-scrim';

    const brand = document.createElement('div');
    brand.className = 'loader-center-brand';
    const wm = document.createElement('img');
    wm.src = './assets/art/wordmark.svg';
    wm.alt = 'SKY DOMINANCE — RULE THE SKIES';
    brand.appendChild(wm);

    this.tapHintEl = document.createElement('div');
    this.tapHintEl.className = 'loader-tap-hint';
    this.tapHintEl.textContent = 'TAP OR PRESS SPACE TO ENTER';

    this.el.append(this.video, scrim, brand, this.tapHintEl);

    this.el.addEventListener('click', this.handleStartGesture);
    window.addEventListener('keydown', this.handleKeyStart);

    void this.video.play().catch(() => {
      // Poster fallback displays cleanly if video autoplay is blocked
    });
  }

  private handleStartGesture = (): void => {
    this.clickedStart = true;
    void tryEnterMobileLandscape();
    if (this.loadComplete) {
      this.finishTransition();
    }
  };

  private handleKeyStart = (e: KeyboardEvent): void => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      this.handleStartGesture();
    }
  };

  setProgress(pct: number, _statusText?: string): void {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (clamped >= 100 && !this.loadComplete) {
      this.loadComplete = true;
      this.el.style.cursor = 'pointer';
      this.tapHintEl.classList.add('ready');
      if (this.clickedStart) {
        this.finishTransition();
      }
    }
  }

  private finishTransition(): void {
    if (this.completed) return;
    this.completed = true;
    this.el.style.pointerEvents = 'none';
    this.el.removeEventListener('click', this.handleStartGesture);
    window.removeEventListener('keydown', this.handleKeyStart);
    this.onEnterHangar();
    gsap.to(this.el, {
      opacity: 0,
      duration: 0.4,
      ease: 'power2.out',
      onComplete: () => {
        this.video.pause();
        this.el.remove();
      },
    });
  }
}
