precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D uDropletTex;
uniform vec2 uTexelSize;
uniform float uSharpness;

// Linear HDR Color Grading Controls
uniform float uTemperature;   // -1 cool .. +1 warm
uniform float uTint;          // -1 green .. +1 magenta
uniform float uContrast;      // 0.8 .. 1.35
uniform float uSaturation;    // 0.6 .. 1.45
uniform float uVibrance;      // -0.3 .. +0.6
uniform vec3 uShadowTint;     // split-tone shadow bias
uniform vec3 uHighlightTint;  // split-tone highlight bias
uniform vec3 uLift;           // dark offset
uniform vec3 uGain;           // bright multiplier
uniform float uVignette;      // 0.0 .. 0.45

// Canopy / Lens Rain Refraction
uniform float uRainIntensity;
uniform float uSpeedFactor;
uniform float uTime;

#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>

varying vec2 vUv;

vec3 applyWhiteBalance(vec3 c, float temp, float tint) {
  vec3 bal = vec3(
    1.0 + temp * 0.14 + tint * 0.04,
    1.0 - tint * 0.06,
    1.0 - temp * 0.14 + tint * 0.04
  );
  return max(c * bal, 0.0);
}

void main() {
  vec2 uv = vUv;
  float streakSpec = 0.0;

  // Dynamic canopy / lens rain droplet refraction & highlights
  if (uRainIntensity > 0.02) {
    float spd = clamp(uSpeedFactor, 0.0, 1.0);
    vec2 dropUv1 = vec2(uv.x * 2.6, uv.y * (1.8 + spd * 2.1) - uTime * (0.38 + spd * 0.95));
    vec2 dropUv2 = vec2(uv.x * 4.4 + 0.37, uv.y * (3.1 + spd * 2.8) - uTime * (0.55 + spd * 1.35));
    vec3 dn1 = texture2D(uDropletTex, dropUv1).xyz * 2.0 - 1.0;
    vec3 dn2 = texture2D(uDropletTex, dropUv2).xyz * 2.0 - 1.0;
    float edgeMask = smoothstep(0.18, 0.92, length(uv - 0.5) * 1.48);
    vec2 refractOff = (dn1.xy * 0.65 + dn2.xy * 0.35) * uRainIntensity * (0.004 + 0.006 * edgeMask);
    uv = clamp(uv + refractOff, 0.001, 0.999);
    streakSpec = max(0.0, length(dn1.xy) * 0.7 + length(dn2.xy) * 0.4 - 0.25) * uRainIntensity * (0.35 + 0.65 * edgeMask);
  }

  vec4 texel = texture2D(tDiffuse, uv);
  vec3 col = max(texel.rgb, 0.0);

  // Contrast-Adaptive Sharpening (CAS-style anti-ringing clarity filter in linear HDR)
  float sharpAmt = uSharpness * (1.0 - clamp(uRainIntensity * 0.7, 0.0, 0.7));
  if (sharpAmt > 0.01) {
    vec3 nN = max(texture2D(tDiffuse, clamp(uv + vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb, 0.0);
    vec3 nS = max(texture2D(tDiffuse, clamp(uv - vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb, 0.0);
    vec3 nE = max(texture2D(tDiffuse, clamp(uv + vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb, 0.0);
    vec3 nW = max(texture2D(tDiffuse, clamp(uv - vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb, 0.0);

    vec3 minN = min(col, min(min(nN, nS), min(nE, nW)));
    vec3 maxN = max(col, max(max(nN, nS), max(nE, nW)));
    vec3 avgN = (nN + nS + nE + nW) * 0.25;
    vec3 highPass = col - avgN;
    // Attenuate sharpening across already high-contrast silhouettes to prevent haloing
    vec3 localContrast = max(maxN - minN, vec3(0.015));
    vec3 adaptWeight = clamp(1.0 - localContrast * 0.45, 0.15, 1.0) * sharpAmt;
    col = clamp(col + highPass * adaptWeight * 1.35, minN, maxN);
  }

  // Subtle wet droplet highlight reflection in HDR space
  col += vec3(0.75, 0.88, 1.0) * streakSpec * 0.35;

  // 1. White Balance (Temperature & Tint)
  col = applyWhiteBalance(col, uTemperature, uTint);

  // 2. Lift / Gain & Middle-Grey Filmic Contrast Pivot (0.18)
  col = max(col * uGain + uLift, 0.0);
  col = pow(max(col / 0.18, 1e-5), vec3(uContrast)) * 0.18;

  // 3. Shadow / Highlight Split-Toning
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float shadowMask = 1.0 - smoothstep(0.02, 0.38, lum);
  float highMask = smoothstep(0.28, 1.15, lum);
  col = mix(col, col * uShadowTint, shadowMask * 0.45);
  col = mix(col, col * uHighlightTint, highMask * 0.40);

  // 4. Vibrance + Saturation
  float maxCh = max(col.r, max(col.g, col.b));
  float minCh = min(col.r, min(col.g, col.b));
  float chroma = maxCh - minCh;
  float satBoost = uSaturation + uVibrance * (1.0 - clamp(chroma * 1.6, 0.0, 1.0));
  vec3 grey = vec3(dot(col, vec3(0.2126, 0.7152, 0.0722)));
  col = max(mix(grey, col, satBoost), 0.0);

  // 5. Tone Mapping (ACES Filmic / Renderer Mode)
  #ifdef LINEAR_TONE_MAPPING
    col = LinearToneMapping(col);
  #elif defined(REINHARD_TONE_MAPPING)
    col = ReinhardToneMapping(col);
  #elif defined(CINEON_TONE_MAPPING)
    col = CineonToneMapping(col);
  #elif defined(ACES_FILMIC_TONE_MAPPING)
    col = ACESFilmicToneMapping(col);
  #elif defined(AGX_TONE_MAPPING)
    col = AgXToneMapping(col);
  #elif defined(NEUTRAL_TONE_MAPPING)
    col = NeutralToneMapping(col);
  #elif defined(CUSTOM_TONE_MAPPING)
    col = CustomToneMapping(col);
  #endif

  // 6. Subtle Cinematic Optical Vignette
  float distCtr = length(vUv - 0.5);
  float vig = 1.0 - smoothstep(0.38, 0.92, distCtr) * uVignette;
  col *= vig;

  vec4 outColor = vec4(col, texel.a);

  #ifdef SRGB_TRANSFER
    outColor = sRGBTransferOETF(outColor);
  #endif

  gl_FragColor = outColor;
}
