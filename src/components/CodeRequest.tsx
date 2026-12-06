// Richiesta del codice di creazione squadra al super admin, e consegna automatica del codice
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { formatDate } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Button, Field, Muted, showMessage } from './ui';

export interface MyCodeRequest {
  id: string;
  team_name: string;
  created_at: string;
  handled_at: string | null;
  code: string | null;
  codes: { used_at: string | null } | null;
}

/** Stato dell'ultima richiesta di codice dell'utente (ricaricato quando la schermata torna in primo piano) */
export function useMyCodeRequest() {
  const [request, setRequest] = useState<MyCodeRequest | null>(null);
  const reload = useCallback(async () => {
    const { data, error } = await supabase
      .from('team_creation_requests')
      .select('id, team_name, created_at, handled_at, code, codes:team_creation_codes(used_at)')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) console.log('[codice creazione] lettura richiesta non riuscita:', error.message);
    setRequest(data as unknown as MyCodeRequest | null);
  }, []);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const status: 'none' | 'pending' | 'received' | 'rejected' = !request
    ? 'none'
    : !request.handled_at
      ? 'pending'
      : request.code && !request.codes?.used_at
        ? 'received'
        : request.code
          ? 'none' // codice gia' usato: si puo' chiederne un altro
          : 'rejected';
  return { request, status, reload };
}

/** Modulo "Richiedi un codice": nome squadra (dal campo del modulo) + messaggio */
export function CodeRequestForm({
  teamName,
  request,
  status,
  onSent,
}: {
  teamName: string;
  request: MyCodeRequest | null;
  status: ReturnType<typeof useMyCodeRequest>['status'];
  onSent: () => void;
}) {
  const theme = useTheme();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    if (teamName.trim().length < 2) return showMessage('Scrivi il nome della squadra');
    setBusy(true);
    const { error } = await supabase.rpc('request_creation_code', { p_team_name: teamName.trim(), p_message: message.trim() || null });
    setBusy(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setMessage('');
    onSent();
    showMessage('Richiesta inviata', 'Riceverai una notifica con il codice, e lo troverai già inserito in “Ho già un codice”.');
  }

  return (
    <View>
      {status === 'pending' && request ? (
        <View style={{ marginBottom: 12, padding: 10, borderRadius: 10, backgroundColor: theme.primaryLight }}>
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Richiesta inviata</Text>
          <Muted>
            «{request.team_name}», il {formatDate(request.created_at)}. Riceverai una notifica con il codice. Puoi aggiornare nome o messaggio e
            reinviarla.
          </Muted>
        </View>
      ) : status === 'rejected' ? (
        <Muted style={{ marginBottom: 10 }}>La tua ultima richiesta non è stata accolta: puoi inviarne un’altra.</Muted>
      ) : (
        <Muted style={{ marginBottom: 10 }}>
          La richiesta arriva a chi gestisce MambApp. Quando il codice è pronto ricevi una notifica e lo trovi già inserito.
        </Muted>
      )}
      <Field
        label="Messaggio (facoltativo)"
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={300}
        placeholder="es. Siamo una squadra di calcio a 5 femminile"
      />
      <Button title={status === 'pending' ? 'Aggiorna richiesta' : 'Invia richiesta'} icon="send" onPress={send} loading={busy} />
    </View>
  );
}
