precision highp float;

uniform sampler2D uRockAlbedo;
uniform sampler2D uRockNRMA;   // RG = normal.xy, B = roughness, A = ao
uniform sampler2D uSnowAlbedo;
uniform sampler2D uSnowNRMA;
uniform sampler2D uGrassAlbedo;
uniform sampler2D uGrassNRMA;
uniform sampler2D uForestAlbedo;
uniform sampler2D uSandAlbedo;
uniform sampler2D uSandNRMA;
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

vec2 sampleTriplanarPBR(sampler2D nrmaTex, vec3 pos, vec3 normal, vec3 blend, float scale, out vec3 outNormal) {
  vec4 tx = texture2D(nrmaTex, pos.zy * scale);
  vec4 ty = texture2D(nrmaTex, pos.xz * scale);
  vec4 tz = texture2D(nrmaTex, pos.xy * scale);

  vec2 nxyX = tx.rg * 2.0 - 1.0;
  vec2 nxyY = ty.rg * 2.0 - 1.0;
  vec2 nxyZ = tz.rg * 2.0 - 1.0;

  vec3 nx = vec3(0.0, nxyX.y, nxyX.x) + normal;
  vec3 ny = vec3(nxyY.x, 0.0, nxyY.y) + normal;
  vec3 nz = vec3(nxyZ.x, nxyZ.y, 0.0) + normal;
  outNormal = normalize(nx * blend.x + ny * blend.y + nz * blend.z);

  float rough = tx.b * blend.x + ty.b * blend.y + tz.b * blend.z;
  float ao = tx.a * blend.x + ty.a * blend.y + tz.a * blend.z;
  return vec2(rough, ao);
}

// Cook-Torrance GGX specular microfacet distribution
float dGGX(float NdotH, float roughness) {
  float a = max(roughness * roughness, 0.002);
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265 * denom * denom, 0.0001);
}

