import { player, setSleepTimer, type SleepTimer } from '../player/engine';
import { T } from './kit';
import { openActions, toast, type SheetAction } from './overlay';

export function sleepLabel(sleep: SleepTimer | null): string {
  if (!sleep) return 'Wyłączony';
  if (sleep.mode === 'track') return 'Po bieżącym utworze';
  return `O ${new Date(sleep.endsAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`;
}

export function sleepSheet() {
  const { sleep } = player.get();
  const minutes = (value: number, title: string): SheetAction => ({
    icon: 'timer-outline',
    title,
    onPress: () => {
      setSleepTimer(value);
      toast(`Muzyka ucichnie ${sleepLabel(player.get().sleep).toLowerCase()}`);
    },
  });
  openActions(
    [
      ...(sleep ? [{ icon: 'timer-off-outline', title: `Wyłącz (${sleepLabel(sleep).toLowerCase()})`, onPress: () => setSleepTimer(null) } satisfies SheetAction] : []),
      minutes(10, '10 minut'),
      minutes(20, '20 minut'),
      minutes(30, '30 minut'),
      minutes(45, '45 minut'),
      minutes(60, '1 godzina'),
      minutes(120, '2 godziny'),
      { icon: 'music-note-off-outline', title: 'Po bieżącym utworze', selected: sleep?.mode === 'track', onPress: () => setSleepTimer('track') },
    ],
    <T size={20} weight="heavy">Wyłącz muzykę po</T>
  );
}
