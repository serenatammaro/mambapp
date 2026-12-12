import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Share, Switch, Text, View } from 'react-native';
import { Button, Card, colors, confirmAction, Field, Muted, Screen, SectionTitle, Segmented, showMessage, styles } from '@/components/ui';
import { TeamColorPicker } from '@/components/TeamColors';
import { LogoField } from '@/components/TeamLogo';
import { pickLogo, removeTeamLogo, uploadTeamLogo } from '@/lib/logo';
import { useCurrentTeam, useTeam } from '@/hooks/useTeam';
import { PLAN_DESCRIPTIONS, PLAN_LABELS } from '@/lib/plans';
import { errorMessage, supabase } from '@/lib/supabase';
import { Sport, SPORT_LABELS } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';

const SPORT_OPTIONS = (Object.keys(SPORT_LABELS) as Sport[]).map((s) => ({ value: s, label: SPORT_LABELS[s].replace('Calcio ', '') }));

export default function TeamSettingsScreen() {
  const theme = useTheme();
  const { team, perms } = useCurrentTeam();
  const { reload } = useTeam();
  const [name, setName] = useState(team.name);
  const [sport, setSport] = useState<Sport>(team.sport);
  const [teamColors, setTeamColors] = useState<string[]>(team.colors ?? []);
  const [logoBusy, setLogoBusy] = useState(false);
  const [isPublic, setIsPublic] = useState(team.is_public);

  if (!perms.isAdmin) return <Muted style={{ padding: 20 }}>Solo gli amministratori possono modificare la squadra.</Muted>;

  async function togglePublic(value: boolean) {
    setIsPublic(value);
    const { error } = await supabase.from('teams').update({ is_public: value }).eq('id', team.id);
    if (error) {
      setIsPublic(!value);
      return showMessage('Errore', errorMessage(error));
    }
    await reload();
  }

  async function changeLogo() {
    try {
      const picked = await pickLogo();
      if (!picked) return;
      setLogoBusy(true);
      await uploadTeamLogo(team.id, picked);
      await reload();
    } catch (e) {
      showMessage('Logo non caricato', errorMessage(e));
    } finally {
      setLogoBusy(false);
    }
  }

  async function deleteLogo() {
    if (!(await confirmAction('Rimuovere il logo?', 'Al suo posto verranno mostrate le iniziali.', 'Rimuovi'))) return;
    try {
      await removeTeamLogo(team.id);
      await reload();
    } catch (e) {
      showMessage('Errore', errorMessage(e));
    }
  }

  async function save() {
    if (name.trim().length < 2) return showMessage('Nome non valido');
    const { error } = await supabase.from('teams').update({ name: name.trim(), sport, colors: teamColors }).eq('id', team.id);
    if (error) return showMessage('Errore', errorMessage(error));
    await reload();
    showMessage('Squadra aggiornata');
  }

  async function newCode() {
    if (!(await confirmAction('Nuovo codice invito', 'Il codice attuale smetterà di funzionare.', 'Genera'))) return;
    const { error } = await supabase.rpc('regenerate_invite_code', { p_team: team.id });
    if (error) return showMessage('Errore', errorMessage(error));
    await reload();
  }

  async function deleteTeam() {
    if (!(await confirmAction('Eliminare la squadra?', 'Verranno cancellati rosa, multe, eventi e comunicazioni. Operazione irreversibile.', 'Elimina'))) return;
    await supabase.storage.from('team-logos').remove([`${team.id}/logo.jpg`]);
    const { error } = await supabase.from('teams').delete().eq('id', team.id);
    if (error) return showMessage('Errore', errorMessage(error));
    await reload();
    router.replace('/');
  }

  return (
    <Screen>
      <Card style={{ backgroundColor: theme.primaryLight }}>
        <Muted>Codice invito</Muted>
        <Text style={[styles.title, { letterSpacing: 3, color: theme.primary, marginBottom: 8 }]} selectable>
          {team.invite_code}
        </Text>
        <Button
          title="Condividi codice"
          icon="share-social-outline"
          onPress={() => Share.share({ message: `Entra nella squadra ${team.name} su MambApp con il codice: ${team.invite_code}` })}
        />
        <Button title="Genera nuovo codice" variant="ghost" onPress={newCode} />
      </Card>

      <SectionTitle>Lavandaia</SectionTitle>
      <Card onPress={() => router.push('/laundry')}>
        <View style={styles.between}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Lavandaia</Text>
            <Muted>Estrazione a turno di chi lava le divise: giorni, esclusioni ed estrazione</Muted>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </View>
      </Card>

      <SectionTitle>Piano</SectionTitle>
      <Card>
        <Text style={styles.cardTitle}>{PLAN_LABELS[team.plan ?? 'free']}</Text>
        <Muted>{PLAN_DESCRIPTIONS[team.plan ?? 'free']}</Muted>
      </Card>

      <SectionTitle>Pagina pubblica</SectionTitle>
      <View style={[styles.card, styles.between]}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={styles.cardTitle}>Squadra visibile a tutti</Text>
          <Muted>
            Se attivo, chiunque (anche senza account) vede nome, logo, mister, rosa e gli eventi pubblici. Mai codice invito, multe o bacheca. Ogni persona può scegliere dal proprio Profilo di non comparire.
          </Muted>
        </View>
        <Switch value={isPublic} onValueChange={togglePublic} trackColor={{ true: theme.primary, false: colors.border }} thumbColor="#FFFFFF" />
      </View>

      <SectionTitle>Dati squadra</SectionTitle>
      <LogoField
        uri={team.logo_url}
        name={team.name}
        teamColors={team.colors ?? []}
        busy={logoBusy}
        onPick={changeLogo}
        onRemove={deleteLogo}
      />
      <Field label="Nome" value={name} onChangeText={setName} />
      <Muted style={{ marginBottom: 6 }}>Tipo di calcio</Muted>
      <Segmented options={SPORT_OPTIONS} value={sport} onChange={setSport} />
      <TeamColorPicker value={teamColors} onChange={setTeamColors} />
      <Button title="Salva" icon="save-outline" onPress={save} />

      <SectionTitle>Zona pericolosa</SectionTitle>
      <Button title="Elimina squadra" icon="trash-outline" variant="danger" onPress={deleteTeam} />
    </Screen>
  );
}
