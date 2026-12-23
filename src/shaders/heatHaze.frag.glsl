precision highp float;

uniform float uTime;
uniform float uThrottle;
uniform float uBoost;

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  // vUv.y = 0 at nozzle exit, 1 at plume tail tip
  float axial = clamp(vUv.y, 0.0, 1.0);
  float radial = abs(vUv.x - 0.5) * 2.0;

  float coreMask = exp(-radial * radial * 5.2) * (1.0 - smoothstep(0.25, 1.0, axial));
  // Mach shock diamond oscillation along jet plume
  float shockFreq = mix(10.0, 22.0, uBoost);
  float diamonds = pow(max(0.0, cos(axial * shockFreq - uTime * 38.0)), 4.0);
  float shockMask = diamonds * (1.0 - axial) * exp(-radial * radial * 8.0);

  vec3 outerFlame = vec3(1.0, 0.42, 0.09);
  vec3 innerPlasma = vec3(0.68, 0.88, 1.0);
  vec3 color = mix(outerFlame, innerPlasma, clamp(shockMask * 1.4 + uBoost * 0.4, 0.0, 1.0));

  float intensity = smoothstep(0.18, 1.0, uThrottle) * (0.45 + 0.95 * uBoost);
  float alpha = (coreMask * 0.72 + shockMask * 0.85) * intensity;
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(color * (1.2 + uBoost * 0.9), clamp(alpha, 0.0, 0.95));
}
