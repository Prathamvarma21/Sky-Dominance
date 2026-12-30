import * as THREE from 'three';
import type { PerformanceSnapshot } from '../types/state.ts';

export class PerformanceMonitor {
  private frameTimes: number[] = [];
  private maxSamples = 28;
  private accumTime = 0;
  private currentFps = 60;
  private currentFrameMs = 16.6;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;

  recordFrame(
    deltaSec: number,
    renderer: THREE.WebGLRenderer,
    renderScale: number,
    dynamicResolution: boolean,
    backend: 'WebGL2' | 'WebGPU',
    onAdjustScale?: (newScale: number) => void,
    targetScale = 1.0
  ): PerformanceSnapshot {
    const ms = Math.min(250, deltaSec * 1000);
    this.frameTimes.push(ms);
    if (this.frameTimes.length > this.maxSamples) {
      this.frameTimes.shift();
    }

    this.accumTime += deltaSec;

    if (this.accumTime >= 0.4) {
      let sum = 0;
      for (let i = 0; i < this.frameTimes.length; i++) sum += this.frameTimes[i];
      const avgMs = sum / Math.max(1, this.frameTimes.length);
      this.currentFrameMs = avgMs;
      this.currentFps = Math.round(1000 / Math.max(1, avgMs));

      if (dynamicResolution && onAdjustScale) {
        if (this.currentFps < 40) {
          this.lowFpsStreak += 1;
          this.highFpsStreak = 0;
          if (this.lowFpsStreak >= 2 && renderScale > 0.55) {
            const step = this.currentFps < 26 ? 0.14 : 0.08;
            onAdjustScale(Math.max(0.55, Number((renderScale - step).toFixed(2))));
            this.lowFpsStreak = 0;
          }
        } else if (this.currentFps >= 55) {
          this.highFpsStreak += 1;
          this.lowFpsStreak = 0;
          if (this.highFpsStreak >= 6 && renderScale < targetScale) {
            onAdjustScale(Math.min(targetScale, Number((renderScale + 0.06).toFixed(2))));
            this.highFpsStreak = 0;
          }
        } else {
          this.lowFpsStreak = 0;
          this.highFpsStreak = 0;
        }
      }

      this.accumTime = 0;
    }

    const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const memoryMb = perfMem ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024)) : 0;

    return {
      fps: this.currentFps,
      frameTimeMs: Number(this.currentFrameMs.toFixed(1)),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      renderScale,
      memoryMb,
      backend,
    };
  }
}
