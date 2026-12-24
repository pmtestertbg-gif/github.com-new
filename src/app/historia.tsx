import { useEffect, useMemo, useState } from 'react';
import { SectionList } from 'react-native';
import { clearHistory, library, readHistory } from '../data/library';
import type { Track } from '../data/types';
import { useStore } from '../lib/store';
import { playTracks } from '../player/engine';
import { run, trackMenu } from '../ui/actions';
import { Empty, IconButton, T } from '../ui/kit';
import { confirm } from '../ui/overlay';
import { DetailScreen } from '../ui/Screen';
import { GAP, useTheme } from '../ui/theme';
import { TrackRow } from '../ui/TrackList';

const dayLabel = (time: number) => {
  const date = new Date(time);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return 'Dzisiaj';
  if (days === 1) return 'Wczoraj';
  return date.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
};

export default function HistoryScreen() {
  const theme = useTheme();
  const byId = useStore(library, (s) => s.byId);
  const recent = useStore(library, (s) => s.recent);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof readHistory>>>([]);
  useEffect(() => run(async () => setRows(await readHistory())), [recent]);

  const sections = useMemo(() => {
    const result: { title: string; data: { key: string; track: Track }[] }[] = [];
    for (const row of rows) {
      const track = byId.get(row.trackId);
      if (!track) continue;
      const title = dayLabel(row.playedAt);
      if (result.at(-1)?.title !== title) result.push({ title, data: [] });
      result.at(-1)!.data.push({ key: String(row.id), track });
    }
    return result;
  }, [rows, byId]);

  return (
    <DetailScreen
      title="Historia odtwarzania"
      actions={
        sections.length > 0 && (
          <IconButton icon="delete-outline" label="Wyczyść historię" onPress={() => confirm('Wyczyścić historię?', 'Lista ostatnio odtwarzanych też się opróżni.', 'Wyczyść', () => run(clearHistory))} />
        )
      }>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        contentContainerStyle={{ paddingBottom: 20 }}
        renderSectionHeader={({ section }) => <T weight="heavy" style={{ paddingHorizontal: GAP, paddingVertical: 10, backgroundColor: theme.bg }}>{section.title}</T>}
        renderItem={({ item }) => <TrackRow track={item.track} index={0} onPress={() => playTracks([item.track], 0)} onMenu={trackMenu} />}
        ListEmptyComponent={<Empty icon="history" title="Historia jest pusta" text="Pojawi się tu wszystko, czego posłuchasz." />}
      />
    </DetailScreen>
  );
}
