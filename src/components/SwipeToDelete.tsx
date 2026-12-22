import React, { useEffect, useRef } from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Ionicons from '@expo/vector-icons/Ionicons';
import { claimRowTouch } from '@/hooks/useSwipeTabs';
import { FONT_SIZES, FONT_WEIGHTS } from '@/constants/theme';

// A plain red in both themes: the palette's own error color is a terracotta
// (a tan in dark mode), which doesn't read as "delete".
const DELETE_RED = '#c62828';

// The row currently showing its Delete button. Opening another closes it.
let openRow: SwipeableMethods | null = null;

interface Props {
  children: React.ReactNode;
  /** Runs when the red button is tapped. Ask for confirmation here. */
  onDelete: () => void;
  /** What a screen reader calls the button, e.g. "Delete Bench Press". */
  label: string;
  /** Outer spacing and shadow. A margin on the row itself would show red below it. */
  style?: StyleProp<ViewStyle>;
  /** The row's corner radius, so the red button follows the same shape. */
  radius?: number;
  /** Solid color behind the row (its own, or the surface it sits on). Rows fade while pressed, and red would show through. */
  background: string;
}

/** Swipe a row left to reveal a red Delete button on its right. Inside a Modal, needs its own GestureHandlerRootView. */
export default function SwipeToDelete({ children, onDelete, label, style, radius = 0, background }: Props) {
  const ref = useRef<SwipeableMethods>(null);
  const mine = useRef<SwipeableMethods | null>(null);

  const release = () => {
    if (mine.current && openRow === mine.current) openRow = null;
    mine.current = null;
  };
  useEffect(() => release, []);

  const handleWillOpen = () => {
    if (openRow && openRow !== ref.current) openRow.close();
    openRow = mine.current = ref.current;
  };

  return (
    <View style={style} onTouchStart={claimRowTouch}>
      <ReanimatedSwipeable
        ref={ref}
        overshootRight={false}
        containerStyle={{ borderRadius: radius }}
        childrenContainerStyle={{ backgroundColor: background, borderRadius: radius }}
        onSwipeableWillOpen={handleWillOpen}
        onSwipeableWillClose={release}
        renderRightActions={() => (
          <TouchableOpacity
            style={styles.action}
            onPress={() => { ref.current?.close(); onDelete(); }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={label}
          >
            {/* Red carries on under the row, filling the gaps its rounded
                corners leave. Absolute, so it doesn't widen the swipe. */}
            {radius > 0 && <View style={[styles.underRow, { left: -radius, width: radius }]} />}
            <Ionicons name="trash-outline" size={18} color="#ffffff" />
            <Text style={styles.actionText} numberOfLines={1}>Delete</Text>
          </TouchableOpacity>
        )}
      >
        {children}
      </ReanimatedSwipeable>
    </View>
  );
}

const styles = StyleSheet.create({
  // A row, not a column: the shortest rows only have space for one line.
  action: {
    width: 96, flexDirection: 'row', gap: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: DELETE_RED,
  },
  underRow: { position: 'absolute', top: 0, bottom: 0, backgroundColor: DELETE_RED },
  actionText: { color: '#ffffff', fontSize: FONT_SIZES.xs, fontWeight: FONT_WEIGHTS.bold },
});
