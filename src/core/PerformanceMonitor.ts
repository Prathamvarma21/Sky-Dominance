import * as THREE from 'three';
import type { PerformanceSnapshot } from '../types/state.ts';

export class PerformanceMonitor {
  private frameTimes: number[] = [];
  private maxSamples = 45;
  private accumTime = 0;
  private frames = 0;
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
    onAdjustScale?: (newScale: number) => void
  ): PerformanceSnapshot {
    const ms = Math.min(250, deltaSec * 1000);
    this.frameTimes.push(ms);
    if (this.frameTimes.length > this.maxSamples) {
      this.frameTimes.shift();
    }

    this.accumTime += deltaSec;
    this.frames += 1;

    if (this.accumTime >= 0.5) {
      const avgMs =
        this.frameTimes.reduce((sum, val) => sum + val, 0) / Math.max(1, this.frameTimes.length);
      this.currentFrameMs = avgMs;
      this.currentFps = Math.round(1000 / Math.max(1, avgMs));

      if (dynamicResolution && onAdjustScale) {
        if (this.currentFps < 24) {
          this.lowFpsStreak += 1;
          this.highFpsStreak = 0;
          if (this.lowFpsStreak >= 4 && renderScale > 0.55) {
            onAdjustScale(Math.max(0.55, Number((renderScale - 0.1).toFixed(2))));
            this.lowFpsStreak = 0;
          }
        } else if (this.currentFps > 55) {
          this.highFpsStreak += 1;
          this.lowFpsStreak = 0;
          if (this.highFpsStreak >= 10 && renderScale < 0.95) {
            onAdjustScale(Math.min(0.95, Number((renderScale + 0.08).toFixed(2))));
            this.highFpsStreak = 0;
          }
        } else {
          this.lowFpsStreak = 0;
          this.highFpsStreak = 0;
        }
      }

      this.accumTime = 0;
      this.frames = 0;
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
