precision highp float;

uniform sampler2D uWaveNormal;
uniform float uTime;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uCameraPos;
uniform vec3 uWorldOriginOffset;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vCrest;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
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
  vec3 absPos = vWorldPos + uWorldOriginOffset;
  vec2 uv1 = absPos.xz * 0.0022 + vec2(uTime * 0.016, uTime * 0.011);
  vec2 uv2 = absPos.xz * 0.0075 - vec2(uTime * 0.024, -uTime * 0.019);
  vec2 uv3 = absPos.xz * 0.024 + vec2(-uTime * 0.012, uTime * 0.021);

  vec3 n1 = texture2D(uWaveNormal, uv1).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uWaveNormal, uv2).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uWaveNormal, uv3).xyz * 2.0 - 1.0;
  vec3 detailN = normalize(vec3(
    n1.x + n2.x * 0.65 + n3.x * 0.35,
    2.4,
    n1.y + n2.y * 0.65 + n3.y * 0.35
  ));
  vec3 N = normalize(vNormal * 0.42 + detailN * 0.58);

  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uSunDirection);
  vec3 R = reflect(-V, N);

  // Schlick Fresnel reflection
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
  fresnel = clamp(0.05 + 0.95 * fresnel, 0.0, 1.0);

  vec3 skyReflect = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 0.85, 0.0, 1.0));
  // Subtle reef turquoise scatter around island archipelagos
  float reefNoise = noise2(absPos.xz * 0.00042 + vec2(11.4, -7.1));
  float shallowMask = smoothstep(0.42, 0.55, reefNoise) * (1.0 - smoothstep(0.56, 0.72, reefNoise));

  vec3 deepWater = vec3(0.016, 0.075, 0.142);
  vec3 midOcean = vec3(0.026, 0.165, 0.235);
  vec3 reefTurquoise = vec3(0.065, 0.44, 0.48);

  vec3 bodyColor = mix(deepWater, midOcean, clamp(vCrest * 0.7 + max(dot(N, L), 0.0) * 0.3, 0.0, 1.0));
  bodyColor = mix(bodyColor, reefTurquoise, shallowMask * 0.72);

  // Solar specular shimmer path across ocean swells
  vec3 H = normalize(L + V);
  float sunSpec = pow(max(dot(N, H), 0.0), 420.0) * 3.0 + pow(max(dot(N, H), 0.0), 44.0) * 0.35;

  // Whitecaps + subtle coastal surf foam
  float waveFoam = smoothstep(0.75, 0.96, vCrest) * 0.36;
  float shoreFoam = smoothstep(0.50, 0.54, reefNoise) * (0.4 + 0.4 * sin(uTime * 2.2 + reefNoise * 25.0)) * 0.32;
  vec3 water = mix(bodyColor, skyReflect, fresnel * 0.86) + uSunColor * sunSpec + vec3(waveFoam + shoreFoam);

  float dist = length(uCameraPos - vWorldPos);
  float fogAmount = 1.0 - exp(-dist * uFogDensity * 0.82);
  water = mix(water, uFogColor, clamp(fogAmount, 0.0, 0.98));

  gl_FragColor = vec4(water, 1.0);
}
