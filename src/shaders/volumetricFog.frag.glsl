precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;

uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec3 uWorldOriginOffset;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uGroundBaseY;
uniform float uHeightFalloff;
uniform float uMaxDist;
uniform float uStartDist;
uniform float uTime;
uniform float uWindSpeed;
uniform float uGodRayIntensity;
uniform float uIsHangar;
uniform vec2 uSunScreenPos;
uniform float uSunVisible;
uniform float uHasDepth;
uniform int uSteps;

varying vec2 vUv;

float ignNoise(vec2 p) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(p, magic.xy)));
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3Fast(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n00 = mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x);
  float n10 = mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x);
  float n01 = mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x);
  float n11 = mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(n00, n10, f.y), mix(n01, n11, f.y), f.z);
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.001), 1.5));
}

vec3 reconstructWorldPos(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 viewPos = uInvProj * clip;
  float denom = abs(viewPos.w) > 1e-7 ? viewPos.w : (viewPos.w >= 0.0 ? 1e-7 : -1e-7);
  viewPos /= denom;
  return (uCamWorld * viewPos).xyz;
}

void main() {
  vec4 sceneCol = max(texture2D(tDiffuse, vUv), 0.0);
  if (uHasDepth < 0.5) {
    gl_FragColor = sceneCol;
    return;
  }
  float depth = texture2D(tDepth, vUv).x;

  vec3 worldPos = reconstructWorldPos(vUv, depth);
  vec3 rayVec = worldPos - uCamPos;
  float rawDist = length(rayVec);
  vec3 rayDir = rayVec / max(rawDist, 0.0001);
  bool isSky = depth >= 0.99975;

  float marchEnd = isSky ? uMaxDist : min(rawDist, uMaxDist);
  float marchStart = min(uStartDist, marchEnd * 0.45);
  if (marchEnd <= marchStart + 0.05) {
    gl_FragColor = sceneCol;
    return;
  }

  vec3 L = normalize(uSunDirection);
  float cosTheta = dot(rayDir, L);
  float miePhase = mix(hgPhase(cosTheta, 0.68), hgPhase(cosTheta, -0.15), 0.25);

  float dither = ignNoise(gl_FragCoord.xy + fract(uTime * 17.3) * 19.0);

  // Screen-space radial crepuscular light-shaft occlusion toward sun (5 IGN-dithered taps)
  float shaftOcclusion = 0.0;
  if (uSunVisible > 0.02 && uGodRayIntensity > 0.01) {
    vec2 deltaUv = (uSunScreenPos - vUv) * 0.165;
    vec2 sampleUv = vUv + deltaUv * dither;
    float weight = 1.0;
    float normWeight = 0.0;
    for (int r = 0; r < 5; r++) {
      if (sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0) {
        float sd = texture2D(tDepth, sampleUv).x;
        float skyOpen = smoothstep(0.997, 0.9998, sd);
        shaftOcclusion += skyOpen * weight;
        normWeight += weight;
      }
      sampleUv += deltaUv;
      weight *= 0.82;
    }
    shaftOcclusion = normWeight > 0.0 ? (shaftOcclusion / normWeight) : 0.0;
  }

  int steps = uSteps < 4 ? 4 : (uSteps > 12 ? 12 : uSteps);
  if (isSky) {
    marchEnd = min(marchEnd, uMaxDist * 0.65);
    steps = steps < 5 ? steps : 5;
  }
  float marchSpan = marchEnd - marchStart;
  if (marchSpan <= 0.05) {
    gl_FragColor = sceneCol;
    return;
  }
  float stepLen = marchSpan / float(steps);
  float t = marchStart + stepLen * dither;

  float transmittance = 1.0;
  vec3 inScatter = vec3(0.0);
  vec3 windOffset = vec3(uTime * uWindSpeed * 0.35, 0.0, uTime * uWindSpeed * 0.2);

  // Sample 3D mist modulation once per pixel around ray midpoint instead of repeating per step
  float mistMod = 1.0;
  if (uIsHangar < 0.5) {
    vec3 midP = uCamPos + rayDir * (marchStart + marchSpan * 0.48) + uWorldOriginOffset;
    float wisp = noise3Fast((midP + windOffset) * 0.0011);
    mistMod = mix(0.64, 1.44, wisp) * (isSky ? 0.42 : 1.0);
  }

  vec3 fogLight = uFogColor + uSunColor * (miePhase * uGodRayIntensity * (0.35 + 1.35 * shaftOcclusion));

  for (int i = 0; i < 12; i++) {
    if (i >= steps || transmittance < 0.05) break;
    vec3 p = uCamPos + rayDir * t;

    float heightExp = exp(-max(p.y - uGroundBaseY, 0.0) * uHeightFalloff);
    float localDensity = uFogDensity * heightExp * mistMod;

    if (uIsHangar > 0.5) {
      float doorBeam = smoothstep(26.0, -30.0, p.z) * (1.0 - smoothstep(4.0, 20.0, abs(p.x)));
      localDensity *= (0.75 + 0.65 * doorBeam);
    }

    float stepExtinction = 1.0 - exp(-localDensity * stepLen);
    inScatter += transmittance * fogLight * stepExtinction;
    transmittance *= (1.0 - stepExtinction);
    t += stepLen;
  }

  // Subtle pure radial god-ray boost near sun even in clear mountain air
  float rayCone = pow(max(cosTheta, 0.0), 8.0) * shaftOcclusion * uGodRayIntensity * uSunVisible;
  vec3 godRayGlow = uSunColor * rayCone * (uIsHangar > 0.5 ? 0.14 : 0.26);

  vec3 finalCol = sceneCol.rgb * transmittance + inScatter + godRayGlow;
  gl_FragColor = vec4(finalCol, sceneCol.a);
}
