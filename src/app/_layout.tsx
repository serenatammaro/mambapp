import * as Notifications from 'expo-notifications';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { LogBox, Platform, Text, View } from 'react-native';
import { LaundryPopupHost } from '@/components/LaundryPopup';
import { colors, HeaderIcon, Loading, styles } from '@/components/ui';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { TeamProvider, useTeam } from '@/hooks/useTeam';
import { configureNotificationHandler, registerForPush } from '@/lib/notifications';
import { openLaundryDraw } from '@/lib/laundry';
import { watchForUpdates } from '@/lib/updates';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { ThemeProvider, useTheme } from '@/hooks/useTheme';

configureNotificationHandler();

// Avvisi noti e innocui di Expo Go su Android (le push richiedono la build di sviluppo)
LogBox.ignoreLogs(['expo-notifications']);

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

  usePushSetup(userId);

  const ready = !authLoading && !(session && teamLoading);
  const loggedIn = !!session;
  const hasTeam = loggedIn && !!current;
  useLanding(ready, loggedIn, hasTeam);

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
        <Stack.Screen name="join" options={{ title: 'Altra squadra', presentation: 'modal' }} />
        {/* il pannello esiste solo per il super admin: per gli altri la pagina non c'e' */}
        <Stack.Protected guard={!!profile?.is_super_admin}>
          <Stack.Screen name="superadmin" options={{ title: 'Super Admin' }} />
        </Stack.Protected>
        <Stack.Screen name="profile" options={{ title: 'Profilo' }} />
        <Stack.Screen name="account-email" options={{ title: 'Cambia email', presentation: 'modal' }} />
        <Stack.Screen name="stats" options={{ title: 'Statistiche presenze' }} />
        <Stack.Screen name="laundry" options={{ title: 'Lavandaia' }} />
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
function useLanding(ready: boolean, loggedIn: boolean, hasTeam: boolean) {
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
      } else if (!firstCheck || pathname === '/' || pathname === '/guide') {
        // dopo il login o all'apertura dell'app: elenco delle proprie squadre
        router.replace('/my-teams');
      }
    }, 0);
  }, [ready, loggedIn, hasTeam, pathname]);
}

/** Registra il token push e apre la schermata giusta quando si tocca una notifica */
function usePushSetup(userId: string | undefined) {
  // squadre sempre aggiornate per il listener (registrato una volta sola)
  const team = useTeam();
  const teamRef = useRef(team);
  useEffect(() => {
    teamRef.current = team;
  }, [team]);

  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    registerForPush(userId).then((reason) => {
      if (reason) console.log('[push]', reason);
    });
    const sub = Notifications.addNotificationResponseReceivedListener(async (response) => {
      const data = response.notification.request.content.data as Record<string, string>;
      // la notifica riguarda un'altra squadra: prima si passa a quella squadra
      const teamId = await teamOfPush(data);
      const { current, memberships, selectTeam } = teamRef.current;
      if (teamId && teamId !== current?.team_id && memberships.some((m) => m.team_id === teamId && m.status === 'active')) {
        selectTeam(teamId);
      }
      if (data?.request_id) router.push({ pathname: '/superadmin', params: { tab: 'codes' } });
      else if (data?.type === 'support' && data?.support_id && response.notification.request.content.title?.startsWith('Messaggio'))
        router.push({ pathname: '/superadmin', params: { tab: 'support' } });
      else if (data?.event_id) router.push({ pathname: '/event/[id]', params: { id: data.event_id } });
      else if (data?.type === 'santa') router.push('/secret-santa');
      else if (data?.type === 'laundry') {
        // invece di una pagina compare la lavatrice; se l'estrazione e' stata rifatta si va alla pagina
        if (!data.laundry_id || !(await openLaundryDraw(data.laundry_id, userId))) router.push('/laundry');
      } else if (data?.type === 'fine') router.push('/(tabs)/fines');
      else if (data?.type === 'announcement') router.push('/(tabs)/board');
      else router.push('/notifications');
    });
    return () => sub.remove();
  }, [userId]);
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
