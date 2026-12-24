import { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type AccessibilityActionEvent } from 'react-native';
import { useTheme } from './theme';

interface Props {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** W trakcie przesuwania. */
  onChange?(value: number): void;
  /** Po puszczeniu palca. */
  onCommit?(value: number): void;
  label: string;
  valueText?: string;
  vertical?: boolean;
  length?: number;
  /** Wypełnienie od środka, dla wartości na plus i minus. */
  fromCenter?: boolean;
  disabled?: boolean;
}

const THICKNESS = 40;

export function Slider({ value, min = 0, max = 1, step = 0, onChange, onCommit, label, valueText, vertical, length, fromCenter, disabled }: Props) {
  const theme = useTheme();
  const [size, setSize] = useState(0);
  const [dragged, setDragged] = useState<number | null>(null);
  const live = useRef({ size: 0, start: 0, current: value });
  const props = useRef({ min, max, step, onChange, onCommit, vertical, disabled });
  props.current = { min, max, step, onChange, onCommit, vertical, disabled };

  const responder = useMemo(() => {
    const update = (fraction: number) => {
      const p = props.current;
      let next = p.min + Math.min(1, Math.max(0, fraction)) * (p.max - p.min);
      if (p.step) next = Math.round(next / p.step) * p.step;
      if (next === live.current.current) return;
      live.current.current = next;
      setDragged(next);
      p.onChange?.(next);
    };
    const end = () => {
      setDragged(null);
      props.current.onCommit?.(live.current.current);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !props.current.disabled,
      onMoveShouldSetPanResponder: () => !props.current.disabled,
      onPanResponderTerminationRequest: () => false, // lista pod spodem nie przejmie gestu
      onPanResponderGrant: (event) => {
        const { locationX, locationY } = event.nativeEvent;
        const s = live.current.size || 1;
        live.current.start = props.current.vertical ? 1 - locationY / s : locationX / s;
        live.current.current = NaN;
        update(live.current.start);
      },
      onPanResponderMove: (_, g) => update(live.current.start + (props.current.vertical ? -g.dy : g.dx) / (live.current.size || 1)),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  const shown = dragged ?? value;
  const fraction = max > min ? Math.min(1, Math.max(0, (shown - min) / (max - min))) : 0;
  const position = fraction * size;
  const zero = fromCenter ? (-min / (max - min)) * size : 0;
  const from = Math.min(zero, position);
  const span = Math.abs(position - zero);
  const knob = dragged !== null ? 20 : 14;
  const side = vertical ? 'bottom' : 'left';
  const cross = vertical ? 'left' : 'top';
  const extent = vertical ? 'height' : 'width';
  const thin = vertical ? 'width' : 'height';

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const delta = (step || (max - min) / 20) * (event.nativeEvent.actionName === 'increment' ? 1 : -1);
    const next = Math.min(max, Math.max(min, value + delta));
    onChange?.(next);
    onCommit?.(next);
  };

  return (
    <View
      {...responder.panHandlers}
      onLayout={({ nativeEvent: { layout } }) => {
        live.current.size = vertical ? layout.height : layout.width;
        setSize(live.current.size);
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
      style={{ [thin]: THICKNESS, [extent]: length ?? '100%', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}>
      <View pointerEvents="none" style={{ position: 'absolute', [cross]: THICKNESS / 2 - 2, [side]: 0, [extent]: '100%', [thin]: 4, borderRadius: 2, backgroundColor: theme.line }} />
      <View pointerEvents="none" style={{ position: 'absolute', [cross]: THICKNESS / 2 - 2, [side]: from, [extent]: span, [thin]: 4, borderRadius: 2, backgroundColor: theme.accent }} />
      <View pointerEvents="none" style={{ position: 'absolute', [cross]: (THICKNESS - knob) / 2, [side]: position - knob / 2, width: knob, height: knob, borderRadius: knob / 2, backgroundColor: theme.text }} />
    </View>
  );
}
