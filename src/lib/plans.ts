// Piani delle squadre e controllo delle funzioni a pagamento (predisposizione).
// Piani: Gratuito < Base < Pro < Fondatori. Una funzione a pagamento indica il piano minimo.
// Funzioni a pagamento oggi: 'stats' (statistiche presenze, da Base in su; migrazione 031).
//
// Per rendere a pagamento una funzione in futuro:
//   1. nel database: insert into premium_features (feature, min_plan, description) values ('nome', 'base' o 'pro', 'Descrizione');
//   2. nell'app: const canUseStats = useFeature('stats');  e mostra/nascondi la funzione.
// Le squadre con piano "Fondatori" (es. Mambas) hanno sempre tutto, gratis.
import { useEffect, useState } from 'react';
import { useTeam } from '@/hooks/useTeam';
import { supabase } from './supabase';

export type Plan = 'free' | 'base' | 'pro' | 'founder';

/** Piani in ordine, dal gratuito ai Fondatori */
export const PLANS: Plan[] = ['free', 'base', 'pro', 'founder'];

export const PLAN_LABELS: Record<Plan, string> = {
  free: 'Gratuito',
  base: 'Base',
  pro: 'Pro',
  founder: 'Fondatori',
};

export const PLAN_DESCRIPTIONS: Record<Plan, string> = {
  free: 'Le funzioni essenziali, gratis.',
  base: 'Le funzioni essenziali più alcune funzioni extra, come le statistiche presenze.',
  pro: 'Tutte le funzioni extra, comprese le più avanzate.',
  founder: 'Tutte le funzioni, comprese quelle future, gratis per sempre.',
};

type PremiumMap = Record<string, Plan>;
let premiumCache: Promise<PremiumMap> | null = null;

/** Elenco delle funzioni a pagamento (caricato una volta per sessione) */
function loadPremiumFeatures(): Promise<PremiumMap> {
  premiumCache ??= Promise.resolve(supabase.from('premium_features').select('feature, min_plan')).then(({ data }) =>
    Object.fromEntries(((data as { feature: string; min_plan: Plan }[]) ?? []).map((f) => [f.feature, f.min_plan])),
  );
  return premiumCache;
}

/** Stessa regola della funzione team_has_feature nel database */
export function planAllows(plan: Plan | undefined, feature: string, premium: PremiumMap): boolean {
  if (plan === 'founder') return true;
  const minPlan = premium[feature];
  if (!minPlan) return true; // funzione gratuita per tutti
  return PLANS.indexOf(plan ?? 'free') >= PLANS.indexOf(minPlan);
}

/** La squadra corrente puo' usare questa funzione?
 *  Finche' l'elenco non e' caricato: si' solo per i Fondatori (meglio comparire un attimo dopo che mostrarla a chi non l'ha) */
export function useFeature(feature: string): boolean {
  const { current } = useTeam();
  const [premium, setPremium] = useState<PremiumMap | null>(null);
  useEffect(() => {
    let alive = true;
    loadPremiumFeatures().then((p) => alive && setPremium(p));
    return () => {
      alive = false;
    };
  }, []);
  if (!premium) return current?.team?.plan === 'founder';
  return planAllows(current?.team?.plan, feature, premium);
}
