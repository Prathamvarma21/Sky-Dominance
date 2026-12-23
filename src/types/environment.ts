export type EnvironmentId =
  | 'himalayan_skies'
  | 'desert_storm'
  | 'pacific_horizon'
  | 'midnight_city'
  | 'emerald_valley'
  | 'thunder_skies';

export type WeatherId =
  | 'clear'
  | 'sunrise'
  | 'sunset'
  | 'overcast'
  | 'fog'
  | 'rain'
  | 'thunderstorm'
  | 'night';

export interface EnvironmentBiomePalette {
  lowColor: string;
  midColor: string;
  highColor: string;
  rockColor: string;
  fogColor: string;
  skyZenith: string;
  skyHorizon: string;
  sunColor: string;
  ambientColor: string;
}

export interface EnvironmentSpec {
  id: EnvironmentId;
  name: string;
  subtitle: string;
  description: string;
  thumbnailPath: string;
  defaultWeather: WeatherId;
  terrainAmplitude: number;
  terrainFrequency: number;
  waterLevel: number;
  hasOcean: boolean;
  hasCityGrid: boolean;
  hasCarrier: boolean;
  hasTrees: boolean;
  snowlineAltitude: number;
  airfieldPosition: [number, number, number]; // x, y, z
  airfieldHeadingRad: number;
  spawnPosition: [number, number, number];
  spawnHeadingRad: number;
  palette: EnvironmentBiomePalette;
}

export interface WeatherStateParams {
  id: WeatherId;
  label: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunIntensity: number;
  sunColor: [number, number, number];
  ambientIntensity: number;
  fogDensity: number;
  fogColor: [number, number, number];
  cloudCoverage: number;
  cloudDensity: number;
  cloudDarkness: number;
  windSpeed: number;
  turbulence: number;
  rainIntensity: number;
  lightningFrequency: number;
  starIntensity: number;
  exposure: number;
}
