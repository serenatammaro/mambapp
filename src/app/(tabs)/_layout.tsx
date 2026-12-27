import { Ionicons } from '@expo/vector-icons';
import { router, Tabs, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, HeaderIcon } from '@/components/ui';
import { SnowPile } from '@/components/Snowfall';
import { XmasVisitor } from '@/components/XmasVisitor';
import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { isWinterSeason } from '@/lib/santa';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/hooks/useTheme';

type IconName = keyof typeof Ionicons.glyphMap;

function tabIcon(name: IconName) {
  return function TabIcon({ color, size }: { color: unknown; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };
}

export default function TabsLayout() {
  const theme = useTheme();
  const { current } = useTeam();
  const unread = useUnreadCount();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();

  const headerRight = () => (
    <View style={{ flexDirection: 'row', marginRight: 8 }}>
      <HeaderIcon name="swap-horizontal-outline" onPress={() => router.push('/my-teams')} />
      <HeaderIcon name="notifications-outline" badge={unread} onPress={() => router.push('/notifications')} />
      <HeaderIcon name="person-circle-outline" onPress={() => router.push('/profile')} />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: theme.primary,
        headerStyle: { backgroundColor: theme.primary },
        headerTintColor: theme.onPrimary,
        headerTitleStyle: { color: theme.onPrimary },
        headerRight,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: current?.team?.name ?? 'Home', tabBarLabel: 'Home', tabBarIcon: tabIcon('home-outline') }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendario', tabBarIcon: tabIcon('calendar-outline') }} />
      <Tabs.Screen name="fines" options={{ title: 'Multe', tabBarIcon: tabIcon('cash-outline') }} />
      <Tabs.Screen name="roster" options={{ title: 'Rosa', tabBarIcon: tabIcon('people-outline') }} />
      <Tabs.Screen name="board" options={{ title: 'Bacheca', tabBarIcon: tabIcon('megaphone-outline') }} />
    </Tabs>
    {/* d'inverno un mucchietto di neve poggia sulla barra in basso, senza coprire le icone */}
    {isWinterSeason() && <SnowPile bottom={insets.bottom + 49} max={18} />}
    {/* a Natale Babbo Natale o una renna si affacciano ogni tanto sopra la barra in basso */}
    <XmasVisitor bottom={insets.bottom + 62} active={focused} />
    </View>
  );
}

function useUnreadCount() {
  const { session } = useAuth();
  const [count, setCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null)
        .then(({ count: c }) => setCount(c ?? 0));
    }, [session]),
  );
  return count;
}
