import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { HudLogo, HudPanel, useAssembly } from './hud/Hud';
import { FONT, HUD, MOTION, hudStyles } from './hud/theme';

type HorusBootSequenceProps = {
  /** True once the fonts are ready: the panel waits for them. */
  ready: boolean;
  onBootComplete: () => void;
};

const HOLD_MS = 650;

/** The opening: the HORUS panel assembles, holds briefly, then reverses. */
export const HorusBootSequence = ({ ready, onBootComplete }: HorusBootSequenceProps) => {
  const [phase, setPhase] = useState<'wait' | 'in' | 'out'>('wait');
  useEffect(() => {
    if (!ready) return;
    setPhase('in');
    const timer = setTimeout(() => setPhase('out'), MOTION.assemble + HOLD_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  // Only the reverse that follows the entry ends the boot.
  const { style } = useAssembly(phase === 'in', 0, phase === 'out' ? onBootComplete : undefined);

  return (
    <View style={styles.container} accessibilityLabel="Démarrage de Horus">
      <Animated.View style={style}>
        <HudPanel style={styles.panel}>
          <HudLogo size={30} />
          <Text style={styles.subtitle}>TERMINAL DE VISIONNAGE</Text>
          <View style={styles.rule} />
          <Text style={styles.status}>INITIALISATION</Text>
        </HudPanel>
      </Animated.View>
    </View>
  );
};

const styles = hudStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: HUD.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    paddingVertical: 28,
    paddingHorizontal: 34,
    alignItems: 'center',
  },
  subtitle: {
    marginTop: 10,
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 10,
    letterSpacing: 3,
  },
  rule: {
    alignSelf: 'stretch',
    height: 1,
    marginVertical: 16,
    backgroundColor: HUD.line,
  },
  status: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 11,
    letterSpacing: 2.6,
  },
}));
