import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Button, Card, colors, confirmAction, Empty, Field, Loading, Muted, Screen, showMessage, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { formatDateTime } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Announcement } from '@/lib/types';

type Period = 'all' | 'week' | 'month' | 'custom';

/** Reazioni disponibili ai messaggi della bacheca (le stesse della migrazione 026) */
const EMOJIS = ['👍', '❤️', '😂', '❌'] as const;
interface Reaction {
  announcement_id: string;
  user_id: string;
  emoji: string;
  profile?: { username: string } | null;
}

/** minuscole e senza accenti, per cercare "perche" e trovare "perché" */
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysAgo = (n: number) => {
  const d = startOfDay(new Date());
  d.setDate(d.getDate() - n);
  return d;
};

export default function BoardScreen() {
  const theme = useTheme();
  const { team, membership, perms } = useCurrentTeam();
  // filtri
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const [author, setAuthor] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState(() => daysAgo(30));
  const [to, setTo] = useState(() => startOfDay(new Date()));

  const { data, loading, refreshing, reload } = useData(
    async () =>
      unwrap(
        await supabase
          .from('announcements')
          .select('*, profile:profiles!announcements_created_by_fkey(username)')
          .eq('team_id', team.id)
          .order('created_at', { ascending: false })
          .limit(500),
      ) as Announcement[],
    [team.id],
  );

  // reazioni: caricate a parte; al tocco si aggiornano subito (in attesa della conferma del server)
  const { data: fetchedReactions, reload: reloadReactions } = useData(async () => {
    const { data: rows } = await supabase
      .from('announcement_reactions')
      .select('announcement_id, user_id, emoji, announcement:announcements!inner(team_id)')
      .eq('announcement.team_id', team.id);
    // se la tabella delle reazioni non c'e', la bacheca funziona senza reazioni
    const list = (rows as unknown as Reaction[] | null) ?? [];
    // nomi di chi ha reagito (per il tocco lungo)
    const ids = [...new Set(list.map((r) => r.user_id))];
    const { data: people } = ids.length ? await supabase.from('profiles').select('id, username').in('id', ids) : { data: [] };
    const names = new Map(((people as { id: string; username: string }[] | null) ?? []).map((p) => [p.id, p.username]));
    return list.map(({ announcement_id, user_id, emoji }) => ({
      announcement_id,
      user_id,
      emoji,
      profile: names.has(user_id) ? { username: names.get(user_id)! } : null,
    }));
  }, [team.id, data]);
  // reazione scelta ma non ancora confermata dal server: messaggio -> emoji (null = tolta)
  const [pending, setPending] = useState<Record<string, string | null>>({});
  const me = membership.user_id;
  const reactions: Reaction[] = [
    ...(fetchedReactions ?? []).filter((r) => !(r.user_id === me && r.announcement_id in pending)),
    ...Object.entries(pending)
      .filter(([, emoji]) => emoji)
      .map(([announcement_id, emoji]) => ({ announcement_id, user_id: me, emoji: emoji as string })),
  ];

  // una reazione a persona: toccare la propria la toglie, toccarne un'altra la cambia
  async function toggleReaction(announcementId: string, emoji: string) {
    const current = reactions.find((r) => r.announcement_id === announcementId && r.user_id === me)?.emoji ?? null;
    const next = current === emoji ? null : emoji;
    setPending((p) => ({ ...p, [announcementId]: next }));
    const table = supabase.from('announcement_reactions');
    const { error } = !next
      ? await table.delete().eq('announcement_id', announcementId).eq('user_id', me)
      : current
        ? await table.update({ emoji: next, created_at: new Date().toISOString() }).eq('announcement_id', announcementId).eq('user_id', me)
        : await table.insert({ announcement_id: announcementId, user_id: me, emoji: next });
    await reloadReactions();
    setPending((p) => {
      const rest = { ...p };
      delete rest[announcementId];
      return rest;
    });
    if (error) showMessage('Reazione non salvata', errorMessage(error));
  }

  const all = data ?? [];
  // autori presenti in bacheca, in ordine alfabetico
  const authors = [...new Map(all.map((a) => [a.created_by ?? 'squadra', a.profile?.username ?? 'Squadra'])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], 'it', { sensitivity: 'base' }),
  );
  const words = plain(query).split(/\s+/).filter(Boolean);
  const range: [Date, Date] | null =
    period === 'week'
      ? [daysAgo(7), new Date(8.64e15)]
      : period === 'month'
        ? [daysAgo(30), new Date(8.64e15)]
        : period === 'custom'
          ? [startOfDay(from), new Date(startOfDay(to).getTime() + 86400000)]
          : null;
  const visible = all.filter((a) => {
    if (author && (a.created_by ?? 'squadra') !== author) return false;
    if (range) {
      const t = new Date(a.created_at);
      if (t < range[0] || t >= range[1]) return false;
    }
    if (words.length) {
      const text = plain(`${a.title} ${a.body} ${a.profile?.username ?? ''}`);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
  const activeFilters = (words.length ? 1 : 0) + (author ? 1 : 0) + (period !== 'all' ? 1 : 0);

  function resetFilters() {
    setQuery('');
    setAuthor(null);
    setPeriod('all');
  }

  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={{
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: theme.primary,
        backgroundColor: on ? theme.primary : colors.card,
      }}
    >
      <Text style={{ color: on ? theme.onPrimary : theme.primary, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Button title="Scrivi alla squadra" icon="create-outline" onPress={() => router.push('/announcement/new')} />

      {/* ricerca sempre visibile, gli altri filtri a scomparsa */}
      <View style={[styles.row, { gap: 8, marginTop: 4, marginBottom: 10 }]}>
        <View style={[styles.input, styles.row, { flex: 1, paddingVertical: 0, marginBottom: 0 }]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Cerca nei messaggi"
            placeholderTextColor={colors.muted}
            style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 8, color: colors.text, fontSize: 15 }}
            autoCorrect={false}
            returnKeyType="search"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => setShowFilters(!showFilters)}
          accessibilityLabel="Filtri"
          style={[
            styles.row,
            {
              gap: 4,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 10,
              borderWidth: 1.5,
              borderColor: theme.primary,
              backgroundColor: author || period !== 'all' ? theme.primary : colors.card,
            },
          ]}
        >
          <Ionicons name="options-outline" size={18} color={author || period !== 'all' ? theme.onPrimary : theme.primary} />
          <Text style={{ color: author || period !== 'all' ? theme.onPrimary : theme.primary, fontWeight: '600' }}>Filtri</Text>
        </Pressable>
      </View>

      {showFilters && (
        <Card>
          <Text style={[styles.label, { marginBottom: 6 }]}>Autore</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0, marginBottom: 12 }}>
            {[chip('tutti', 'Tutti', author === null, () => setAuthor(null)), ...authors.map(([id, name]) => chip(id, name, author === id, () => setAuthor(id)))]}
          </ScrollView>
          <Text style={[styles.label, { marginBottom: 6 }]}>Periodo</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: period === 'custom' ? 10 : 0 }}>
            {chip('all', 'Sempre', period === 'all', () => setPeriod('all'))}
            {chip('week', 'Ultima settimana', period === 'week', () => setPeriod('week'))}
            {chip('month', 'Ultimo mese', period === 'month', () => setPeriod('month'))}
            {chip('custom', 'Scegli date', period === 'custom', () => setPeriod('custom'))}
          </View>
          {period === 'custom' && (
            <View style={[styles.row, { gap: 10 }]}>
              <View style={{ flex: 1 }}>
                <DateTimeField label="Dal" value={from} onChange={setFrom} mode="date" />
              </View>
              <View style={{ flex: 1 }}>
                <DateTimeField label="Al" value={to} onChange={setTo} mode="date" />
              </View>
            </View>
          )}
        </Card>
      )}

      {activeFilters > 0 && !loading && (
        <View style={[styles.between, { marginBottom: 8 }]}>
          <Muted>
            {visible.length === 1 ? '1 messaggio trovato' : `${visible.length} messaggi trovati`}
          </Muted>
          <Button small title="Azzera filtri" variant="ghost" onPress={resetFilters} />
        </View>
      )}

      {loading ? (
        <Loading />
      ) : !all.length ? (
        <Empty text="Nessuna comunicazione" icon="megaphone-outline" />
      ) : !visible.length ? (
        <Empty text="Nessun messaggio con questi filtri" icon="search-outline" />
      ) : (
        visible.map((a) => (
          <AnnouncementCard
            key={a.id}
            announcement={a}
            isAuthor={a.created_by === membership.user_id}
            canDelete={perms.isAdmin || a.created_by === membership.user_id}
            onChanged={reload}
            reactions={reactions.filter((r) => r.announcement_id === a.id)}
            myId={membership.user_id}
            onReact={(emoji) => toggleReaction(a.id, emoji)}
          />
        ))
      )}
    </Screen>
  );
}

