precision highp float;

uniform sampler2D uRockAlbedo;
uniform sampler2D uRockNormal;
uniform sampler2D uSnowAlbedo;
uniform sampler2D uSnowNormal;
uniform sampler2D uGrassAlbedo;
uniform sampler2D uGrassNormal;
uniform sampler2D uForestAlbedo;
uniform sampler2D uSandAlbedo;
uniform sampler2D uSandNormal;
uniform sampler2D uMacroOrtho;
uniform float uHasMacroOrtho;
uniform float uMacroSpan;
uniform sampler2D uFacadeAlbedo;
uniform sampler2D uWaveNormal;

uniform float uTime;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uSnowline;
uniform float uWaterLevel;
uniform float uTextureScale;
uniform float uCloudCoverage;
uniform vec2 uCloudOffset;
uniform float uIsDesert;
uniform float uIsCity;
uniform float uRainWetness;
uniform vec3 uWorldOriginOffset;
uniform vec3 uCameraPos;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vElevation;
varying vec2 vUv;
varying vec3 vTerrainData; // x: sunShadow, y: ridgeAO, z: riverMask

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 sampleTriplanar(sampler2D tex, vec3 pos, vec3 blend, float scale) {
  vec3 xProj = texture2D(tex, pos.zy * scale).rgb;
  vec3 yProj = texture2D(tex, pos.xz * scale).rgb;
  vec3 zProj = texture2D(tex, pos.xy * scale).rgb;
  return xProj * blend.x + yProj * blend.y + zProj * blend.z;
}

vec3 sampleTriplanarNormal(sampler2D normTex, vec3 pos, vec3 normal, vec3 blend, float scale) {
  vec3 tnx = texture2D(normTex, pos.zy * scale).xyz * 2.0 - 1.0;
  vec3 tny = texture2D(normTex, pos.xz * scale).xyz * 2.0 - 1.0;
  vec3 tnz = texture2D(normTex, pos.xy * scale).xyz * 2.0 - 1.0;
  vec3 nx = vec3(0.0, tnx.y, tnx.x) + normal;
  vec3 ny = vec3(tny.x, 0.0, tny.y) + normal;
  vec3 nz = vec3(tnz.x, tnz.y, 0.0) + normal;
  return normalize(nx * blend.x + ny * blend.y + nz * blend.z);
}

