import { Colors } from './theme';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GymnixIconName } from './gymnixIcons';

export type WorkoutCategory = { name: string; icon: GymnixIconName | keyof typeof Ionicons.glyphMap; color: string };

// Takes the active palette (from useTheme) so category chips/icons pick up
// the night-mode inks too — call it inside a useMemo keyed on colors. Render
// the icon with <CategoryIcon>: chest and abs are still Ionicons.
export function getWorkoutCategories(colors: Colors): WorkoutCategory[] {
  return [
    { name: 'CHEST',     icon: 'body-outline',    color: colors.primary },
    { name: 'BACK',      icon: 'back',            color: colors.accent },
    { name: 'LEGS',      icon: 'legs',            color: colors.neonGreen },
    { name: 'SHOULDERS', icon: 'shoulders',       color: colors.neonBlue },
    { name: 'ARMS',      icon: 'arms',            color: colors.neonYellow },
    { name: 'ABS',       icon: 'flame-outline',   color: colors.neonOrange },
  ];
}