/** Un messaggio della bacheca: l'autore puo' modificarlo, autore e admin eliminarlo */
function AnnouncementCard({
  announcement: a,
  isAuthor,
  canDelete,
  onChanged,
  reactions,
  myId,
  onReact,
}: {
  announcement: Announcement;
  isAuthor: boolean;
  canDelete: boolean;
  onChanged: () => void;
  reactions: Reaction[];
  myId: string;
  onReact: (emoji: string) => void;
}) {
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(a.title);
  const [body, setBody] = useState(a.body);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (title.trim().length < 2) return showMessage('Inserisci un titolo');
    if (!body.trim()) return showMessage('Scrivi il messaggio');
    setSaving(true);
    const { error } = await supabase.from('announcements').update({ title: title.trim(), body: body.trim() }).eq('id', a.id);
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setEditing(false);
    onChanged();
  }

  function cancel() {
    setTitle(a.title);
    setBody(a.body);
    setEditing(false);
  }

  async function remove() {
    if (!(await confirmAction('Eliminare la comunicazione?', a.title, 'Elimina'))) return;
    const { error } = await supabase.from('announcements').delete().eq('id', a.id);
    if (error) return showMessage('Errore', errorMessage(error));
    onChanged();
  }

  if (editing) {
    return (
      <Card>
        <Field label="Titolo" value={title} onChangeText={setTitle} maxLength={100} />
        <Field label="Messaggio" value={body} onChangeText={setBody} multiline maxLength={2000} />
        <View style={[styles.row, { gap: 8 }]}>
          <Button small title="Salva" icon="checkmark" onPress={save} loading={saving} />
          <Button small title="Annulla" variant="ghost" onPress={cancel} />
        </View>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={styles.cardTitle}>{a.title}</Text>
      <Text style={{ marginTop: 6, color: colors.text, fontSize: 15, lineHeight: 21 }} selectable>
        {a.body}
      </Text>
      <Muted style={{ marginTop: 8, fontSize: 12 }}>
        {a.profile?.username ?? 'Squadra'} · {formatDateTime(a.created_at)}
        {a.edited_at ? ' · modificato' : ''}
      </Muted>
      {/* reazioni (una a testa): tocco = scegli/cambia/togli, tocco lungo = chi ha reagito */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        {EMOJIS.map((emoji) => {
          const who = reactions.filter((r) => r.emoji === emoji);
          const mine = who.some((r) => r.user_id === myId);
          return (
            <Pressable
              key={emoji}
              onPress={() => onReact(emoji)}
              onLongPress={() =>
                who.length &&
                showMessage(emoji, who.map((r) => (r.user_id === myId ? 'Tu' : (r.profile?.username ?? 'Ex membro'))).join('\n'))
              }
              accessibilityRole="button"
              accessibilityState={{ selected: mine }}
              accessibilityLabel={`${emoji} ${who.length}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingVertical: 4,
                paddingHorizontal: 10,
                borderRadius: 14,
                borderWidth: 1.5,
                borderColor: mine ? theme.primary : colors.border,
                backgroundColor: mine ? theme.primaryLight : colors.card,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text style={{ fontSize: 15 }}>{emoji}</Text>
              {who.length > 0 && <Text style={{ color: mine ? theme.primary : colors.muted, fontWeight: '600' }}>{who.length}</Text>}
            </Pressable>
          );
        })}
      </View>
      {(isAuthor || canDelete) && (
        <View style={[styles.row, { gap: 8, justifyContent: 'flex-end', marginTop: 8 }]}>
          {isAuthor && <Button small title="Modifica" icon="create-outline" variant="secondary" onPress={() => setEditing(true)} />}
          {canDelete && <Button small title="Elimina" variant="danger" onPress={remove} />}
        </View>
      )}
    </Card>
  );
}
