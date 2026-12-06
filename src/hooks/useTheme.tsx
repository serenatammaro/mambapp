// Tema grafico della squadra selezionata (colori di pulsanti, barre, dettagli)
import { createContext, ReactNode, useContext, useMemo } from 'react';
import { buildTheme, Theme } from '@/lib/theme';
import { useTeam } from './useTeam';

const ThemeContext = createContext<Theme>(buildTheme());

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { current } = useTeam();
  const key = (current?.team?.colors ?? []).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const theme = useMemo(() => buildTheme(current?.team?.colors), [key]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
