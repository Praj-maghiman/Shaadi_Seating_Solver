import type { SimGuestRecord } from '../../simulation/simulationAdapter';
import type { VenueLayout } from '../../simulation/venueLayout';
import type { CharacterQuality, QualityPreset, ZoneLensMode } from '../../types';
import { GuestCharacter } from '../GuestCharacter';
import { RiggedGuest } from '../RiggedGuest';

interface PremiumGuestProps {
  record: SimGuestRecord;
  lod: 0 | 1;
  layout: VenueLayout;
  isSelected: boolean;
  zoneLens: ZoneLensMode;
  quality: QualityPreset;
  characterQuality: CharacterQuality;
  onSelect: (guestId: string) => void;
}

/**
 * Isolated V6 guest wrapper:
 * - In 'standard' mode or LOD 1: renders V5 GuestCharacter cleanly.
 * - In 'enhanced'/'auto' mode at LOD 0: uses RiggedGuest (Michelle.glb + AnimationMixer
 *   for moving/selected female guests, falling back to high-detail GuestCharacter).
 */
export function PremiumGuest({
  record,
  lod,
  layout,
  isSelected,
  zoneLens,
  quality,
  characterQuality,
  onSelect,
}: PremiumGuestProps) {
  const effectiveQuality: QualityPreset =
    lod === 0 && characterQuality !== 'standard' ? 'high' : quality;

  if (characterQuality === 'standard' || lod === 1) {
    return (
      <GuestCharacter
        record={record}
        layout={layout}
        isSelected={isSelected}
        zoneLens={zoneLens}
        quality={effectiveQuality}
        onSelect={onSelect}
      />
    );
  }

  return (
    <RiggedGuest
      record={record}
      layout={layout}
      isSelected={isSelected}
      zoneLens={zoneLens}
      quality={effectiveQuality}
      onSelect={onSelect}
    />
  );
}
