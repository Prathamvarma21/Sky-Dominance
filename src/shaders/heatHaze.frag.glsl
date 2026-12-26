precision highp float;

uniform float uTime;
uniform float uThrottle;
uniform float uBoost;

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  // vUv.y = 0 at nozzle exit base, 1 at tapered tip aft
  float axial = clamp(vUv.y, 0.0, 1.0);
  float noseEntry = smoothstep(0.0, 0.08, axial);
  float tailFade = 1.0 - smoothstep(0.18, 1.0, axial);
  float coreMask = noseEntry * tailFade;

  // Crisp Mach shock diamond standing waves along plume axis
  float shockFreq = mix(14.0, 26.0, uBoost);
  float diamonds = pow(max(0.0, cos(axial * shockFreq - uTime * 42.0)), 4.0);
  float shockMask = diamonds * noseEntry * (1.0 - smoothstep(0.1, 0.92, axial));

  vec3 outerFlame = vec3(1.0, 0.45, 0.12);
  vec3 innerPlasma = vec3(0.55, 0.86, 1.0);
  vec3 color = mix(outerFlame, innerPlasma, clamp(shockMask * 1.45 + (1.0 - axial) * 0.35 * uBoost, 0.0, 1.0));

  float intensity = smoothstep(0.22, 1.0, uThrottle) * (0.42 + 0.85 * uBoost);
  float alpha = (coreMask * 0.58 + shockMask * 0.65) * intensity;
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(color * (1.1 + uBoost * 0.75), clamp(alpha, 0.0, 0.9));
}
