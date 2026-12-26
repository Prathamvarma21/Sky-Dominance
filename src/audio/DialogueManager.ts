import { gameEvents } from '../core/EventBus.ts';
import type { RadioLine } from '../types/mission.ts';

export class DialogueManager {
  private timers: number[] = [];
  private activeUntilMs = 0;

  enqueueLines(lines: RadioLine[]): void {
    this.clear();
    for (const line of lines) {
      const delayMs = Math.max(0, Math.round((line.delaySec ?? 0) * 1000));
      const t = window.setTimeout(() => {
        this.say(line.speaker, line.text, 4400);
      }, delayMs);
      this.timers.push(t);
    }
  }

  say(speaker: string, text: string, durationMs = 4200): void {
    const now = performance.now();
    this.activeUntilMs = now + durationMs;
    gameEvents.emit('audio:sfx', { type: 'radio_beep' });
    gameEvents.emit('dialogue:subtitle', { speaker, text, durationMs });

    const hideId = window.setTimeout(() => {
      if (performance.now() >= this.activeUntilMs - 40) {
        gameEvents.emit('dialogue:subtitle', null);
      }
    }, durationMs);
    this.timers.push(hideId);
  }

  clear(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
    gameEvents.emit('dialogue:subtitle', null);
  }
}
