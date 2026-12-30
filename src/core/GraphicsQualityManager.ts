import { GRAPHICS_PRESETS } from '../config/graphicsPresets.ts';
import type { GraphicsQualityPreset, GraphicsSettings } from '../types/settings.ts';

export class GraphicsQualityManager {
  detectDevicePreset(): GraphicsQualityPreset {
    const ua = navigator.userAgent.toLowerCase();
    const isMobile = /android|iphone|ipad|mobile/.test(ua);
    const cores = navigator.hardwareConcurrency || 4;
    const memGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    const dpr = window.devicePixelRatio || 1;

    let rendererString = '';
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          rendererString = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
        }
      }
    } catch {
      rendererString = '';
    }

    if (isMobile) {
      const highTierMobileGpu =
        /adreno \(tm\) 7[345]|adreno 7[345]|immortalis|mali-g7[1289]|apple gpu/.test(rendererString);
      if (highTierMobileGpu && cores >= 8 && memGb >= 6) {
        return 'MEDIUM';
      }
      return 'LOW';
    }

    const strongDesktopGpu = /nvidia|geforce rtx|geforce gtx 1[60]|radeon rx|apple m[1-9]/.test(
      rendererString
    );
    const proAppleGpu = /apple m[1-9] (pro|max|ultra)/.test(rendererString);
    const integratedGpu = /intel|iris|uhd|vega/.test(rendererString);
    const softwareGpu = /swiftshader|llvmpipe|mesa offscreen/.test(rendererString);

    if (softwareGpu) return 'LOW';
    if (proAppleGpu || (strongDesktopGpu && !integratedGpu && dpr < 1.5 && cores >= 8 && memGb >= 8)) {
      return 'ULTRA';
    }
    if (strongDesktopGpu && cores >= 8 && memGb >= 8) {
      return 'HIGH';
    }
    if (integratedGpu) {
      return 'MEDIUM';
    }
    if (cores >= 4 && memGb >= 4) return 'HIGH';
    return 'MEDIUM';
  }

  buildPresetSettings(
    preset: GraphicsQualityPreset,
    current?: Partial<GraphicsSettings>
  ): GraphicsSettings {
    const autoDetected = current?.autoDetectedPreset ?? this.detectDevicePreset();
    return {
      ...GRAPHICS_PRESETS[preset],
      autoDetectedPreset: autoDetected,
      showPerfOverlay: current?.showPerfOverlay ?? false,
      preferWebGPU: current?.preferWebGPU ?? true,
      colorGradingPreset: current?.colorGradingPreset ?? 'cinematic',
    };
  }
}
