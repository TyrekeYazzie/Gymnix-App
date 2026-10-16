import React, { useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/context/ThemeContext';
import GymnixIcon from '@/components/GymnixIcon';
import { GymnixIconName } from '@/constants/gymnixIcons';
import { FONT_SIZES, FONT_WEIGHTS, SPACING, Theme } from '@/constants/theme';

const NOUN_PROJECT_URL = 'https://thenounproject.com';
const CC_BY_URL = 'https://creativecommons.org/licenses/by/3.0/';

// The CC BY 3.0 attribution for GYMNIX_FILLED_ICONS. Keep in step with
// THIRD_PARTY_NOTICES.md when an icon is added or swapped.
const NOUN_PROJECT_ICONS: { icon: GymnixIconName; title: string; creator: string }[] = [
  { icon: 'calendar',  title: 'Calendar',    creator: 'Anggara Putra' },
  { icon: 'workouts',  title: 'Dumbbell',    creator: 'Popular' },
  { icon: 'dinner',    title: 'Chicken leg', creator: 'Valone' },
  { icon: 'legs',      title: 'Legs',        creator: 'iconsmind.com' },
  { icon: 'back',      title: 'Back',        creator: 'Symbolon' },
  { icon: 'shoulders', title: 'Shoulder',    creator: 'omeneko' },
  { icon: 'arms',      title: 'Arm',         creator: 'Draftphic and akitosono' },
];

const OTHER_ICONS = [
  { name: 'Tabler Icons', license: 'MIT License, © Paweł Kuna' },
  { name: 'Lucide', license: 'ISC License, © Lucide Contributors' },
  { name: 'Ionicons', license: 'MIT License, © Ionic' },
];

// Settings > Credits — attribution for the icon artwork.
export default function CreditsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors } = theme;
  const styles = useMemo(() => makeStyles(theme), [theme]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} activeOpacity={0.7} style={styles.backButtonRow}>
            <Ionicons name="chevron-back" size={18} color={colors.primary} />
            <Text style={styles.backButton}>Back</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.screenTitle}>Credits</Text>
        <View style={styles.dividerLine} />

        <Text style={styles.sectionTitle}>Icons from Noun Project</Text>
        <View style={styles.card}>
          {NOUN_PROJECT_ICONS.map((c, i) => (
            <View key={c.icon}>
              {i > 0 && <View style={styles.rowDivider} />}
              <View style={styles.row}>
                <GymnixIcon name={c.icon} size={22} color={colors.textPrimary} />
                <Text style={styles.rowText}>
                  {c.title} by {c.creator} from Noun Project
                </Text>
              </View>
            </View>
          ))}
        </View>
        <Text style={styles.note}>
          Used under{' '}
          <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(CC_BY_URL)} accessibilityRole="link">
            Creative Commons Attribution 3.0
          </Text>
          . Traced to vector shapes; some lines were thickened. Find more at{' '}
          <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(NOUN_PROJECT_URL)} accessibilityRole="link">
            thenounproject.com
          </Text>
          .
        </Text>

        <Text style={styles.sectionTitle}>Other icons</Text>
        <View style={styles.card}>
          {OTHER_ICONS.map((o, i) => (
            <View key={o.name}>
              {i > 0 && <View style={styles.rowDivider} />}
              <View style={styles.row}>
                <Text style={styles.rowText}>
                  <Text style={styles.rowStrong}>{o.name}</Text>  {o.license}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(theme: Theme) {
  const { colors, CARD, SHADOWS } = theme;
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bgPrimary },
    content: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
    header: { marginBottom: SPACING.sm },
    backButtonRow: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    backButton: {
      color: colors.primary,
      fontSize: FONT_SIZES.sm,
      fontWeight: FONT_WEIGHTS.bold,
      letterSpacing: 1,
    },
    screenTitle: {
      fontSize: FONT_SIZES.xxl,
      fontWeight: FONT_WEIGHTS.black,
      color: colors.textPrimary,
      letterSpacing: 0.5,
      marginBottom: SPACING.sm,
    },
    dividerLine: {
      height: 1,
      backgroundColor: colors.primary,
      width: 40,
      marginBottom: SPACING.xl,
    },
    sectionTitle: {
      fontSize: FONT_SIZES.xs,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textMuted,
      letterSpacing: 0.5,
      marginBottom: SPACING.md,
    },
    card: {
      ...CARD.default,
      ...SHADOWS.purple,
      marginBottom: SPACING.md,
      padding: SPACING.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      paddingVertical: SPACING.sm,
      paddingHorizontal: SPACING.sm,
    },
    rowDivider: { height: 1, backgroundColor: colors.borderDefault },
    rowText: { flex: 1, fontSize: FONT_SIZES.sm, color: colors.textPrimary, lineHeight: 20 },
    rowStrong: { fontWeight: FONT_WEIGHTS.bold },
    note: {
      fontSize: FONT_SIZES.xs,
      color: colors.textMuted,
      lineHeight: 18,
      marginBottom: SPACING.xl,
      paddingHorizontal: SPACING.xs,
    },
    link: { color: colors.primary, textDecorationLine: 'underline' },
  });
}
