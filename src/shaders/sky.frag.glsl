precision highp float;

uniform sampler2D uHdriA;
uniform sampler2D uHdriB;
uniform float uHdriBlend;
uniform float uHasHdriA;
uniform float uHasHdriB;
uniform float uHdriExposure;
uniform float uHdriAzimuthOffset;

uniform sampler2D uSkyPanorama;
uniform float uHasPanorama;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uStarIntensity;
uniform float uOvercast;
uniform float uTime;

varying vec3 vWorldDir;

const float PI = 3.14159265359;
const float INV_2PI = 0.15915494309;
const float INV_PI = 0.31830988618;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

vec2 equirectSkyUv(vec3 dir, float azimOffset) {
  float horizLen = abs(dir.x) + abs(dir.z);
  float u = (horizLen > 1e-5 ? atan(dir.z, dir.x) * INV_2PI : 0.0) + 0.5 + azimOffset;
  float v = asin(clamp(dir.y, -1.0, 1.0)) * INV_PI + 0.5;
  // Softly hold horizon row slightly below equator so nadir never shows seams
  v = max(v, 0.485);
  return vec2(fract(u), clamp(v, 0.002, 0.998));
}

vec3 sampleHdriSky(sampler2D tex, vec2 uv) {
  vec3 raw = max(texture2D(tex, uv).rgb, 0.0) * uHdriExposure;
  // Soft knee compression above 1.25 so HDR sunspots stay photographic without blowing out UnrealBloom
  vec3 knee = raw / (1.0 + raw * 0.22);
  return min(knee, vec3(2.8));
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float elev = clamp(dir.y, -0.25, 1.0);

  // Smooth Rayleigh zenith-to-horizon scatter baseline
  float zenithMix = pow(clamp(elev, 0.0, 1.0), 0.48);
  vec3 scatterCol = mix(uSkyHorizon, uSkyZenith, zenithMix);
  if (dir.y < 0.0) {
    scatterCol = mix(uSkyHorizon, uSkyHorizon * 0.42, clamp(-dir.y * 4.5, 0.0, 1.0));
  }

  vec3 skyCol = scatterCol;

  // True 360 HDRI equirectangular sky with dual-weather crossfade
  vec2 hdriUv = equirectSkyUv(dir, uHdriAzimuthOffset);
  if (uHasHdriA > 0.5 || uHasHdriB > 0.5) {
    vec3 hdriA = uHasHdriA > 0.5 ? sampleHdriSky(uHdriA, hdriUv) : scatterCol;
    vec3 hdriB = uHasHdriB > 0.5 ? sampleHdriSky(uHdriB, hdriUv) : hdriA;
    vec3 hdriCol = mix(hdriA, hdriB, clamp(uHdriBlend, 0.0, 1.0));

    // Blend smoothly near/below horizon into biome atmospheric horizon color
    float aboveHorizon = smoothstep(-0.04, 0.10, dir.y);
    float hdriWeight = mix(0.35, 0.88, aboveHorizon);
    // Tint subtly toward current sun/sky palette so biome mood & HDRI fuse seamlessly
    vec3 tintedHdri = hdriCol * mix(vec3(1.0), uSunColor * 1.08 + vec3(0.08), 0.22);
    skyCol = mix(scatterCol, tintedHdri, hdriWeight);
  } else if (uHasPanorama > 0.5 && dir.y > -0.02) {
    float horizLen = abs(dir.x) + abs(dir.z);
    float u = (horizLen > 1e-5 ? atan(dir.z, dir.x) * INV_2PI : 0.0) + 0.5;
    float v = mix(0.36, 0.98, clamp(dir.y, 0.0, 1.0));
    vec3 pano = texture2D(uSkyPanorama, vec2(u, v)).rgb;
    float daylightWeight = (1.0 - uStarIntensity) * (1.0 - uOvercast * 0.72) * smoothstep(-0.02, 0.14, dir.y);
    skyCol = mix(scatterCol, pano * mix(vec3(1.0), uSunColor * 1.12, 0.35), clamp(daylightWeight * 0.5, 0.0, 0.58));
  }

  // High-altitude wispy cirrus streaks
  if (dir.y > 0.04 && uOvercast < 0.88) {
    vec2 skyUv = dir.xz / max(dir.y + 0.18, 0.15) * 1.85 + vec2(uTime * 0.0022, uTime * 0.0012);
    float c1 = noise2(skyUv * 2.1);
    float c2 = noise2(skyUv * 5.4 + vec2(3.4, 1.7));
    float cirrus = smoothstep(0.57, 0.87, c1 * 0.65 + c2 * 0.35) * smoothstep(0.04, 0.32, dir.y);
    vec3 cirrusCol = mix(uSkyHorizon * 1.12, uSunColor * 1.14, 0.48);
    skyCol = mix(skyCol, cirrusCol, cirrus * 0.24 * (1.0 - uStarIntensity * 0.8));
  }

  // Mie forward scattering + solar halo + HDR sun disc (>1.05 triggers selective bloom)
  vec3 L = normalize(uSunDirection);
  float sunCos = max(dot(dir, L), 0.0);
  float horizonWarmth = smoothstep(0.45, -0.05, dir.y);
  vec3 mieCol = mix(uSunColor, uSunColor * vec3(1.08, 0.86, 0.66), horizonWarmth * 0.55);
  float mieGlow = pow(sunCos, 6.0) * 0.22 + pow(sunCos, 46.0) * 0.42 + pow(sunCos, 240.0) * 0.82;
  float sunDisc = smoothstep(0.99945, 0.99988, sunCos) * (1.0 - uOvercast * 0.92);
  skyCol += mieCol * (mieGlow * (1.0 - uOvercast * 0.72) + sunDisc * 3.8);

  // Horizon atmospheric glow belt
  float horizonBand = exp(-abs(dir.y) * 9.0);
  skyCol = mix(skyCol, mix(uSkyHorizon, uSunColor * 0.92, pow(sunCos, 2.0) * 0.45), horizonBand * 0.42);

  // Procedural crisp starfield for Midnight City / Night weather
  if (uStarIntensity > 0.02 && dir.y > 0.02) {
    vec3 cell = floor(dir * 320.0);
    float s = hash31(cell);
    if (s > 0.992) {
      float twinkle = 0.7 + 0.3 * sin(uTime * 2.5 + s * 120.0);
      float mask = smoothstep(0.02, 0.25, dir.y) * uStarIntensity * (1.0 - uOvercast * 0.9);
      skyCol += vec3(0.85, 0.93, 1.0) * twinkle * mask * 1.35;
    }
  }

  gl_FragColor = vec4(max(skyCol, 0.0), 1.0);
}
