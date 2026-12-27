// Form riutilizzabili: crea squadra / entra con codice invito
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { errorMessage, supabase } from '@/lib/supabase';
import { isGameFamily, sportFamily } from '@/lib/sport';
import { Sport } from '@/lib/types';
import { CodeRequestForm, useMyCodeRequest } from './CodeRequest';
import { TeamColorPicker } from './TeamColors';
import { SportPicker } from '@/components/SportPicker';
import { LogoField } from './TeamLogo';
import { pickLogo, PreparedLogo, uploadTeamLogo } from '@/lib/logo';
import { Button, Card, Field, Muted, Segmented, showMessage, styles } from './ui';

export function JoinTeamForm({ onDone }: { onDone?: () => void }) {
  const { reload } = useTeam();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  async function join() {
    if (code.trim().length < 4) return showMessage('Inserisci il codice squadra');
    setLoading(true);
    const { error } = await supabase.rpc('join_team', { p_code: code });
    setLoading(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setCode('');
    await reload();
    showMessage('Richiesta inviata', "Un amministratore della squadra deve approvare l'ingresso.");
    onDone?.();
  }

  return (
    <Card>
      <Text style={[styles.cardTitle, { marginBottom: 4 }]}>Entra in una squadra</Text>
      <Muted style={{ marginBottom: 12 }}>Chiedi il codice invito al tuo amministratore.</Muted>
      <Field label="Codice squadra" value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="es. A1B2C3D4" />
      <Button title="Invia richiesta" onPress={join} loading={loading} />
    </Card>
  );
}

export function CreateTeamForm({
  onDone,
  presetCode,
  presetName,
  initialSport,
}: {
  onDone?: () => void;
  presetCode?: string | null;
  presetName?: string | null;
  /** sport o gioco già scelto (es. nella pagina di benvenuto) */
  initialSport?: Sport;
}) {
  const { reload, selectTeam } = useTeam();
  const { profile } = useAuth();
  const isSuperAdmin = !!profile?.is_super_admin;
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [creationCode, setCreationCode] = useState('');
  // il codice di creazione non serve più (fino a 5 squadre): resta per chi ne crea di più o ha un piano regalato
  const { request, status, reload: reloadRequest } = useMyCodeRequest();
  const [codeOpen, setCodeOpen] = useState(false);
  const showCode = !isSuperAdmin && (codeOpen || !!presetCode || status === 'received' || status === 'pending');
  const [chosenMode, setChosenMode] = useState<'have' | 'request' | null>(null);
  const mode = chosenMode ?? (presetCode ? 'have' : status === 'pending' ? 'request' : 'have');
  // codice ricevuto con la richiesta: gia' inserito (finche' non se ne scrive un altro)
  const effectiveCode = showCode ? creationCode || presetCode || (status === 'received' && request?.code ? request.code : '') : '';
  // nome della squadra scritto nella richiesta: gia' compilato finche' non lo si cambia
  const suggestedName =
    presetName ||
    (request && (status === 'received' || status === 'pending' || (presetCode && presetCode === request.code)) ? request.team_name : '');
  const teamName = nameEdited ? name : name || suggestedName;
  const [sport, setSport] = useState<Sport>(initialSport ?? 'calcio5');
  const [teamColors, setTeamColors] = useState<string[]>([]);
  const [logo, setLogo] = useState<PreparedLogo | null>(null);
  const [loading, setLoading] = useState(false);
  const isGroup = isGameFamily(sportFamily(sport));

  async function chooseLogo() {
    try {
      const picked = await pickLogo();
      if (picked) setLogo(picked);
    } catch (e) {
      showMessage('Errore immagine', errorMessage(e));
    }
  }

  async function create() {
    if (teamName.trim().length < 2) return showMessage(isGroup ? 'Inserisci il nome del gruppo' : 'Inserisci il nome della squadra');
    setLoading(true);
    const { data, error } = await supabase.rpc('create_team', {
      p_name: teamName.trim(),
      p_sport: sport,
      p_colors: teamColors,
      p_creation_code: isSuperAdmin || !effectiveCode.trim() ? null : effectiveCode.trim(),
    });
    if (error) {
      setLoading(false);
      // oltre le 5 squadre serve il codice: si apre la parte per inserirlo o richiederlo
      if (errorMessage(error).includes('5 squadre')) setCodeOpen(true);
      return showMessage('Non è stato possibile creare', errorMessage(error));
    }
    if (logo) {
      try {
        await uploadTeamLogo(data as string, logo);
      } catch (e) {
        showMessage('Creata, ma il logo non è stato caricato', `Riprova da Impostazioni squadra.\n${errorMessage(e)}`);
      }
    }
    setLoading(false);
    selectTeam(data as string);
    await reload();
    onDone?.();
  }

  return (
    <Card>
      <Text style={[styles.cardTitle, { marginBottom: 4 }]}>{isGroup ? 'Crea un nuovo gruppo' : 'Crea una nuova squadra'}</Text>
      <Muted style={{ marginBottom: 12 }}>Diventi l’amministratore e poi inviti le altre persone. È gratis.</Muted>
      {!initialSport && <SportPicker value={sport} onChange={setSport} />}
      <Field
        label={isGroup ? 'Nome del gruppo' : 'Nome squadra'}
        value={teamName}
        onChangeText={(v) => {
          setName(v);
          setNameEdited(true);
        }}
        placeholder={isGroup ? 'es. Briscola del giovedì' : 'es. Real Mambo'}
      />
      {initialSport && <SportPicker value={sport} onChange={setSport} />}
      {showCode && (
        <>
          <Segmented
            options={[
              { value: 'have', label: 'Ho già un codice' },
              { value: 'request', label: 'Richiedi un codice' },
            ]}
            value={mode}
            onChange={setChosenMode}
          />
          {mode === 'have' && (
            <>
              <Field
                label="Codice di creazione"
                value={effectiveCode}
                onChangeText={setCreationCode}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="es. SQ-4F7A2C9B"
              />
              {status === 'received' && !creationCode ? (
                <Muted style={{ marginTop: -8, marginBottom: 12 }}>✓ Codice ricevuto con la tua richiesta, già inserito.</Muted>
              ) : null}
            </>
          )}
        </>
      )}
      {showCode && mode === 'request' ? (
        <CodeRequestForm teamName={teamName} request={request} status={status} onSent={reloadRequest} />
      ) : (
        <>
          <TeamColorPicker value={teamColors} onChange={setTeamColors} />
          <LogoField uri={logo?.uri} name={teamName} teamColors={teamColors} onPick={chooseLogo} onRemove={() => setLogo(null)} />
          <Button title={isGroup ? 'Crea il gruppo' : 'Crea la squadra'} onPress={create} loading={loading} />
        </>
      )}
      {!isSuperAdmin && !showCode && (
        <Pressable onPress={() => setCodeOpen(true)} hitSlop={8} style={{ alignSelf: 'center', marginTop: 12 }} accessibilityRole="button">
          <Muted style={{ textDecorationLine: 'underline' }}>Hai un codice di creazione? (serve oltre le 5 squadre)</Muted>
        </Pressable>
      )}
    </Card>
  );
}
