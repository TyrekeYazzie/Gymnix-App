import React, { useMemo, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  ScrollView, StyleSheet, KeyboardAvoidingView, Platform, Alert, Image, Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import GymnixIcon from '@/components/GymnixIcon';
import { GymnixIconName } from '@/constants/gymnixIcons';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/context/ProfileContext';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/context/ThemeContext';
import { validateAge, validateName, sanitizeInput } from '@/utils/validation';
import { isNameFilterError, NAME_NOT_ALLOWED } from '@/lib/moderation';
import {
  FONT_WEIGHTS,
  SPACING, RADIUS, Theme, Colors
} from '@/constants/theme';

const STEP_COUNT = 5;

const GOAL_SUGGESTIONS = ['Build muscle', 'Lose weight', 'Get stronger', 'Improve endurance', 'Stay healthy'];

function getTourItems(colors: Colors): { icon: GymnixIconName; title: string; body: string; color: string }[] {
  return [
    { icon: 'workouts',    title: 'Log everything',        body: 'Workouts, cardio, meals, water and weight in one place.', color: colors.primary },
    { icon: 'xp',          title: 'Earn XP and rank up',    body: 'Every log earns XP. Stay consistent to climb the ranks.', color: colors.neonYellow },
    { icon: 'achievement', title: 'Unlock achievements',    body: 'Hit milestones and streaks to collect badges.', color: colors.neonOrange },
    { icon: 'leaderboard', title: 'Compete on leaderboards', body: 'See how you stack up against your friends.', color: colors.neonGreen },
  ];
}

export default function OnboardingScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { profile, setProfile, refreshProfile } = useProfile();
  const { theme } = useTheme();
  const { colors, BUTTON } = theme;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const TOUR_ITEMS = useMemo(() => getTourItems(colors), [colors]);

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] ?? '';

  const [name, setName] = useState(profile?.full_name ?? '');
  const [age, setAge] = useState(profile?.age?.toString() ?? '');
  const [goal, setGoal] = useState(profile?.goal ?? '');
  // Private unless they say otherwise, including when they skip setup.
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(profile?.show_on_leaderboard ?? false);
  const [units, setUnits] = useState<'metric' | 'imperial'>(profile?.units ?? 'metric');

  // Height/weight state duplicates the conversion logic in
  // src/components/EditProfile.tsx (stored internally as cm/kg, displayed
  // per the units toggle) rather than sharing a hook — this screen only
  // runs once per account, so the duplication is a smaller risk than
  // refactoring an already-working, frequently-used settings screen to
  // share it.
  const [heightCm, setHeightCm] = useState(profile?.height_cm ?? 170);
  const initialTotalIn = profile?.height_cm ? Math.round(profile.height_cm / 2.54) : null;
  const [heightFt, setHeightFt] = useState(initialTotalIn !== null ? Math.floor(initialTotalIn / 12).toString() : '5');
  const [heightIn, setHeightIn] = useState(initialTotalIn !== null ? (initialTotalIn % 12).toString() : '7');
  const [heightCmDisplay, setHeightCmDisplay] = useState(heightCm.toString());

  const [weightKg, setWeightKg] = useState(profile?.weight_kg ?? 70);
  const [weightDisplay, setWeightDisplay] = useState(
    profile?.weight_kg ? (units === 'imperial' ? (profile.weight_kg * 2.2046).toFixed(1) : profile.weight_kg.toString()) : ''
  );

  const handleUnitsChange = (newUnits: 'metric' | 'imperial') => {
    setUnits(newUnits);
    if (newUnits === 'imperial') {
      if (weightKg) setWeightDisplay((weightKg * 2.2046).toFixed(1));
      const totalIn = Math.round(heightCm / 2.54);
      setHeightFt(Math.floor(totalIn / 12).toString());
      setHeightIn((totalIn % 12).toString());
    } else {
      if (weightKg) setWeightDisplay(weightKg.toString());
      setHeightCmDisplay(Math.round(heightCm).toString());
    }
  };

  const handleWeightChange = (val: string) => {
    setWeightDisplay(val);
    const num = parseFloat(val);
    if (!isNaN(num)) setWeightKg(units === 'imperial' ? num * 0.4536 : num);
  };

  const handleHeightFtChange = (ft: string) => {
    setHeightFt(ft);
    const totalIn = (parseInt(ft) || 0) * 12 + (parseInt(heightIn) || 0);
    setHeightCm(totalIn * 2.54);
  };

  const handleHeightInChange = (inches: string) => {
    setHeightIn(inches);
    const totalIn = (parseInt(heightFt) || 0) * 12 + (parseInt(inches) || 0);
    setHeightCm(totalIn * 2.54);
  };

  const handleHeightCmChange = (val: string) => {
    setHeightCmDisplay(val);
    const num = parseFloat(val);
    if (!isNaN(num)) setHeightCm(num);
  };

  const ageOk = () => {
    const check = validateAge(age);
    if (!check.isValid) Alert.alert('Check your age', check.error!);
    return check.isValid;
  };

  const finish = async () => {
    if (!user || !ageOk()) return;
    // Optional here (sign-up already set one), but if changed it must pass the
    // same rule as sign-up, since friends can see it.
    const cleanName = sanitizeInput(name);
    if (cleanName) {
      const nameCheck = validateName(cleanName);
      if (!nameCheck.isValid) { Alert.alert('Check your name', nameCheck.error!); return; }
    }
    setSaving(true);

    const ageNum = Number(age);
    // The height inputs start prefilled (170 cm) and weight falls back to
    // 70 kg; only save them once they're real. Skipping from the welcome
    // step never showed the height, and an empty weight box means unknown.
    // Fake stats would otherwise drive nutrition targets and cardio calories.
    const sawBodyStats = step >= 1;
    const enteredWeight = parseFloat(weightDisplay) > 0;
    const { data, error } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        full_name: cleanName || profile?.full_name || null,
        age: age.trim() ? Math.round(ageNum) : null,
        height_cm: sawBodyStats && heightCm > 0 ? Math.round(heightCm) : profile?.height_cm ?? null,
        weight_kg: enteredWeight ? weightKg : profile?.weight_kg ?? null,
        goal: goal.trim() || null,
        units,
        // Left out until the column's migration has run, or the save would fail.
        ...(profile && 'show_on_leaderboard' in profile ? { show_on_leaderboard: showOnLeaderboard } : {}),
        onboarding_completed_at: new Date().toISOString(),
      })
      .select()
      .single();

    setSaving(false);
    if (error) {
      if (isNameFilterError(error)) { Alert.alert('Check your name', NAME_NOT_ALLOWED); return; }
      console.error('Failed to save onboarding:', error.message);
      Alert.alert('Could not save', 'Check your connection and try again.');
      return;
    }
    if (data) setProfile(data);
    else await refreshProfile();
    router.replace('/(tabs)/dashboard');
  };

  const next = () => {
    Keyboard.dismiss();
    if (step === 1 && !ageOk()) return;
    if (step < STEP_COUNT - 1) setStep(step + 1);
    else finish();
  };
  const back = () => { Keyboard.dismiss(); if (step > 0) setStep(step - 1); };
  const isLastStep = step === STEP_COUNT - 1;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          {/* Progress dots + skip */}
          <View style={styles.topRow}>
            <View style={styles.dots}>
              {Array.from({ length: STEP_COUNT }).map((_, i) => (
                <View key={i} style={[styles.dot, i === step && styles.dotActive]} />
              ))}
            </View>
            {/* The last step's button does the same thing, so no Skip there. */}
            {!isLastStep && (
              <TouchableOpacity
                onPress={finish}
                disabled={saving}
                activeOpacity={0.7}
                hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
                accessibilityRole="button"
                accessibilityLabel="Skip setup"
              >
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Each step is sized to fit, so nothing moves. It only scrolls when
              it can't fit: the keyboard is open, or the phone's text is set
              very large. */}
          <ScrollView
            key={step}
            style={{ flex: 1 }}
            contentContainerStyle={styles.content}
            bounces={false}
            overScrollMode="never"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 0 && (
              <View style={styles.welcome}>
                <Image source={require('../../assets/splash-icon.png')} style={styles.welcomeLogo} accessible={false} />
                <Text style={styles.welcomeTitle}>{firstName ? `Welcome, ${firstName}!` : 'Welcome to Gymnix!'}</Text>
                <Text style={styles.welcomeBody}>
                  We're glad you're here. Let's set up Gymnix for you. It takes less than a minute.
                </Text>
              </View>
            )}

            {step === 1 && (
              <View style={styles.stepBlock}>
                <Text style={styles.title}>About you</Text>
                <Text style={styles.subtitle}>This helps us suggest calorie goals. You can change it anytime.</Text>

                <View style={styles.unitsRow}>
                  <TouchableOpacity
                    style={[styles.unitButton, units === 'metric' && styles.unitButtonActive]}
                    onPress={() => handleUnitsChange('metric')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.unitButtonText, units === 'metric' && styles.unitButtonTextActive]}>Metric</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.unitButton, units === 'imperial' && styles.unitButtonActive]}
                    onPress={() => handleUnitsChange('imperial')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.unitButtonText, units === 'imperial' && styles.unitButtonTextActive]}>Imperial</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>Name</Text>
                <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={colors.textMuted} />

                <View style={[styles.row, { gap: SPACING.md }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Age</Text>
                    <TextInput style={styles.input} value={age} onChangeText={setAge} placeholder="25" placeholderTextColor={colors.textMuted} keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Weight ({units === 'imperial' ? 'lbs' : 'kg'})</Text>
                    <TextInput style={styles.input} value={weightDisplay} onChangeText={handleWeightChange} placeholder={units === 'imperial' ? '154' : '70'} placeholderTextColor={colors.textMuted} keyboardType="numeric" />
                  </View>
                </View>

                <Text style={styles.label}>Height {units === 'imperial' ? '(ft / in)' : '(cm)'}</Text>
                {units === 'imperial' ? (
                  <View style={styles.row}>
                    <TextInput style={[styles.input, { flex: 1, marginRight: SPACING.sm }]} value={heightFt} onChangeText={handleHeightFtChange} placeholder="5" placeholderTextColor={colors.textMuted} keyboardType="numeric" />
                    <TextInput style={[styles.input, { flex: 1 }]} value={heightIn} onChangeText={handleHeightInChange} placeholder="7" placeholderTextColor={colors.textMuted} keyboardType="numeric" />
                  </View>
                ) : (
                  <TextInput style={styles.input} value={heightCmDisplay} onChangeText={handleHeightCmChange} placeholder="175" placeholderTextColor={colors.textMuted} keyboardType="numeric" />
                )}

              </View>
            )}

            {step === 2 && (
              <View style={styles.stepBlock}>
                <Text style={styles.title}>What's your goal?</Text>
                <Text style={styles.subtitle}>Pick one, or write your own.</Text>

                <View style={styles.chipRow}>
                  {GOAL_SUGGESTIONS.map(g => (
                    <TouchableOpacity
                      key={g}
                      style={[styles.chip, goal === g && styles.chipActive]}
                      onPress={() => setGoal(g)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.chipText, goal === g && styles.chipTextActive]}>{g}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Your goal</Text>
                <TextInput style={styles.input} value={goal} onChangeText={setGoal} placeholder="e.g. Build muscle" placeholderTextColor={colors.textMuted} />
              </View>
            )}

            {step === 3 && (
              <View style={styles.stepBlock}>
                <Text style={styles.title}>Join the leaderboard?</Text>
                <Text style={styles.subtitle}>
                  Everyone on Gymnix can see the people on it. It's up to you, and you can change it anytime in Settings.
                </Text>

                <View style={styles.choices} accessibilityRole="radiogroup">
                  {[
                    { value: true,  title: 'Show me',     body: 'Others see your username, photo, level, session counts and streak.' },
                    { value: false, title: 'Keep me off', body: 'Only friends you accept can see your progress.' },
                  ].map(c => {
                    const active = showOnLeaderboard === c.value;
                    return (
                      <TouchableOpacity
                        key={c.title}
                        style={[styles.choice, active && styles.unitButtonActive]}
                        onPress={() => setShowOnLeaderboard(c.value)}
                        activeOpacity={0.7}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                      >
                        <Ionicons
                          name={active ? 'radio-button-on' : 'radio-button-off'}
                          size={24}
                          color={active ? colors.primary : colors.textMuted}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.tourTitle}>{c.title}</Text>
                          <Text style={styles.tourBody}>{c.body}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={styles.tourBody}>Your weight, meals, age and workout photos are never shown to other people.</Text>
              </View>
            )}

            {step === 4 && (
              <View style={styles.stepBlock}>
                <Text style={styles.title}>You're all set!</Text>
                <Text style={styles.subtitle}>Here's what you can do in Gymnix.</Text>

                <View style={styles.tourCard}>
                  {TOUR_ITEMS.map((t, i) => (
                    <View key={t.title}>
                      {i > 0 && <View style={styles.tourDivider} />}
                      <View style={styles.tourRow}>
                        <View style={[styles.tourIcon, { borderColor: t.color }]}>
                          <GymnixIcon name={t.icon} size={24} color={t.color} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.tourTitle}>{t.title}</Text>
                          <Text style={styles.tourBody}>{t.body}</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </ScrollView>

          <View style={styles.navRow}>
            {step > 0 ? (
              <TouchableOpacity onPress={back} style={styles.backButton} activeOpacity={0.7} disabled={saving}>
                <Ionicons name="chevron-back" size={20} color={colors.primary} />
                <Text style={styles.backButtonText}>Back</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity style={[BUTTON.primary, styles.nextButton, step === 0 && { flex: 1 }]} onPress={next} activeOpacity={0.85} disabled={saving}>
              <Text style={styles.nextButtonText}>
                {saving ? 'Saving…' : isLastStep ? 'Start using Gymnix' : step === 0 ? "Let's go" : 'Next'}
              </Text>
            </TouchableOpacity>
          </View>

      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function makeStyles(theme: Theme) {
  const { colors, CARD, SHADOWS } = theme;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  content: { flexGrow: 1, paddingHorizontal: SPACING.xl, paddingBottom: SPACING.md },

  topRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    height: 48, paddingHorizontal: SPACING.xl, marginBottom: SPACING.sm,
  },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: RADIUS.full, backgroundColor: colors.borderDefault },
  dotActive: { backgroundColor: colors.primary, width: 24 },
  skipText: { color: colors.textSecondary, fontSize: 17, fontWeight: FONT_WEIGHTS.semibold },

  welcome: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: SPACING.xxl },
  welcomeLogo: { width: 200, height: 200, resizeMode: 'contain', marginBottom: SPACING.xxl },
  welcomeTitle: { fontSize: 34, fontWeight: FONT_WEIGHTS.black, color: colors.textPrimary, textAlign: 'center', marginBottom: SPACING.md },
  welcomeBody: { fontSize: 18, lineHeight: 27, color: colors.textSecondary, textAlign: 'center', maxWidth: 320 },

  // Read once, by someone new: larger than the app's usual type scale.
  stepBlock: { flex: 1 },
  title: { fontSize: 30, fontWeight: FONT_WEIGHTS.black, color: colors.textPrimary, marginBottom: SPACING.sm },
  subtitle: { fontSize: 17, color: colors.textSecondary, marginBottom: SPACING.lg, lineHeight: 24 },

  unitsRow: { flexDirection: 'row', gap: SPACING.md, marginBottom: SPACING.xs },
  unitButton: { flex: 1, ...CARD.default, alignItems: 'center', padding: SPACING.md },
  unitButtonActive: { borderColor: colors.primary, ...SHADOWS.purple },
  unitButtonText: { fontSize: 16, fontWeight: FONT_WEIGHTS.bold, color: colors.textSecondary },
  unitButtonTextActive: { color: colors.primary },

  label: { fontSize: 15, fontWeight: FONT_WEIGHTS.semibold, color: colors.textSecondary, marginBottom: 6, marginTop: SPACING.md },
  input: {
    backgroundColor: colors.bgTertiary, borderColor: colors.borderDefault, borderWidth: 1,
    borderRadius: RADIUS.sm, padding: SPACING.md, color: colors.textPrimary, fontSize: 17,
  },
  row: { flexDirection: 'row' },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: SPACING.md },
  chip: {
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderRadius: RADIUS.full,
    backgroundColor: colors.bgTertiary, borderWidth: 1, borderColor: colors.borderDefault,
  },
  chipActive: { backgroundColor: colors.primary + '22', borderColor: colors.primary },
  chipText: { fontSize: 16, color: colors.textSecondary, fontWeight: FONT_WEIGHTS.medium },
  chipTextActive: { color: colors.primary, fontWeight: FONT_WEIGHTS.bold },

  choices: { gap: SPACING.md, marginBottom: SPACING.lg },
  choice: { ...CARD.default, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.lg },

  tourCard: { ...CARD.default, ...SHADOWS.purple, paddingVertical: SPACING.xs, paddingHorizontal: SPACING.lg },
  tourRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.lg, paddingVertical: SPACING.md },
  tourDivider: { height: 1, backgroundColor: colors.borderDefault },
  tourIcon: { width: 46, height: 46, borderRadius: RADIUS.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tourTitle: { fontSize: 17, fontWeight: FONT_WEIGHTS.bold, color: colors.textPrimary },
  tourBody: { fontSize: 15, color: colors.textSecondary, marginTop: 2, lineHeight: 20 },

  navRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: SPACING.xl, paddingTop: SPACING.sm, paddingBottom: SPACING.md,
  },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: SPACING.md, paddingRight: SPACING.lg },
  backButtonText: { color: colors.primary, fontSize: 17, fontWeight: FONT_WEIGHTS.bold },
  nextButton: { paddingHorizontal: SPACING.xxl, paddingVertical: SPACING.lg, marginLeft: 'auto', alignItems: 'center' },
  nextButtonText: { color: colors.textInverse, fontWeight: FONT_WEIGHTS.black, fontSize: 17 },
  });
}
