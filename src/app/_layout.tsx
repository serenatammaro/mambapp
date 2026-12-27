import * as Notifications from 'expo-notifications';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { LogBox, Platform, Text, View } from 'react-native';
import { LaundryPopupHost } from '@/components/LaundryPopup';
import { colors, HeaderIcon, Loading, styles } from '@/components/ui';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { TeamProvider, useTeam } from '@/hooks/useTeam';
import { configureNotificationHandler, registerForPush } from '@/lib/notifications';
import { Snowfall, SnowPile } from '@/components/Snowfall';
import { openLaundryDraw } from '@/lib/laundry';
import { isWinterSeason } from '@/lib/santa';
import { storage } from '@/lib/storage';
import { postponeAutoReload, watchForUpdates } from '@/lib/updates';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { ThemeProvider, useTheme } from '@/hooks/useTheme';

configureNotificationHandler();

// Avvisi noti e innocui di Expo Go su Android (le push richiedono la build di sviluppo)
LogBox.ignoreLogs(['expo-notifications']);

const TAB_PATHS = ['/', '/calendar', '/fines', '/roster', '/board'];

export default function RootLayout() {
  // aggiornamenti dell'app installata: propone il riavvio quando una nuova versione e' pronta
  useEffect(() => watchForUpdates(), []);
  if (!isSupabaseConfigured) return <MissingConfig />;
  return (
    <AuthProvider>
      <TeamProvider>
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </TeamProvider>
    </AuthProvider>
  );
}

/** Pagine di partenza: non serve la freccia verso la Home */
const NO_BACK_TO_HOME = new Set(['(tabs)', '(auth)', 'my-teams', 'onboarding']);

