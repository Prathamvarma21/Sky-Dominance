precision highp float;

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

void main() {
  vec3 dir = normalize(vWorldDir);
  float elev = clamp(dir.y, -0.25, 1.0);

  // Smooth Rayleigh zenith-to-horizon scatter
  float zenithMix = pow(clamp(elev, 0.0, 1.0), 0.48);
  vec3 skyCol = mix(uSkyHorizon, uSkyZenith, zenithMix);

  // Below horizon nadir blend
  if (dir.y < 0.0) {
    skyCol = mix(uSkyHorizon, uSkyHorizon * 0.48, clamp(-dir.y * 4.0, 0.0, 1.0));
  }

  // Blend panorama strictly across upper sky hemisphere (dir.y > 0) so ground never shows upside-down clouds
  if (uHasPanorama > 0.5 && dir.y > -0.02) {
    float u = atan(dir.z, dir.x) / (2.0 * 3.14159265) + 0.5;
    // Map horizon [0..1] into upper sky section of sky panorama [0.34..0.98]
    float v = mix(0.36, 0.98, clamp(dir.y, 0.0, 1.0));
    vec3 pano = texture2D(uSkyPanorama, vec2(u, v)).rgb;
    float daylightWeight = (1.0 - uStarIntensity) * (1.0 - uOvercast * 0.72) * smoothstep(-0.02, 0.14, dir.y);
    vec3 tintedPano = pano * mix(vec3(1.0), uSunColor * 1.12, 0.38);
    skyCol = mix(skyCol, tintedPano, clamp(daylightWeight * 0.48, 0.0, 0.55));
  }

  // High-altitude procedural wispy cirrus streaks
  if (dir.y > 0.04 && uOvercast < 0.85) {
    vec2 skyUv = dir.xz / max(dir.y + 0.18, 0.15) * 1.8 + vec2(uTime * 0.002, uTime * 0.001);
    float c1 = noise2(skyUv * 2.1);
    float c2 = noise2(skyUv * 5.2 + vec2(3.4, 1.7));
    float cirrus = smoothstep(0.56, 0.86, c1 * 0.65 + c2 * 0.35) * smoothstep(0.04, 0.32, dir.y);
    vec3 cirrusCol = mix(uSkyHorizon * 1.15, uSunColor * 1.1, 0.45);
    skyCol = mix(skyCol, cirrusCol, cirrus * 0.32 * (1.0 - uStarIntensity * 0.8));
  }

  // Mie forward scattering + solar halo + crisp sun disc
  vec3 L = normalize(uSunDirection);
  float sunCos = max(dot(dir, L), 0.0);
  float horizonWarmth = smoothstep(0.45, -0.05, dir.y);
  vec3 mieCol = mix(uSunColor, uSunColor * vec3(1.05, 0.86, 0.68), horizonWarmth * 0.55);
  float mieGlow = pow(sunCos, 6.0) * 0.28 + pow(sunCos, 42.0) * 0.48 + pow(sunCos, 240.0) * 0.85;
  float sunDisc = smoothstep(0.99945, 0.99988, sunCos) * (1.0 - uOvercast * 0.92);
  skyCol += mieCol * (mieGlow * (1.0 - uOvercast * 0.72) + sunDisc * 3.6);

  // Horizon atmospheric glow belt
  float horizonBand = exp(-abs(dir.y) * 9.5);
  skyCol = mix(skyCol, mix(uSkyHorizon, uSunColor * 0.92, pow(sunCos, 2.0) * 0.45), horizonBand * 0.42);

  // Procedural starfield for Midnight City / Night weather
  if (uStarIntensity > 0.02 && dir.y > 0.02) {
    vec3 cell = floor(dir * 280.0);
    float s = hash31(cell);
    if (s > 0.993) {
      float twinkle = 0.7 + 0.3 * sin(uTime * 2.5 + s * 120.0);
      float mask = smoothstep(0.02, 0.25, dir.y) * uStarIntensity * (1.0 - uOvercast * 0.9);
      skyCol += vec3(0.85, 0.92, 1.0) * twinkle * mask * 1.15;
    }
  }

  gl_FragColor = vec4(skyCol, 1.0);
}
