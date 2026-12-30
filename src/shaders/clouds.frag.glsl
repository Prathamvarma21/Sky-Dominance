precision highp float;

uniform vec3 uCameraPos;
uniform vec3 uWorldOriginOffset;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uCloudBaseY;
uniform float uCloudTopY;
uniform float uCloudCoverage;
uniform float uCloudDensity;
uniform float uCloudDarkness;
uniform float uWindSpeed;
uniform float uLightningFlash;
uniform int uMaxSteps;

varying vec3 vWorldPos;
varying vec2 vUv;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3D(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  return mix(
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm(vec3 p) {
  float val = 0.0;
  float amp = 0.56;
  for (int i = 0; i < 3; i++) {
    val += amp * noise3D(p);
    p = p * 2.12 + vec3(13.1, 7.7, 5.3);
    amp *= 0.45;
  }
  return val;
}

float fbm2(vec3 p) {
  return 0.62 * noise3D(p) + 0.28 * noise3D(p * 2.12 + vec3(13.1, 7.7, 5.3));
}

float sampleCloudDensity(vec3 absPos) {
  float h = clamp((absPos.y - uCloudBaseY) / max(uCloudTopY - uCloudBaseY, 1.0), 0.0, 1.0);
  // Crisp flat cumulus bottom, billowing rounded domes
  float heightProfile = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.52, 1.0, h));
  if (heightProfile <= 0.001) return 0.0;

  vec3 windDrift = vec3(uTime * uWindSpeed * 0.45, 0.0, uTime * uWindSpeed * 0.25);
  vec3 sampleP = (absPos + windDrift) * 0.00058;

  float baseShape = fbm(sampleP);
  float threshold = 1.0 - clamp(uCloudCoverage, 0.08, 0.94) * 0.62;
  float d = smoothstep(threshold, threshold + 0.24, baseShape) * heightProfile;
  return d * uCloudDensity * 1.35;
}

float sampleCloudDensityLight(vec3 absPos) {
  float h = clamp((absPos.y - uCloudBaseY) / max(uCloudTopY - uCloudBaseY, 1.0), 0.0, 1.0);
  float heightProfile = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.52, 1.0, h));
  if (heightProfile <= 0.001) return 0.0;

  vec3 windDrift = vec3(uTime * uWindSpeed * 0.45, 0.0, uTime * uWindSpeed * 0.25);
  float baseShape = fbm2((absPos + windDrift) * 0.00058);
  float threshold = 1.0 - clamp(uCloudCoverage, 0.08, 0.94) * 0.62;
  return smoothstep(threshold, threshold + 0.24, baseShape) * heightProfile * uCloudDensity * 1.35;
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.001), 1.5));
}

void main() {
  vec3 rayOrigin = uCameraPos;
  vec3 rayDir = normalize(vWorldPos - uCameraPos);

  float dy = rayDir.y;
  float tMin = 0.0;
  float tMax = 15000.0;

  if (abs(dy) > 0.0005) {
    float tA = (uCloudBaseY - rayOrigin.y) / dy;
    float tB = (uCloudTopY - rayOrigin.y) / dy;
    tMin = max(0.0, min(tA, tB));
    tMax = min(tMax, max(tA, tB));
  } else if (rayOrigin.y < uCloudBaseY || rayOrigin.y > uCloudTopY) {
    discard;
  }

  if (tMax <= tMin) discard;

  float marchDist = min(tMax - tMin, 4200.0);
  int steps = uMaxSteps < 4 ? 4 : (uMaxSteps > 14 ? 14 : uMaxSteps);
  float stepLen = marchDist / float(steps);

  float jitter = hash31(rayDir * 412.7 + fract(uTime));
  float t = tMin + stepLen * jitter;

  vec3 L = normalize(uSunDirection);
  float cosTheta = dot(rayDir, L);
  float phase = mix(hgPhase(cosTheta, 0.68), hgPhase(cosTheta, -0.22), 0.22);

  float transmittance = 1.0;
  vec3 accumLight = vec3(0.0);

  for (int i = 0; i < 14; i++) {
    if (i >= steps || transmittance < 0.03) break;
    vec3 p = rayOrigin + rayDir * t + uWorldOriginOffset;
    float dens = sampleCloudDensity(p);

    if (dens > 0.008) {
      float hNorm = clamp((p.y - uCloudBaseY) / max(uCloudTopY - uCloudBaseY, 1.0), 0.0, 1.0);
      // Fast directional sun self-shadowing (2-octave FBM saves ~33% ALU per lit cloud step)
      float sunDens = sampleCloudDensityLight(p + L * 220.0);
      float lightTrans = exp(-sunDens * 1.85);

      float powder = 1.0 - exp(-dens * 3.6);
      vec3 direct = uSunColor * (0.48 + 1.85 * phase) * lightTrans * (0.62 + 0.58 * powder);
      vec3 baseShade = mix(uAmbientColor * 0.42, uAmbientColor * 0.92, hNorm);
      vec3 ambient = baseShade * mix(0.95, 0.34, uCloudDarkness);
      vec3 lightning = vec3(0.75, 0.86, 1.0) * uLightningFlash * (0.6 + 0.4 * hash31(p * 0.01));

      vec3 sampleColor = (direct + ambient + lightning) * mix(1.0, 0.55, uCloudDarkness);
      float stepAlpha = 1.0 - exp(-dens * stepLen * 0.0046);
      accumLight += transmittance * sampleColor * stepAlpha;
      transmittance *= (1.0 - stepAlpha);
    }
    t += stepLen;
  }

  float alpha = 1.0 - transmittance;
  if (alpha < 0.015) discard;

  float distFade = exp(-tMin * 0.000075);
  vec3 finalRgb = mix(uFogColor * alpha, accumLight, clamp(distFade, 0.25, 1.0));
  gl_FragColor = vec4(finalRgb, clamp(alpha * distFade, 0.0, 0.98));
}
