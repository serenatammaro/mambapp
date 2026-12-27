// Scudo giusto per lo sport della squadra: calciatrice (calcio e predefinito), cestista, carte, biliardo
import { sportFamily } from '@/lib/sport';
import { Sport } from '@/lib/types';
import { BasketShield } from './BasketShield';
import { BilliardShield } from './BilliardShield';
import { BrandLogo } from './BrandLogo';
import { CardsShield } from './CardsShield';

export function SportShield({ sport, size = 120 }: { sport: Sport | null | undefined; size?: number }) {
  const family = sport ? sportFamily(sport) : 'calcio';
  if (family === 'carte') return <CardsShield size={size} />;
  if (family === 'biliardo') return <BilliardShield size={size} />;
  if (family === 'basket') return <BasketShield size={size} />;
  return <BrandLogo size={size} />;
}
