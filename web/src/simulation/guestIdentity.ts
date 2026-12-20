import type { Guest } from '../types';

export type CharacterArchetype =
  | 'male_sherwani'
  | 'male_kurta'
  | 'male_suit'
  | 'female_saree'
  | 'female_lehenga'
  | 'female_anarkali'
  | 'elder_male'
  | 'elder_female';

export interface GuestAppearance {
  archetype: CharacterArchetype;
  gender: 'male' | 'female';
  skinColor: string;
  primaryColor: string;
  accentColor: string;
  hairColor: string;
  hasTurban: boolean;
  hasDupatta: boolean;
  hasGlasses: boolean;
  heightScale: number;
  idlePhaseOffset: number;
}

const SKIN_TONES = ['#D8A07A', '#C68863', '#B47451', '#E2B28E', '#9C6142'];

const MALE_FABRICS = [
  { primary: '#F5E6D3', accent: '#C8A45C' }, // Ivory & Gold Sherwani
  { primary: '#780C28', accent: '#E4C580' }, // Royal Maroon & Gold
  { primary: '#1F3A52', accent: '#C8A45C' }, // Midnight Navy & Gold
  { primary: '#2D4F3E', accent: '#D8B76A' }, // Emerald & Gold
  { primary: '#3B2F2F', accent: '#B89B5E' }, // Charcoal Suit
  { primary: '#B45309', accent: '#FDE68A' }, // Saffron Kurta
];

const FEMALE_FABRICS = [
  { primary: '#9B1136', accent: '#E8C56E' }, // Crimson Saree
  { primary: '#0F6B5B', accent: '#E4C580' }, // Peacock Emerald
  { primary: '#D97706', accent: '#FFF3C4' }, // Marigold Lehenga
  { primary: '#7C2D50', accent: '#F3D285' }, // Magenta Silk
  { primary: '#1E40AF', accent: '#E8C56E' }, // Royal Cobalt
  { primary: '#B91C1C', accent: '#FDE68A' }, // Bridal Red
];

const ELDER_FABRICS = [
  { primary: '#EFE4D4', accent: '#B89758' },
  { primary: '#D6C7B2', accent: '#780C28' },
  { primary: '#2F5D50', accent: '#D4B46A' },
  { primary: '#8A3B4C', accent: '#E2C67E' },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic decorative appearance derived strictly from guest_id + backend elder flag.
 * Never alters solver behavior and never infers real personal attributes from guest names.
 */
export function getGuestAppearance(guest: Guest): GuestAppearance {
  const h = hashString(guest.guest_id);
  const isFemale = (h & 1) === 1;
  const skinColor = SKIN_TONES[(h >>> 2) % SKIN_TONES.length];
  const idlePhaseOffset = ((h >>> 5) % 628) / 100; // 0..6.28 rad

  if (guest.is_elder) {
    const fab = ELDER_FABRICS[(h >>> 8) % ELDER_FABRICS.length];
    return {
      archetype: isFemale ? 'elder_female' : 'elder_male',
      gender: isFemale ? 'female' : 'male',
      skinColor,
      primaryColor: fab.primary,
      accentColor: fab.accent,
      hairColor: (h >>> 12) % 3 === 0 ? '#D4D4D8' : '#E5E7EB',
      hasTurban: !isFemale && (h >>> 14) % 4 === 0,
      hasDupatta: isFemale,
      hasGlasses: (h >>> 16) % 2 === 0,
      heightScale: isFemale ? 0.94 : 0.98,
      idlePhaseOffset,
    };
  }

  if (isFemale) {
    const fab = FEMALE_FABRICS[(h >>> 8) % FEMALE_FABRICS.length];
    const styles: CharacterArchetype[] = ['female_saree', 'female_lehenga', 'female_anarkali'];
    return {
      archetype: styles[(h >>> 11) % styles.length],
      gender: 'female',
      skinColor,
      primaryColor: fab.primary,
      accentColor: fab.accent,
      hairColor: '#1E1614',
      hasTurban: false,
      hasDupatta: true,
      hasGlasses: false,
      heightScale: 0.95 + ((h >>> 15) % 5) * 0.015,
      idlePhaseOffset,
    };
  }

  const fab = MALE_FABRICS[(h >>> 8) % MALE_FABRICS.length];
  const styles: CharacterArchetype[] = ['male_sherwani', 'male_kurta', 'male_suit'];
  const archetype = styles[(h >>> 11) % styles.length];
  return {
    archetype,
    gender: 'male',
    skinColor,
    primaryColor: fab.primary,
    accentColor: fab.accent,
    hairColor: '#1C1412',
    hasTurban: archetype === 'male_sherwani' && (h >>> 14) % 3 === 0,
    hasDupatta: archetype === 'male_sherwani',
    hasGlasses: (h >>> 16) % 5 === 0,
    heightScale: 1.0 + ((h >>> 15) % 5) * 0.018,
    idlePhaseOffset,
  };
}
