import React, { useEffect, useState } from 'react';
import { Modal, type ModalProps, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { FONT, HUD, MOTION, hudStyles } from './theme';

/**
 * The single animation of the interface: a frame unfolds point → line →
 * rectangle. Played backwards, it is the exit. Only transform and opacity
 * change, on the UI thread.
 */
export const useAssembly = (shown: boolean, delay = 0, onHidden?: () => void) => {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced && shown ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      progress.value = shown ? 1 : 0;
      if (!shown) onHidden?.();
      return;
    }
    if (shown) {
      progress.value = withDelay(delay, withTiming(1, {
        duration: MOTION.assemble,
        easing: Easing.bezier(0.2, 0.7, 0.2, 1),
      }));
    } else {
      progress.value = withTiming(0, {
        duration: MOTION.disassemble,
        easing: Easing.bezier(0.5, 0, 0.8, 0.4),
      }, finished => {
        if (finished && onHidden) runOnJS(onHidden)();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, reduced]);
  const style = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [0, 0.15], [0, 1], 'clamp'),
      transform: [
        { scaleX: interpolate(p, [0, 0.4], [0.02, 1], 'clamp') },
        { scaleY: interpolate(p, [0.4, 1], [0.02, 1], 'clamp') },
      ],
    };
  });
  const backdrop = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.4], [0, 1], 'clamp'),
  }));
  return { style, backdrop };
};

/** Assembles its content on mount, after `delay` ms for a cascade. */
export function HudAssemble({ delay = 0, style, children }: {
  delay?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { style: animated } = useAssembly(true, delay);
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/**
 * A modal whose content assembles on open and disassembles on close: it stays
 * mounted until the reversed animation is over. Touches are ignored meanwhile.
 */
export function HudModal({ visible, onRequestClose, align = 'center', dismissOnBackdrop = true, children, ...modalProps }: {
  visible: boolean;
  onRequestClose: () => void;
  align?: 'center' | 'bottom' | 'fill';
  dismissOnBackdrop?: boolean;
  children: React.ReactNode;
} & Pick<ModalProps, 'onShow' | 'onDismiss' | 'navigationBarTranslucent'>) {
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);
  const { style, backdrop } = useAssembly(visible && mounted, 0, () => setMounted(false));
  if (!mounted) return null;
  return (
    <Modal {...modalProps} visible transparent animationType="none" statusBarTranslucent onRequestClose={onRequestClose}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismissOnBackdrop ? onRequestClose : undefined}
          accessibilityLabel="Fermer" />
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, styles[align]]} pointerEvents={visible ? 'box-none' : 'none'}>
        <Animated.View style={[align === 'fill' ? styles.fillContent : styles.content, style]}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Translucent panel with a thin cyan frame and two filled corner brackets. */
export function HudPanel({ style, danger = false, children }: {
  style?: StyleProp<ViewStyle>;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const accent = danger ? HUD.magenta : HUD.cyan;
  return (
    <View style={[styles.panel, danger && styles.panelDanger, style]}>
      <View pointerEvents="none" style={[styles.cornerTopLeft, { borderColor: accent }]} />
      <View pointerEvents="none" style={[styles.cornerBottomRight, { borderColor: accent }]} />
      {children}
    </View>
  );
}

/** Panel header preceded by ▍, small, spaced, in the secondary colour. */
export function HudTitle({ children, style }: { children: React.ReactNode; style?: StyleProp<any> }) {
  return <Text style={[styles.title, style]}>▍ {children}</Text>;
}

/** The logo: the name in Orbitron with magenta and cyan layers offset. */
export function HudLogo({ text = 'HORUS', size = 22 }: { text?: string; size?: number }) {
  const font = { fontSize: size, letterSpacing: size * 0.3 };
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={text}>
      <Text style={[styles.logo, font, styles.logoLayer, { color: HUD.magenta, left: -1 }]}>{text}</Text>
      <Text style={[styles.logo, font, styles.logoLayer, { color: HUD.cyan, left: 1 }]}>{text}</Text>
      <Text style={[styles.logo, font]}>{text}</Text>
    </View>
  );
}

const styles = hudStyles(() => ({
  backdrop: { backgroundColor: HUD.backdrop },
  center: { justifyContent: 'center', alignItems: 'center', padding: 20 },
  bottom: { justifyContent: 'flex-end' },
  fill: {},
  content: { width: '100%', alignItems: 'center' },
  fillContent: { flex: 1 },
  panel: {
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.line,
    position: 'relative',
  },
  panelDanger: { borderColor: 'rgba(255, 42, 109, 0.45)' },
  cornerTopLeft: {
    position: 'absolute', top: -1, left: -1, width: 12, height: 12,
    borderTopWidth: 2, borderLeftWidth: 2, zIndex: 5,
  },
  cornerBottomRight: {
    position: 'absolute', bottom: -1, right: -1, width: 12, height: 12,
    borderBottomWidth: 2, borderRightWidth: 2, zIndex: 5,
  },
  title: {
    fontFamily: FONT.mono,
    fontSize: 11,
    letterSpacing: 2.6,
    color: HUD.label,
    textTransform: 'uppercase',
  },
  logo: { fontFamily: FONT.display, color: HUD.text },
  logoLayer: { position: 'absolute', top: 0, opacity: 0.55 },
}));
