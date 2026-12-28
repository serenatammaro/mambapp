// Tipi che rispecchiano le tabelle in supabase/migrations/

export type MemberStatus = 'pending' | 'active';
export type Sport = 'calcio5' | 'calcio7' | 'calcio8' | 'calcio11' | 'basket5' | 'basket3' | 'carte' | 'briscola' | 'scopa' | 'scala40' | 'burraco'
  | 'biliardo' | 'pool' | 'birilli5' | 'goriziana' | 'carambola' | 'snooker';
export type Position =
  | 'portiere' | 'difensore' | 'centrocampista' | 'attaccante' | 'universale'
  | 'playmaker' | 'guardia' | 'ala' | 'ala_grande' | 'centro';
export type EventType = 'match' | 'training' | 'friendly' | 'retreat' | 'social';
export type AttendanceResponse = 'pending' | 'yes' | 'no';

export interface Profile {
  id: string;
  username: string;
  is_super_admin: boolean;
  avatar_url: string | null;
}

export interface Team {
  id: string;
  name: string;
  sport: Sport;
  invite_code: string;
  /** compare nella vetrina pubblica */
  is_public: boolean;
  /** piano della squadra: Gratuito, Pro o Fondatori (gratis per sempre) */
  plan: 'free' | 'base' | 'pro' | 'founder';
  colors: string[];
  logo_url: string | null;
  created_at: string;
}

export interface TeamMember {
  team_id: string;
  user_id: string;
  is_admin: boolean;
  is_mister: boolean;
  is_esattore: boolean;
  /** fa parte della rosa che gioca */
  is_player: boolean;
  /** la persona ha scelto di non comparire nella vetrina pubblica */
  hide_public?: boolean;
  status: MemberStatus;
  jersey_number: number | null;
  position: Position | null;
  joined_at: string;
  profile?: Pick<Profile, 'id' | 'username'> & { avatar_url?: string | null };
  team?: Team;
}

export interface FineRule {
  id: string;
  team_id: string;
  reason: string;
  amount: number;
}

export interface Fine {
  id: string;
  team_id: string;
  /** null se l'utente e' stato eliminato (multa pagata rimasta in cassa) */
  user_id: string | null;
  reason: string;
  amount: number;
  fine_date: string;
  paid: boolean;
  /** scadenza del pagamento (YYYY-MM-DD) */
  due_date: string;
  paid_at: string | null;
  /** parte della multa pagata con l'anticipo */
  prepaid_amount: number;
  created_at: string;
  profile?: Pick<Profile, 'username'>;
}

/** Credito di anticipo di una persona (risultato di fine_credits) */
/** Dati per pagare le multe all'esattore (uno per squadra) */
export interface FinePaymentInfo {
  team_id: string;
  paypal_me: string | null;
  revolut_me: string | null;
  iban: string | null;
  iban_holder: string | null;
  other_url: string | null;
  other_label: string | null;
}

/** "Ho pagato": pagamento dichiarato, da confermare dall'esattore */
export interface FinePaymentClaim {
  id: string;
  team_id: string;
  user_id: string;
  amount: number;
  method: string;
  note: string | null;
  status: 'pending' | 'confirmed' | 'rejected';
  /** quando dice di aver pagato */
  paid_on?: string | null;
  created_at: string;
  profile?: { username: string } | null;
}

export interface FineCredit {
  user_id: string;
  username: string;
  /** ancora da usare */
  credit: number;
  /** versato in tutto (meno le restituzioni) */
  advanced: number;
}

export interface TeamEvent {
  id: string;
  team_id: string;
  /** tipi dell'evento (uno o piu'); il primo e' il principale */
  types: EventType[];
  title: string;
  starts_at: string;
  /** fine (es. ritiro di piu' giorni) */
  ends_at: string | null;
  /** visibile nella vetrina pubblica (le partite lo sono sempre) */
  is_public: boolean;
  location: string | null;
  opponent: string | null;
  notes: string | null;
  /** risultato di partite e amichevoli: gol fatti / subiti (null = non inserito) */
  goals_for?: number | null;
  goals_against?: number | null;
  /** chi l'ha creato (null se l'account e' stato eliminato) */
  created_by: string | null;
}

export interface Attendance {
  event_id: string;
  user_id: string;
  response: AttendanceResponse;
  note: string | null;
  responded_at: string | null;
  /** presenza effettiva corretta da mister/admin (null = vale la risposta) */
  outcome?: AttendanceOutcome | null;
  outcome_note?: string | null;
  /** chi ha corretto la presenza */
  outcome_by?: string | null;
  outcome_at?: string | null;
  profile?: Pick<Profile, 'username'>;
}

/** Presenza effettiva: presente, assente, ritiro all'ultimo */
export type AttendanceOutcome = 'present' | 'absent' | 'withdrew';

export interface Announcement {
  id: string;
  team_id: string;
  created_by: string | null;
  title: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  profile?: Pick<Profile, 'username'> | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  team_id: string | null;
  type: 'fine' | 'announcement' | 'event' | 'membership' | 'support' | 'santa' | 'laundry';
  title: string;
  body: string;
  data: Record<string, string>;
  read_at: string | null;
  created_at: string;
}

