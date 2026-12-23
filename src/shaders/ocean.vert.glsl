uniform float uTime;
uniform float uWaveScale;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vCrest;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float t = uTime * 1.15;

  // Layered Gerstner-inspired surface swell
  float w1 = sin(wp.x * 0.018 + wp.z * 0.012 + t) * 1.4 * uWaveScale;
  float w2 = cos(wp.x * 0.031 - wp.z * 0.025 + t * 1.35) * 0.85 * uWaveScale;
  float w3 = sin(wp.z * 0.065 + t * 1.8) * 0.35 * uWaveScale;

  wp.y += w1 + w2 + w3;
  vCrest = clamp((w1 + w2 + w3) * 0.35 + 0.35, 0.0, 1.0);

  vec3 n = normalize(vec3(
    -(cos(wp.x * 0.018 + wp.z * 0.012 + t) * 0.025 - sin(wp.x * 0.031 - wp.z * 0.025 + t * 1.35) * 0.026) * uWaveScale,
    1.0,
    -(cos(wp.x * 0.018 + wp.z * 0.012 + t) * 0.017 + sin(wp.x * 0.031 - wp.z * 0.025 + t * 1.35) * 0.021) * uWaveScale
  ));

  vWorldPos = wp.xyz;
  vNormal = n;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
