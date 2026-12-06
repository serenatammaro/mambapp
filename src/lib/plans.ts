// Piani delle squadre e controllo delle funzioni a pagamento (predisposizione).
// Oggi nessuna funzione e' a pagamento: l'elenco "premium_features" nel database e' vuoto.
//
// Per rendere a pagamento una funzione in futuro:
//   1. nel database: insert into premium_features (feature, min_plan, description) values ('stats', 'pro', 'Statistiche');
//   2. nell'app: const canUseStats = useFeature('stats');  e mostra/nascondi la funzione.
// Le squadre con piano "Fondatori" (es. Mambas) hanno sempre tutto, gratis.
import { useEffect, useState } from 'react';
import { useTeam } from '@/hooks/useTeam';
import { supabase } from './supabase';

export type Plan = 'free' | 'pro' | 'founder';

export const PLAN_LABELS: Record<Plan, string> = {
  free: 'Gratuito',
  pro: 'Pro',
  founder: 'Fondatori',
};

export const PLAN_DESCRIPTIONS: Record<Plan, string> = {
  free: 'Tutte le funzioni base, gratis.',
  pro: 'Funzioni base più le funzioni avanzate (quando saranno disponibili).',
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
  return plan === 'pro' && minPlan === 'pro';
}

/** La squadra corrente puo' usare questa funzione? (true finche' non si sa, per non far "lampeggiare" l'interfaccia) */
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
  if (!premium) return true;
  return planAllows(current?.team?.plan, feature, premium);
}