export const SPORT_LABELS: Record<Sport, string> = {
  calcio5: 'Calcio a 5',
  calcio7: 'Calcio a 7',
  calcio8: 'Calcio a 8',
  calcio11: 'Calcio a 11',
  basket5: 'Basket',
  basket3: 'Basket 3x3',
  carte: 'Giochi di carte',
  briscola: 'Briscola',
  scopa: 'Scopa',
  scala40: 'Scala 40',
  burraco: 'Burraco',
  biliardo: 'Biliardo',
  pool: 'Pool',
  birilli5: 'Biliardo all’italiana',
  goriziana: 'Goriziana',
  carambola: 'Carambola',
  snooker: 'Snooker',
};

export const POSITION_LABELS: Record<Position, string> = {
  portiere: 'Portiere',
  difensore: 'Difensore',
  centrocampista: 'Centrocampista',
  attaccante: 'Attaccante',
  universale: 'Universale',
  playmaker: 'Playmaker',
  guardia: 'Guardia',
  ala: 'Ala',
  ala_grande: 'Ala grande',
  centro: 'Centro',
};

export const EVENT_LABELS: Record<EventType, string> = {
  match: 'Partita',
  training: 'Allenamento',
  friendly: 'Amichevole',
  retreat: 'Ritiro',
  social: 'Sociale',
};

export const EVENT_TYPES = Object.keys(EVENT_LABELS) as EventType[];

/** Gol segnati da una persona in una partita (event_goals) */
export interface EventGoal {
  event_id: string;
  user_id: string;
  goals: number;
}

/** Partite e amichevoli hanno risultato e marcatori */
export const isGame = (types: EventType[] | null | undefined) => !!types?.some((t) => t === 'match' || t === 'friendly');

/** Esito dal nostro punto di vista: V vinta, N pareggio, P persa */
export function gameOutcome(e: Pick<TeamEvent, 'goals_for' | 'goals_against'>): 'win' | 'draw' | 'loss' | null {
  if (e.goals_for == null || e.goals_against == null) return null;
  return e.goals_for > e.goals_against ? 'win' : e.goals_for < e.goals_against ? 'loss' : 'draw';
}

export const OUTCOME_COLORS = { win: '#2E7D32', draw: '#F9A825', loss: '#C62828' } as const;
export const GAME_OUTCOME_LABELS = { win: 'Vinta', draw: 'Pareggio', loss: 'Persa' } as const;

/** Es. "Amichevole · Sociale" */
export function eventTypesLabel(types: EventType[] | null | undefined): string {
  return (types?.length ? types : (['social'] as EventType[])).map((t) => EVENT_LABELS[t] ?? t).join(' · ');
}

/** Cosa puo' fare l'utente nella squadra corrente (il super admin puo' tutto) */
export interface Permissions {
  isAdmin: boolean;
  isMister: boolean;
  isEsattore: boolean;
  /** rosa e calendario: admin o mister */
  canManageTeam: boolean;
  /** convocazioni: solo mister */
  canConvoke: boolean;
  /** multe e tariffario: solo esattore */
  canManageFines: boolean;
}

export function permissionsFor(m: TeamMember | null, superAdmin = false): Permissions {
  const isAdmin = superAdmin || !!m?.is_admin;
  const isMister = superAdmin || !!m?.is_mister;
  const isEsattore = superAdmin || !!m?.is_esattore;
  return {
    isAdmin,
    isMister,
    isEsattore,
    canManageTeam: isAdmin || isMister,
    canConvoke: isMister,
    canManageFines: isEsattore,
  };
}

/** Etichette dei ruoli di un membro, es. ["Admin", "Mister"] */
export function roleLabels(
  m: Pick<TeamMember, 'is_admin' | 'is_mister' | 'is_esattore'> & { is_player?: boolean },
  options: { includePlayer?: boolean } = { includePlayer: true },
): string[] {
  return [
    options.includePlayer && m.is_player && 'Giocatore',
    m.is_admin && 'Admin',
    m.is_mister && 'Mister',
    m.is_esattore && 'Esattore',
  ].filter(Boolean) as string[];
}

/** Riepilogo della rosa: giocatori (ruolo Giocatore) e nomi dei mister, solo membri attivi */
export function squadSummary(members: Pick<TeamMember, 'status' | 'is_mister' | 'is_player' | 'profile'>[]) {
  const active = members.filter((m) => m.status === 'active');
  const misters = active.filter((m) => m.is_mister).map((m) => m.profile?.username ?? '?');
  return { players: active.filter((m) => m.is_player).length, misters };
}

/** Testo pronto da mostrare, es. "Rosa: 20 giocatori · Mister: Rossi" */
export function squadSummaryText(members: Pick<TeamMember, 'status' | 'is_mister' | 'is_player' | 'profile'>[]): string {
  const { players, misters } = squadSummary(members);
  const rosa = `Rosa: ${players} ${players === 1 ? 'giocatore' : 'giocatori'}`;
  if (!misters.length) return `${rosa} · Mister: da assegnare`;
  return `${rosa} · ${misters.length > 1 ? 'Mister' : 'Mister'}: ${misters.join(', ')}`;
}
