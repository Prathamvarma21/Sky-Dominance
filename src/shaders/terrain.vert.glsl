attribute vec3 aTerrainData;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vElevation;
varying vec2 vUv;
varying vec3 vTerrainData;

void main() {
  vUv = uv;
  vTerrainData = aTerrainData;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vElevation = worldPosition.y;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