function RootNavigator() {
  const theme = useTheme();
  const { session, profile, loading: authLoading } = useAuth();
  const { current, loading: teamLoading } = useTeam();
  const userId = session?.user.id;

  const ready = !authLoading && !(session && teamLoading);
  const loggedIn = !!session;
  const hasTeam = loggedIn && !!current;
  const pushPending = usePushSetup(userId, ready);
  // nelle schede con la barra in basso il mucchietto di neve lo mette il layout delle schede, sopra la barra
  const inTabs = TAB_PATHS.includes(usePathname());
  useLanding(ready, loggedIn, hasTeam, pushPending);

  if (!ready) return <Loading />;

  return (
    <>
    <StatusBar style={theme.onPrimary === '#FFFFFF' ? 'light' : 'dark'} />
    <Stack
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: theme.primary },
        headerTintColor: theme.onPrimary,
        headerTitleStyle: { color: theme.onPrimary },
        contentStyle: { backgroundColor: colors.background },
        headerBackButtonDisplayMode: 'minimal',
        // pagina aperta direttamente o ricaricata (soprattutto sul web): non c'e' una pagina precedente,
        // quindi niente freccia "indietro". Ne mettiamo una che porta alla Home.
        // (sul telefono c'e' sempre la freccia di sistema: serve solo sul web)
        ...(Platform.OS === 'web' && !NO_BACK_TO_HOME.has(route.name)
          ? {
              headerLeft: ({ canGoBack }: { canGoBack?: boolean }) => (
                <HeaderIcon name="arrow-back" onPress={() => (canGoBack ? router.back() : router.replace('/'))} />
              ),
            }
          : null),
      })}
    >
      <Stack.Protected guard={!loggedIn}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={loggedIn && !hasTeam}>
        <Stack.Screen name="onboarding" options={{ title: 'La tua squadra' }} />
      </Stack.Protected>

      <Stack.Protected guard={hasTeam}>
        <Stack.Screen name="my-teams" options={{ title: 'Le tue squadre' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="event/new" options={{ title: 'Nuovo evento', presentation: 'modal' }} />
        <Stack.Screen name="event/[id]" options={{ title: 'Evento' }} />
        <Stack.Screen name="fine/new" options={{ title: 'Nuova multa', presentation: 'modal' }} />
        <Stack.Screen name="fine/rules" options={{ title: 'Tariffario multe' }} />
        <Stack.Screen name="fine/advance" options={{ title: 'Anticipo multe', presentation: 'modal' }} />
        <Stack.Screen name="fine/pay" options={{ title: 'Paga le multe', presentation: 'modal' }} />
        <Stack.Screen name="fine/payment-settings" options={{ title: 'Dati per i pagamenti', presentation: 'modal' }} />
        <Stack.Screen name="announcement/new" options={{ title: 'Scrivi alla squadra', presentation: 'modal' }} />
        <Stack.Screen name="member/[id]" options={{ title: 'Giocatore' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifiche' }} />
        <Stack.Screen name="team-settings" options={{ title: 'Impostazioni squadra' }} />
        <Stack.Screen name="secret-santa/index" options={{ title: 'Secret Santa' }} />
        <Stack.Screen name="secret-santa/manage" options={{ title: 'Babbo Natale' }} />
        <Stack.Screen name="secret-santa/past" options={{ title: 'Secret Santa' }} />
        <Stack.Screen name="join" options={{ title: 'Altra squadra', presentation: 'modal' }} />
        {/* il pannello esiste solo per il super admin: per gli altri la pagina non c'e' */}
        <Stack.Protected guard={!!profile?.is_super_admin}>
          <Stack.Screen name="superadmin" options={{ title: 'Super Admin' }} />
        </Stack.Protected>
        <Stack.Screen name="profile" options={{ title: 'Profilo' }} />
        <Stack.Screen name="account-email" options={{ title: 'Cambia email', presentation: 'modal' }} />
        <Stack.Screen name="stats" options={{ title: 'Statistiche' }} />
        <Stack.Screen name="laundry" options={{ title: 'Lavandaia' }} />
        <Stack.Screen name="cards" options={{ title: 'Classifiche' }} />
      </Stack.Protected>
      {/* guida pubblica: disponibile con e senza account */}
      <Stack.Screen name="guide" options={{ title: 'Come funziona' }} />
      {/* vetrina pubblica: disponibile con e senza account */}
      <Stack.Screen name="teams/index" options={{ title: 'Le squadre' }} />
      <Stack.Screen name="teams/[id]" options={{ title: 'Squadra' }} />
      <Stack.Screen name="android" options={{ title: 'Scarica per Android' }} />
      {/* pagine pubbliche richieste dagli store */}
      <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
      <Stack.Screen name="delete-account" options={{ title: 'Eliminare l’account' }} />
    </Stack>
    {/* neve in tutta l'app dal 1° dicembre al 6 gennaio (non intercetta i tocchi) */}
    {isWinterSeason() && <Snowfall count={18} />}
    {isWinterSeason() && !inTabs && <SnowPile />}
    {/* la "lavatrice" della lavandaia: si apre sopra qualsiasi pagina */}
    {hasTeam && <LaundryPopupHost />}
    </>
  );
}

/**
 * Dopo l'accesso (e all'apertura dell'app) si arriva su "Le tue squadre", da cui si sceglie la squadra;
 * chi non ha ancora una squadra arriva su "La tua squadra". Appena creata la prima squadra si entra direttamente.
 * La guida "Come funziona" non si apre da sola: e' linkata in "La tua squadra" e nella Home.
 */
function useLanding(ready: boolean, loggedIn: boolean, hasTeam: boolean, pushPending: boolean) {
  const pathname = usePathname();
  const previous = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    const state = !loggedIn ? 'out' : hasTeam ? 'team' : 'no-team';
    if (previous.current === state) return;
    const firstCheck = previous.current === null;
    const wasNoTeam = previous.current === 'no-team';
    previous.current = state;
    if (state === 'out') return;

    setTimeout(() => {
      if (state === 'no-team') {
        if (!firstCheck || pathname === '/guide') router.replace('/onboarding');
      } else if (wasNoTeam) {
        // prima squadra appena creata o approvata: si entra subito
        router.replace('/');
      } else if (firstCheck && pushPending) {
        // app aperta toccando una notifica: ci pensa usePushSetup a portare alla pagina giusta
      } else if (!firstCheck || pathname === '/' || pathname === '/guide') {
        // dopo il login o all'apertura dell'app: elenco delle proprie squadre
        router.replace('/my-teams');
      }
    }, 0);
  }, [ready, loggedIn, hasTeam, pathname, pushPending]);
}

// notifiche gia' aperte (la stessa notifica non va riaperta a ogni avvio dell'app)
const handledPushes = new Set<string>();
const LAST_PUSH_KEY = 'mambapp.lastPushOpened';