void main() {
  vec3 absPos = vWorldPos + uWorldOriginOffset;
  vec3 N = normalize(vWorldNormal);
  vec3 blend = pow(abs(N), vec3(5.0));
  blend /= max(dot(blend, vec3(1.0)), 0.0001);

  float distCam = length(uCameraPos - vWorldPos);
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float macroNoise = noise2D(absPos.xz * 0.00085);
  float detailNoise = noise2D(absPos.xz * 0.0065);
  float fineNoise = distCam < 1800.0 ? noise2D(absPos.xz * 0.028) : 0.5;

  float sNear = uTextureScale * 2.4;
  float sMid = uTextureScale * 0.55;
  float sFar = uTextureScale * 0.14;
  float nearDetailBlend = 1.0 - smoothstep(900.0, 2200.0, distCam);
  bool sampleNearPbr = distCam < 1350.0;

  float snowHeight = uSnowline + (macroNoise - 0.5) * 210.0 + (detailNoise - 0.5) * 55.0;
  float snowMask = smoothstep(snowHeight - 95.0, snowHeight + 135.0, vElevation);
  snowMask *= 1.0 - smoothstep(0.24, 0.52, slope);

  float cliffMask = smoothstep(0.18, 0.44, slope);
  float alpineTundra = smoothstep(uSnowline * 0.45, uSnowline * 0.95, vElevation);
  float lowForestMask = smoothstep(0.22, 0.78, detailNoise) * (1.0 - snowMask) * (1.0 - cliffMask);

  vec3 rockCol = sampleTriplanar(uRockAlbedo, absPos, blend, sMid);
  if (nearDetailBlend > 0.02) {
    rockCol = mix(rockCol, sampleTriplanar(uRockAlbedo, absPos, blend, sNear), nearDetailBlend * 0.48);
  }
  vec3 rockN = N;
  vec2 rockRA = vec2(0.84, 1.0);
  if (sampleNearPbr && (cliffMask > 0.02 || alpineTundra > 0.02 || uIsDesert > 0.5 || uIsCity > 0.5)) {
    rockRA = sampleTriplanarPBR(uRockNRMA, absPos, N, blend, sMid, rockN);
  }

  vec3 baseAlbedo = rockCol;
  vec3 baseNormal = N;
  float baseRough = 0.82;
  float baseAo = 1.0;

  if (uIsDesert > 0.5) {
    vec3 sandCol = sampleTriplanar(uSandAlbedo, absPos, blend, sMid);
    if (nearDetailBlend > 0.02) {
      sandCol = mix(sandCol, sampleTriplanar(uSandAlbedo, absPos, blend, sNear * 0.9), nearDetailBlend * 0.5);
    }
    vec3 sandN = N;
    vec2 sandRA = vec2(0.76, 1.0);
    if (sampleNearPbr && cliffMask < 0.98) {
      sandRA = sampleTriplanarPBR(uSandNRMA, absPos, N, blend, sMid, sandN);
    }
    vec3 canyonTint = mix(vec3(0.95, 0.72, 0.52), vec3(0.76, 0.43, 0.28), smoothstep(0.16, 0.46, slope));
    float strata = sin(vElevation * 0.20 + macroNoise * 4.8) * 0.14 + 0.94;
    vec3 canyonCliff = rockCol * canyonTint * strata;
    float cMask = smoothstep(0.16, 0.42, slope);
    baseAlbedo = mix(sandCol * vec3(1.12, 0.92, 0.78), canyonCliff, cMask);
    baseNormal = normalize(mix(sandN, rockN, cliffMask));
    baseRough = mix(sandRA.x, rockRA.x, cliffMask);
    baseAo = mix(sandRA.y, rockRA.y, cliffMask);
  } else if (uIsCity > 0.5) {
    vec3 asphalt = rockCol * vec3(0.24, 0.27, 0.32);
    float roadA = smoothstep(0.92, 0.98, abs(sin(absPos.x * 0.012)));
    float roadB = smoothstep(0.92, 0.98, abs(sin(absPos.z * 0.012)));
    float highway = clamp(roadA + roadB, 0.0, 1.0);
    vec3 cityGrid = sampleTriplanar(uFacadeAlbedo, absPos, blend, sMid * 0.9) * 0.5;
    vec3 streetGlow = vec3(1.15, 0.78, 0.34) * highway * 0.72;
    baseAlbedo = mix(asphalt, cityGrid * vec3(0.55, 0.68, 0.85), 0.35) + streetGlow;
    baseAlbedo = mix(baseAlbedo, rockCol * 0.65, cliffMask);
    baseNormal = rockN;
    baseRough = mix(0.62, rockRA.x, cliffMask);
    baseAo = rockRA.y;
  } else {
    vec3 grassCol = sampleTriplanar(uGrassAlbedo, absPos, blend, sFar);
    if (nearDetailBlend > 0.02 && snowMask < 0.98 && cliffMask < 0.98) {
      grassCol = mix(grassCol, sampleTriplanar(uGrassAlbedo, absPos, blend, sNear), nearDetailBlend * 0.52);
    }
    vec3 grassN = N;
    vec2 grassRA = vec2(0.84, 1.0);
    if (sampleNearPbr && snowMask < 0.98 && cliffMask < 0.98) {
      grassRA = sampleTriplanarPBR(uGrassNRMA, absPos, N, blend, sMid, grassN);
    }

    baseAlbedo = grassCol;
    if (lowForestMask > 0.02) {
      vec3 forestCol = sampleTriplanar(uForestAlbedo, absPos, blend, sMid * 1.4);
      baseAlbedo = mix(grassCol, forestCol, lowForestMask * 0.72);
    }
    baseAlbedo = mix(baseAlbedo, rockCol * vec3(0.92, 0.89, 0.84), alpineTundra * 0.55);
    baseNormal = normalize(mix(grassN, rockN, cliffMask));
    baseRough = mix(grassRA.x, rockRA.x, cliffMask);
    baseAo = mix(grassRA.y, rockRA.y, cliffMask);

    float strata = 0.86 + 0.28 * sin(vElevation * 0.09 + macroNoise * 6.0);
    baseAlbedo = mix(baseAlbedo, rockCol * strata, cliffMask);

    if (snowMask > 0.01) {
      vec3 snowCol = sampleTriplanar(uSnowAlbedo, absPos, blend, sMid);
      if (nearDetailBlend > 0.02) {
        snowCol = mix(snowCol, sampleTriplanar(uSnowAlbedo, absPos, blend, sNear * 0.8), nearDetailBlend * 0.5);
      }
      vec3 snowN = N;
      vec2 snowRA = vec2(0.68, 1.0);
      if (sampleNearPbr) {
        snowRA = sampleTriplanarPBR(uSnowNRMA, absPos, N, blend, sMid, snowN);
      }
      baseAlbedo = mix(baseAlbedo, snowCol, snowMask);
      baseNormal = normalize(mix(baseNormal, snowN, snowMask * 0.72));
      baseRough = mix(baseRough, snowRA.x, snowMask);
      baseAo = mix(baseAo, snowRA.y, snowMask);
    }
  }

  // Hybrid Satellite Ortho + Poly Haven Close-Range Micro-PBR
  if (uHasMacroOrtho > 0.5) {
    vec2 orthoUv = absPos.xz / max(uMacroSpan, 100.0) + 0.5;
    vec3 orthoCol = texture2D(uMacroOrtho, orthoUv).rgb;
    float microLum = max(dot(baseAlbedo, vec3(0.299, 0.587, 0.114)), 0.08);
    vec3 microMod = mix(vec3(1.0), baseAlbedo / mix(microLum, 0.45, 0.35), 0.42);
    float nearPbrWeight = (1.0 - smoothstep(140.0, 1400.0, distCam)) * 0.45 + cliffMask * 0.28;
    vec3 realSurface = mix(orthoCol * microMod, baseAlbedo * (0.52 + orthoCol * 0.78), clamp(nearPbrWeight, 0.0, 0.75));
    if (uIsDesert < 0.5 && uIsCity < 0.5 && snowMask > 0.01) {
      realSurface = mix(realSurface, mix(baseAlbedo, realSurface * 1.12 + baseAlbedo * 0.35, 0.32), snowMask * 0.62);
    } else if (uIsCity > 0.5) {
      float cityRoadA = smoothstep(0.92, 0.98, abs(sin(absPos.x * 0.012)));
      float cityRoadB = smoothstep(0.92, 0.98, abs(sin(absPos.z * 0.012)));
      float roadMask = clamp(cityRoadA + cityRoadB, 0.0, 1.0);
      realSurface = orthoCol * 0.55 + vec3(1.15, 0.78, 0.38) * roadMask * 0.55;
    }
    float airZone = 1.0 - (1.0 - smoothstep(170.0, 560.0, abs(absPos.x))) * (1.0 - smoothstep(950.0, 1520.0, abs(absPos.z)));
    baseAlbedo = mix(baseAlbedo * 0.86, realSurface, smoothstep(0.0, 0.62, airZone));
  }

  float microCrag = (fineNoise - 0.5) * 0.32 + (detailNoise - 0.5) * 0.22;
  baseNormal = normalize(baseNormal + vec3(microCrag * 0.42, 0.0, -microCrag * 0.42));

  if (uIsDesert < 0.5 && uIsCity < 0.5) {
    vec3 iceTint = mix(vec3(0.68, 0.83, 0.98), vec3(1.0), clamp(dot(baseNormal, normalize(uSunDirection)) * 0.65 + 0.35, 0.0, 1.0));
    baseAlbedo = mix(baseAlbedo, baseAlbedo * iceTint, snowMask * 0.52);
  }

  // Shoreline wet darkening & rain puddle porosity/gloss
  float wetBand = 1.0 - smoothstep(uWaterLevel - 2.0, uWaterLevel + 24.0, vElevation);
  float puddleMask = smoothstep(0.45, 0.72, detailNoise) * (1.0 - smoothstep(0.05, 0.24, slope)) * uRainWetness;
  float totalWet = max(wetBand * 0.68, puddleMask * 0.85);
  baseAlbedo *= mix(1.0, 0.54, totalWet);
  baseRough = clamp(mix(baseRough, 0.14, totalWet), 0.12, 0.98);
  baseNormal = normalize(mix(baseNormal, N, puddleMask * 0.65));

  float sunShadow = clamp(vTerrainData.x, 0.16, 1.0);
  float ridgeAO = clamp(vTerrainData.y, 0.32, 1.0) * mix(0.62, 1.0, baseAo);
  float riverMask = clamp(vTerrainData.z, 0.0, 1.0);

  float cShadowNoise = noise2D((absPos.xz + uCloudOffset) * 0.00048);
  float cShadow = 1.0 - smoothstep(1.0 - uCloudCoverage * 0.85, 1.05 - uCloudCoverage * 0.45, cShadowNoise) * 0.42;
  float directMask = sunShadow * cShadow;

  vec3 L = normalize(uSunDirection);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 H = normalize(L + V);

  float NdotL = max(dot(baseNormal, L), 0.0);
  float NdotH = max(dot(baseNormal, H), 0.0);
  float NdotV = max(dot(baseNormal, V), 0.001);
  float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
  float ggxSpec = dGGX(NdotH, baseRough) * fresnel * mix(0.18, 0.65, max(snowMask * 0.7, totalWet));
  vec3 specular = uSunColor * ggxSpec * NdotL * directMask;

  vec3 skyFill = mix(uAmbientColor * 0.48, uAmbientColor * 1.18, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * ridgeAO;
  vec3 color = baseAlbedo * (skyFill + uSunColor * NdotL * directMask * 1.18) + specular;

  if (riverMask > 0.08 && uIsDesert < 0.5 && uIsCity < 0.5) {
    vec2 rUv1 = absPos.xz * 0.008 + vec2(0.0, -uTime * 0.045);
    vec2 rUv2 = absPos.xz * 0.019 + vec2(uTime * 0.015, -uTime * 0.068);
    vec3 wn1 = texture2D(uWaveNormal, rUv1).xyz * 2.0 - 1.0;
    vec3 wn2 = texture2D(uWaveNormal, rUv2).xyz * 2.0 - 1.0;
    vec3 rN = normalize(vec3(wn1.x + wn2.x * 0.6, 2.8, wn1.y + wn2.y * 0.6));
    float rFresnel = pow(1.0 - max(dot(rN, V), 0.0), 4.0);
    vec3 riverDeep = vec3(0.04, 0.19, 0.25);
    vec3 riverReflect = mix(uFogColor, uAmbientColor * 1.25, 0.45);
    float riverSpec = pow(max(dot(rN, normalize(L + V)), 0.0), 160.0) * 1.9 * directMask;
    vec3 riverCol = mix(riverDeep, riverReflect, clamp(0.15 + rFresnel * 0.8, 0.0, 1.0)) + uSunColor * riverSpec;
    float bankMix = smoothstep(0.12, 0.55, riverMask);
    color = mix(color, riverCol, bankMix);
  }

  // Horizon aerial perspective (blends smoothly with post-process volumetric valley fog & god rays)
  float dist = length(uCameraPos - vWorldPos);
  float altitudeAtten = exp(-max(vElevation, 0.0) * 0.00042);
  float distFog = 1.0 - exp(-dist * uFogDensity * (0.38 + 0.52 * altitudeAtten));
  float totalFog = clamp(distFog, 0.0, 0.92);

  float sunAlign = pow(max(dot(-V, L), 0.0), 6.0);
  vec3 horizonFog = mix(uFogColor, uSunColor * 0.92 + uFogColor * 0.35, sunAlign * 0.48);
  color = mix(color, horizonFog, totalFog);

  gl_FragColor = vec4(color, 1.0);
}
