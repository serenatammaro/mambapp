// Form riutilizzabili: crea squadra / entra con codice invito
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { errorMessage, supabase } from '@/lib/supabase';
import { Sport, SPORT_LABELS } from '@/lib/types';
import { CodeRequestForm, useMyCodeRequest } from './CodeRequest';
import { TeamColorPicker } from './TeamColors';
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

const SPORT_OPTIONS = (Object.keys(SPORT_LABELS) as Sport[]).map((s) => ({ value: s, label: SPORT_LABELS[s].replace('Calcio ', '') }));

export function CreateTeamForm({
  onDone,
  presetCode,
  presetName,
}: {
  onDone?: () => void;
  presetCode?: string | null;
  presetName?: string | null;
}) {
  const { reload, selectTeam } = useTeam();
  const { profile } = useAuth();
  const isSuperAdmin = !!profile?.is_super_admin;
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [creationCode, setCreationCode] = useState('');
  // "Ho già un codice" oppure "Richiedi un codice" (solo per chi non e' super admin)
  const { request, status, reload: reloadRequest } = useMyCodeRequest();
  const [chosenMode, setChosenMode] = useState<'have' | 'request' | null>(null);
  const mode = chosenMode ?? (presetCode ? 'have' : status === 'pending' ? 'request' : 'have');
  // codice ricevuto con la richiesta: gia' inserito (finche' non se ne scrive un altro)
  const effectiveCode = creationCode || presetCode || (status === 'received' && request?.code ? request.code : '');
  // nome della squadra scritto nella richiesta: gia' compilato finche' non lo si cambia
  const suggestedName =
    presetName ||
    (request && (status === 'received' || status === 'pending' || (presetCode && presetCode === request.code)) ? request.team_name : '');
  const teamName = nameEdited ? name : name || suggestedName;
  const [sport, setSport] = useState<Sport>('calcio5');
  const [teamColors, setTeamColors] = useState<string[]>([]);
  const [logo, setLogo] = useState<PreparedLogo | null>(null);
  const [loading, setLoading] = useState(false);

  async function chooseLogo() {
    try {
      const picked = await pickLogo();
      if (picked) setLogo(picked);
    } catch (e) {
      showMessage('Errore immagine', errorMessage(e));
    }
  }

  async function create() {
    if (!isSuperAdmin && effectiveCode.trim().length < 4) return showMessage('Inserisci il codice di creazione squadra');
    if (teamName.trim().length < 2) return showMessage('Inserisci il nome della squadra');
    setLoading(true);
    const { data, error } = await supabase.rpc('create_team', {
      p_name: teamName.trim(),
      p_sport: sport,
      p_colors: teamColors,
      p_creation_code: isSuperAdmin ? null : effectiveCode.trim(),
    });
    if (error) {
      setLoading(false);
      return showMessage('Errore', errorMessage(error));
    }
    if (logo) {
      try {
        await uploadTeamLogo(data as string, logo);
      } catch (e) {
        showMessage('Squadra creata, ma il logo non è stato caricato', `Riprova da Impostazioni squadra.\n${errorMessage(e)}`);
      }
    }
    setLoading(false);
    selectTeam(data as string);
    await reload();
    onDone?.();
  }

  return (
    <Card>
      <Text style={[styles.cardTitle, { marginBottom: 4 }]}>Crea una nuova squadra</Text>
      <Muted style={{ marginBottom: 12 }}>
        Diventerai l’amministratore della squadra.
        {isSuperAdmin ? '' : ' Per crearla serve un codice di creazione, che ricevi da chi gestisce MambApp.'}
      </Muted>
      {!isSuperAdmin && (
        <Segmented
          options={[
            { value: 'have', label: 'Ho già un codice' },
            { value: 'request', label: 'Richiedi un codice' },
          ]}
          value={mode}
          onChange={setChosenMode}
        />
      )}
      {!isSuperAdmin && mode === 'have' && (
        <>
          <Field
            label="Codice di creazione squadra"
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
      <Field
        label="Nome squadra"
        value={teamName}
        onChangeText={(v) => {
          setName(v);
          setNameEdited(true);
        }}
        placeholder="es. Real Mambo"
      />
      {!isSuperAdmin && mode === 'request' ? (
        <CodeRequestForm teamName={teamName} request={request} status={status} onSent={reloadRequest} />
      ) : (
        <>
      <View>
        <Muted style={{ marginBottom: 6 }}>Tipo di calcio</Muted>
        <Segmented options={SPORT_OPTIONS} value={sport} onChange={setSport} />
      </View>
      <TeamColorPicker value={teamColors} onChange={setTeamColors} />
      <LogoField
        uri={logo?.uri}
        name={teamName}
        teamColors={teamColors}
        onPick={chooseLogo}
        onRemove={() => setLogo(null)}
      />
      <Button title="Crea squadra" onPress={create} loading={loading} />
        </>
      )}
    </Card>
  );
}