void main() {
  vec3 absPos = vWorldPos + uWorldOriginOffset;
  vec3 N = normalize(vWorldNormal);
  vec3 blend = pow(abs(N), vec3(5.0));
  blend /= max(dot(blend, vec3(1.0)), 0.0001);

  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float macroNoise = noise2D(absPos.xz * 0.00085);
  float detailNoise = noise2D(absPos.xz * 0.0065);
  float fineNoise = noise2D(absPos.xz * 0.028);

  // 4-frequency triplanar scales keep ground rocks, snow, and cliffs razor sharp even at 5-50m AGL
  float sNear = uTextureScale * 4.4;
  float sMid = uTextureScale * 0.72;
  float sFar = uTextureScale * 0.16;

  vec3 rockCol = mix(
    sampleTriplanar(uRockAlbedo, absPos, blend, sNear),
    sampleTriplanar(uRockAlbedo, absPos, blend, sMid),
    0.50
  );
  rockCol = mix(rockCol, sampleTriplanar(uRockAlbedo, absPos, blend, sFar), 0.36);

  vec3 snowCol = mix(
    sampleTriplanar(uSnowAlbedo, absPos, blend, sNear * 0.8),
    sampleTriplanar(uSnowAlbedo, absPos, blend, sMid),
    0.45
  );
  vec3 grassCol = mix(
    sampleTriplanar(uGrassAlbedo, absPos, blend, sNear),
    sampleTriplanar(uGrassAlbedo, absPos, blend, sFar),
    0.48
  );
  vec3 forestCol = sampleTriplanar(uForestAlbedo, absPos, blend, sMid * 1.4);
  vec3 sandCol = mix(
    sampleTriplanar(uSandAlbedo, absPos, blend, sNear * 0.9),
    sampleTriplanar(uSandAlbedo, absPos, blend, sMid),
    0.45
  );

  vec3 rockN = sampleTriplanarNormal(uRockNormal, absPos, N, blend, sNear * 0.65);
  vec3 snowN = sampleTriplanarNormal(uSnowNormal, absPos, N, blend, sNear * 0.55);
  vec3 grassN = sampleTriplanarNormal(uGrassNormal, absPos, N, blend, sNear * 0.65);
  vec3 sandN = sampleTriplanarNormal(uSandNormal, absPos, N, blend, sNear * 0.65);

  // Biome altitude & slope masks
  float snowHeight = uSnowline + (macroNoise - 0.5) * 210.0 + (detailNoise - 0.5) * 55.0;
  float snowMask = smoothstep(snowHeight - 95.0, snowHeight + 135.0, vElevation);
  snowMask *= 1.0 - smoothstep(0.24, 0.52, slope);

  float cliffMask = smoothstep(0.18, 0.44, slope);
  float alpineTundra = smoothstep(uSnowline * 0.45, uSnowline * 0.95, vElevation);
  float lowForestMask = smoothstep(0.22, 0.78, detailNoise) * (1.0 - snowMask) * (1.0 - cliffMask);

  vec3 baseAlbedo = mix(grassCol, forestCol, lowForestMask * 0.72);
  baseAlbedo = mix(baseAlbedo, rockCol * vec3(0.92, 0.89, 0.84), alpineTundra * 0.55);
  vec3 baseNormal = normalize(mix(grassN, rockN, cliffMask));

  if (uIsDesert > 0.5) {
    vec3 canyonTint = mix(vec3(0.95, 0.72, 0.52), vec3(0.76, 0.43, 0.28), smoothstep(0.16, 0.46, slope));
    float strata = sin(vElevation * 0.20 + macroNoise * 4.8) * 0.14 + 0.94;
    vec3 canyonCliff = rockCol * canyonTint * strata;
    baseAlbedo = mix(sandCol * vec3(1.12, 0.92, 0.78), canyonCliff, smoothstep(0.16, 0.42, slope));
    baseNormal = normalize(mix(sandN, rockN, cliffMask));
  } else if (uIsCity > 0.5) {
    vec3 asphalt = rockCol * vec3(0.24, 0.27, 0.32);
    float roadA = smoothstep(0.92, 0.98, abs(sin(absPos.x * 0.012)));
    float roadB = smoothstep(0.92, 0.98, abs(sin(absPos.z * 0.012)));
    float highway = clamp(roadA + roadB, 0.0, 1.0);
    vec3 cityGrid = sampleTriplanar(uFacadeAlbedo, absPos, blend, sMid * 0.9) * 0.5;
    vec3 streetGlow = vec3(0.95, 0.65, 0.28) * highway * 0.65;
    baseAlbedo = mix(asphalt, cityGrid * vec3(0.55, 0.68, 0.85), 0.35) + streetGlow;
    baseAlbedo = mix(baseAlbedo, rockCol * 0.65, cliffMask);
  } else {
    // Rich geological rock contrast + sunlit snow ridges
    float strata = 0.86 + 0.28 * sin(vElevation * 0.09 + macroNoise * 6.0);
    baseAlbedo = mix(baseAlbedo, rockCol * strata, cliffMask);
    baseAlbedo = mix(baseAlbedo, snowCol, snowMask);
    baseNormal = normalize(mix(baseNormal, snowN, snowMask * 0.72));
  }

  // Hybrid Satellite Ortho + Poly Haven Close-Range Micro-PBR (Strada / MSFS technique)
  if (uHasMacroOrtho > 0.5) {
    vec2 orthoUv = absPos.xz / max(uMacroSpan, 100.0) + 0.5;
    vec3 orthoCol = texture2D(uMacroOrtho, orthoUv).rgb;
    float microLum = max(dot(baseAlbedo, vec3(0.299, 0.587, 0.114)), 0.08);
    vec3 microMod = mix(vec3(1.0), baseAlbedo / mix(microLum, 0.45, 0.35), 0.42);
    float distCam = length(uCameraPos - vWorldPos);
    float nearPbrWeight = (1.0 - smoothstep(90.0, 950.0, distCam)) * 0.68 + cliffMask * 0.32;
    vec3 realSurface = mix(orthoCol * microMod, baseAlbedo * (0.48 + orthoCol * 0.82), clamp(nearPbrWeight, 0.0, 0.84));
    if (uIsDesert < 0.5 && uIsCity < 0.5) {
      realSurface = mix(realSurface, mix(snowCol, realSurface * 1.12 + snowCol * 0.35, 0.32), snowMask * 0.62);
    } else if (uIsCity > 0.5) {
      float cityRoadA = smoothstep(0.92, 0.98, abs(sin(absPos.x * 0.012)));
      float cityRoadB = smoothstep(0.92, 0.98, abs(sin(absPos.z * 0.012)));
      float roadMask = clamp(cityRoadA + cityRoadB, 0.0, 1.0);
      realSurface = orthoCol * 0.55 + vec3(0.95, 0.68, 0.32) * roadMask * 0.45;
    }
    float airZone = 1.0 - (1.0 - smoothstep(170.0, 560.0, abs(absPos.x))) * (1.0 - smoothstep(950.0, 1520.0, abs(absPos.z)));
    vec3 airfieldGround = uIsDesert > 0.5 ? sandCol * vec3(1.08, 0.9, 0.75) : mix(grassCol * 0.85, rockCol * 0.78, 0.35);
    baseAlbedo = mix(airfieldGround, realSurface, smoothstep(0.0, 0.62, airZone));
  }

  // Micro crag relief
  float microCrag = (fineNoise - 0.5) * 0.32 + (detailNoise - 0.5) * 0.22;
  baseNormal = normalize(baseNormal + vec3(microCrag * 0.42, 0.0, -microCrag * 0.42));

  // Sub-surface alpine blue glacier tint in shaded snow pockets
  if (uIsDesert < 0.5 && uIsCity < 0.5) {
    vec3 iceTint = mix(vec3(0.68, 0.83, 0.98), vec3(1.0), clamp(dot(baseNormal, normalize(uSunDirection)) * 0.65 + 0.35, 0.0, 1.0));
    baseAlbedo = mix(baseAlbedo, baseAlbedo * iceTint, snowMask * 0.52);
  }

  // Shoreline wet darkening
  float wetBand = 1.0 - smoothstep(uWaterLevel - 2.0, uWaterLevel + 24.0, vElevation);
  baseAlbedo *= mix(1.0, 0.52, wetBand * 0.68);

  // Baked analytical mountain shadow & valley AO + live cloud shadow drift
  float sunShadow = clamp(vTerrainData.x, 0.16, 1.0);
  float ridgeAO = clamp(vTerrainData.y, 0.32, 1.0);
  float riverMask = clamp(vTerrainData.z, 0.0, 1.0);

  float cShadowNoise = noise2D((absPos.xz + uCloudOffset) * 0.00048);
  float cShadow = 1.0 - smoothstep(1.0 - uCloudCoverage * 0.85, 1.05 - uCloudCoverage * 0.45, cShadowNoise) * 0.42;
  float directMask = sunShadow * cShadow;

  vec3 L = normalize(uSunDirection);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 H = normalize(L + V);

  float NdotL = max(dot(baseNormal, L), 0.0);
  float NdotH = max(dot(baseNormal, H), 0.0);
  float specPower = mix(24.0, 76.0, max(snowMask, uRainWetness));
  float specStrength = mix(0.05, 0.32, max(snowMask * 0.75, uRainWetness));
  vec3 specular = uSunColor * pow(NdotH, specPower) * specStrength * directMask;

  vec3 skyFill = mix(uAmbientColor * 0.48, uAmbientColor * 1.18, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * ridgeAO;
  vec3 color = baseAlbedo * (skyFill + uSunColor * NdotL * directMask * 1.18) + specular;

  // Flowing alpine / emerald valley river water rendering where riverMask > 0.15
  if (riverMask > 0.08 && uIsDesert < 0.5 && uIsCity < 0.5) {
    vec2 rUv1 = absPos.xz * 0.008 + vec2(0.0, -uTime * 0.045);
    vec2 rUv2 = absPos.xz * 0.019 + vec2(uTime * 0.015, -uTime * 0.068);
    vec3 wn1 = texture2D(uWaveNormal, rUv1).xyz * 2.0 - 1.0;
    vec3 wn2 = texture2D(uWaveNormal, rUv2).xyz * 2.0 - 1.0;
    vec3 rN = normalize(vec3(wn1.x + wn2.x * 0.6, 2.8, wn1.y + wn2.y * 0.6));
    float fresnel = pow(1.0 - max(dot(rN, V), 0.0), 4.0);
    vec3 riverDeep = vec3(0.04, 0.19, 0.25);
    vec3 riverReflect = mix(uFogColor, uAmbientColor * 1.25, 0.45);
    float riverSpec = pow(max(dot(rN, normalize(L + V)), 0.0), 160.0) * 1.9 * directMask;
    vec3 riverCol = mix(riverDeep, riverReflect, clamp(0.15 + fresnel * 0.8, 0.0, 1.0)) + uSunColor * riverSpec;
    // Gravel riverbank blend along edges
    float bankMix = smoothstep(0.12, 0.55, riverMask);
    color = mix(color, riverCol, bankMix);
  }

  // Valley pooling mist + Rayleigh/Mie distance aerial perspective
  float dist = length(uCameraPos - vWorldPos);
  float valleyMistHeight = exp(-max(vElevation - 20.0, 0.0) * 0.0028);
  float valleyMist = clamp((1.0 - exp(-dist * 0.00022)) * valleyMistHeight * 0.52, 0.0, 0.65);

  float altitudeAtten = exp(-max(vElevation, 0.0) * 0.00042);
  float distFog = 1.0 - exp(-dist * uFogDensity * (0.42 + 0.58 * altitudeAtten));
  float totalFog = clamp(max(distFog, valleyMist), 0.0, 0.96);

  float sunAlign = pow(max(dot(-V, L), 0.0), 6.0);
  vec3 horizonFog = mix(uFogColor, uSunColor * 0.92 + uFogColor * 0.35, sunAlign * 0.48);
  color = mix(color, horizonFog, totalFog);

  gl_FragColor = vec4(color, 1.0);
}
