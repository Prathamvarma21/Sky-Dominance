import type { AchievementDefinition } from '../types/save.ts';

export const ACHIEVEMENTS_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_sortie',
    title: 'First Sortie',
    description: 'Complete your inaugural operational flight mission.',
    xpReward: 250,
    iconCode: 'WING',
  },
  {
    id: 'mach_breaker',
    title: 'Mach Barrier',
    description: 'Exceed Mach 1.35 in level flight or climb.',
    xpReward: 400,
    iconCode: 'MACH',
  },
  {
    id: 'grease_landing',
    title: 'Smooth Touchdown',
    description: 'Execute a clean runway or carrier landing with gear extended.',
    xpReward: 450,
    iconCode: 'GEAR',
  },
  {
    id: 'himalayan_ace',
    title: 'Roof of the World',
    description: 'Clear 5,500 ft above Himalayan ridges in a single sortie.',
    xpReward: 500,
    iconCode: 'PEAK',
  },
  {
    id: 'storm_rider',
    title: 'Into the Squall',
    description: 'Complete an operation inside Thunderstorm weather conditions.',
    xpReward: 650,
    iconCode: 'BOLT',
  },
  {
    id: 'fleet_commander',
    title: 'Fleet Hangar',
    description: 'Unlock 3 or more tactical airframes in your hangar.',
    xpReward: 800,
    iconCode: 'JET',
  },
  {
    id: 'three_star_pilot',
    title: 'Precision Pilot',
    description: 'Earn a 3-Star evaluation on 5 different campaign missions.',
    xpReward: 1000,
    iconCode: 'STAR',
  },
  {
    id: 'sky_dominator',
    title: 'Sky Dominator',
    description: 'Complete all 20 missions in the SKY DOMINANCE campaign.',
    xpReward: 2500,
    iconCode: 'CROWN',
  },
];
