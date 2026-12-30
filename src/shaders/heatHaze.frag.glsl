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
  float shockFreq = mix(10.0, 24.0, uBoost);
  float diamonds = pow(max(0.0, cos(axial * shockFreq - uTime * 40.0)), 4.0);
  float shockMask = diamonds * (1.0 - axial) * exp(-radial * radial * 8.0);

  vec3 outerFlame = vec3(1.0, 0.42, 0.09);
  vec3 innerPlasma = vec3(0.72, 0.90, 1.0);
  vec3 color = mix(outerFlame, innerPlasma, clamp(shockMask * 1.45 + uBoost * 0.42, 0.0, 1.0));

  float intensity = smoothstep(0.16, 1.0, uThrottle) * (0.55 + 1.05 * uBoost);
  float alpha = (coreMask * 0.76 + shockMask * 0.90) * intensity;
  if (alpha < 0.01) discard;

  // HDR radiance (>1.05) triggers clean selective emissive bloom around afterburners
  gl_FragColor = vec4(color * (1.75 + uBoost * 2.15), clamp(alpha, 0.0, 0.96));
}
