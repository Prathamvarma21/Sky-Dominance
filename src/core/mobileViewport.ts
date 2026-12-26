import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';

/**
 * Returns true if the current browser/device has touch capability (phones, tablets, touchscreens).
 */
export function isTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    window.matchMedia?.('(pointer: coarse)').matches === true ||
    window.matchMedia?.('(any-pointer: coarse)').matches === true;
  if (coarse) return true;
  return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.innerWidth <= 1366;
}

/**
 * Returns true for handheld mobile phones/compact tablets where horizontal orientation and fullscreen matter.
 */
export function isMobileHandset(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches === true;
  if (!coarse) return false;
  const shortEdge = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  return shortEdge <= 950;
}

export function isLandscapeViewport(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= window.innerHeight;
}

/**
 * Syncs exact visible visualViewport dimensions to CSS variables so mobile browser URL bars never clip HUDs.
 */
export function syncViewportCssVars(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const vv = window.visualViewport;
  const w = Math.round(vv?.width ?? window.innerWidth);
  const h = Math.round(vv?.height ?? window.innerHeight);
  document.documentElement.style.setProperty('--app-width', `${Math.max(320, w)}px`);
  document.documentElement.style.setProperty('--app-height', `${Math.max(240, h)}px`);
}

/**
 * Best-effort lock to horizontal (landscape) mode & fullscreen on mobile browsers and native Android Capacitor.
 * Silently no-ops on desktop or browsers (like iOS Safari) that disallow fullscreen/orientation APIs.
 */
export async function tryEnterMobileLandscape(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ScreenOrientation.lock({ orientation: 'landscape' });
    } catch {
      // Ignore native lock failure
    }
    try {
      await StatusBar.hide();
    } catch {
      // Ignore status bar failure
    }
    return isLandscapeViewport();
  }

  if (!isMobileHandset()) {
    return isLandscapeViewport();
  }

  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        await docEl.requestFullscreen();
      } else if (typeof docEl.webkitRequestFullscreen === 'function') {
        await docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Expected on iOS Safari or non-gesture calls
  }

  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape');
    }
  } catch {
    // Expected on browsers requiring fullscreen or disfavoring orientation lock
  }

  return isLandscapeViewport();
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

export async function toggleDesktopFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void>;
  };
  const docEl = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void>;
  };
  try {
    if (isFullscreenActive()) {
      if (typeof document.exitFullscreen === 'function') await document.exitFullscreen();
      else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen();
      return false;
    } else {
      if (typeof docEl.requestFullscreen === 'function') await docEl.requestFullscreen();
      else if (typeof docEl.webkitRequestFullscreen === 'function') await docEl.webkitRequestFullscreen();
      return true;
    }
  } catch {
    return isFullscreenActive();
  } finally {
    syncViewportCssVars();
  }
}
