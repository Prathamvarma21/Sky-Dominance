precision highp float;

uniform sampler2D uDropletTex;
uniform float uRainIntensity;
uniform float uSpeedFactor;
uniform float uTime;

varying vec2 vUv;

void main() {
  if (uRainIntensity <= 0.01) discard;
  vec2 streakUv = vec2(vUv.x * 2.2, vUv.y * (2.0 + uSpeedFactor * 2.4) - uTime * (0.45 + uSpeedFactor * 1.1));
  vec4 drop = texture2D(uDropletTex, streakUv);
  float edgeVignette = smoothstep(0.18, 0.85, length(vUv - 0.5) * 1.45);
  float alpha = drop.r * uRainIntensity * (0.28 + 0.35 * edgeVignette);
  gl_FragColor = vec4(vec3(0.75, 0.88, 1.0), clamp(alpha, 0.0, 0.45));
}