/**
 * Registra il token push e apre la schermata giusta quando si tocca una notifica.
 * Funziona anche quando l'app era chiusa e viene aperta dalla notifica: si aspetta che squadre e
 * pagine siano pronte, si passa alla squadra della notifica e si apre la pagina (es. la convocazione).
 * Restituisce true mentre c'e' una notifica da aprire.
 */
function usePushSetup(userId: string | undefined, ready: boolean) {
  // squadre sempre aggiornate (la notifica si apre dopo, quando sono caricate)
  const team = useTeam();
  const teamRef = useRef(team);
  useEffect(() => {
    teamRef.current = team;
  }, [team]);
  const [pending, setPending] = useState<Notifications.NotificationResponse | null>(null);

  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    registerForPush(userId).then((reason) => {
      if (reason) console.log('[push]', reason);
    });
    const take = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (handledPushes.has(id) || storage.getItem(LAST_PUSH_KEY) === id) return;
      handledPushes.add(id);
      // niente riavvio automatico per un aggiornamento mentre si apre la pagina della notifica
      postponeAutoReload();
      setPending(response);
    };
    // app aperta (da chiusa) toccando la notifica
    Notifications.getLastNotificationResponseAsync().then(take).catch(() => {});
    // app gia' aperta o in background
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  }, [userId]);

  useEffect(() => {
    if (!pending || !ready || !userId) return;
    // dopo il primo giro di navigazione (useLanding), cosi' la pagina della notifica resta in cima
    const timer = setTimeout(async () => {
      setPending(null);
      const data = pending.notification.request.content.data as Record<string, string>;
      // la notifica riguarda un'altra squadra: prima si passa a quella squadra
      const teamId = await teamOfPush(data);
      const { current, memberships, selectTeam } = teamRef.current;
      if (teamId && teamId !== current?.team_id && memberships.some((m) => m.team_id === teamId && m.status === 'active')) {
        selectTeam(teamId);
      }
      // notifica di una squadra: si entra nella squadra (non si resta su "Le tue squadre"),
      // poi si apre la pagina giusta sopra la Home
      if (teamId) router.navigate('/');
      if (data?.request_id) router.push({ pathname: '/superadmin', params: { tab: 'codes' } });
      else if (data?.type === 'support' && data?.support_id && pending.notification.request.content.title?.startsWith('Messaggio'))
        router.push({ pathname: '/superadmin', params: { tab: 'support' } });
      else if (data?.event_id) router.push({ pathname: '/event/[id]', params: { id: data.event_id } });
      else if (data?.type === 'santa') router.push('/secret-santa');
      else if (data?.type === 'laundry') {
        // si apre la pagina della lavandaia e, sopra, la lavatrice con l'estrazione
        router.push('/laundry');
        if (data.laundry_id) await openLaundryDraw(data.laundry_id, userId);
      } else if (data?.type === 'fine') router.push('/(tabs)/fines');
      else if (data?.type === 'announcement') router.push('/(tabs)/board');
      else router.push('/notifications');
      // notifica aperta: non va riaperta ai prossimi avvii (lo si segna solo ora, cosi' se l'app
      // si chiude a meta' la notifica si riapre al prossimo avvio)
      storage.setItem(LAST_PUSH_KEY, pending.notification.request.identifier);
      try {
        await Notifications.clearLastNotificationResponseAsync();
      } catch {
        // versioni vecchie dell'app: non serve
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [pending, ready, userId]);

  return !!pending;
}

/** Squadra a cui si riferisce una notifica push (dai dati che contiene) */
async function teamOfPush(data: Record<string, string> | undefined): Promise<string | null> {
  if (!data) return null;
  if (data.team_id) return data.team_id;
  const lookup = async (table: string, id: string) => {
    const { data: row } = await supabase.from(table).select('team_id').eq('id', id).maybeSingle();
    return (row as { team_id: string } | null)?.team_id ?? null;
  };
  if (data.santa_id) return lookup('secret_santas', data.santa_id);
  if (data.event_id) return lookup('events', data.event_id);
  if (data.fine_id) return lookup('fines', data.fine_id);
  if (data.announcement_id) return lookup('announcements', data.announcement_id);
  return null;
}

function MissingConfig() {
  return (
    <View style={[styles.loading, { padding: 24 }]}>
      <Text style={styles.title}>Configurazione mancante</Text>
      <Text style={styles.muted}>
        Crea il file .env.local con EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (vedi
        .env.example), poi riavvia con: npx expo start --clear
      </Text>
    </View>
  );
}
