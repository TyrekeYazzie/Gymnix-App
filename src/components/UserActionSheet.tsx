import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Modal, Alert } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/context/ThemeContext';
import { REPORT_REASONS, ReportReason, reportUser, blockUser } from '@/lib/moderation';
import { displayName } from '@/lib/friends';
import { FONT_SIZES, FONT_WEIGHTS, SPACING, RADIUS, Theme } from '@/constants/theme';

export type ActionUser = {
  user_id: string;
  username: string | null;
  full_name: string | null;
  avatar_path: string | null;
};

interface Props {
  user: ActionUser | null;                // null = closed
  onClose: () => void;
  onBlocked: (userId: string) => void;    // drop them from whatever is on screen
  // Optional first row (add friend, view profile...). Resolves false if it failed.
  friendAction?: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => Promise<boolean>;
  };
}

// The ••• menu for another user: report or block them (Guideline 1.2). Used
// wherever people who aren't friends can see each other's name and photo.
export default function UserActionSheet({ user: openFor, onClose, onBlocked, friendAction: openAction }: Props) {
  const { theme } = useTheme();
  const { colors } = theme;
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [step, setStep] = useState<'menu' | 'report'>('menu');
  const [busy, setBusy] = useState(false);

  // Keep showing the last person while the sheet fades out, so it doesn't go blank.
  const last = useRef({ user: openFor, friendAction: openAction });
  if (openFor) last.current = { user: openFor, friendAction: openAction };
  const { user, friendAction } = last.current;

  // Always open on the menu, not wherever the last person's sheet was left.
  useEffect(() => { if (openFor) setStep('menu'); }, [openFor]);

  const close = () => { if (!busy) onClose(); };

  const confirmBlock = (target: ActionUser) => {
    Alert.alert(
      `Block ${displayName(target, 'this user')}?`,
      "You won't see each other on the leaderboards or in friend search. You can unblock them in Settings.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            const ok = await blockUser(target.user_id);
            setBusy(false);
            if (!ok) { Alert.alert('Error', 'Could not block this user. Please try again.'); return; }
            onClose();
            onBlocked(target.user_id);
          },
        },
      ]
    );
  };

  const submitReport = async (target: ActionUser, reason: ReportReason) => {
    setBusy(true);
    const ok = await reportUser(target.user_id, reason, { name: displayName(target, ''), avatarPath: target.avatar_path });
    setBusy(false);
    if (!ok) { Alert.alert('Error', 'Could not send your report. Please try again.'); return; }
    onClose();
    Alert.alert(
      'Report sent',
      'Thanks — we review reports within 24 hours. Do you also want to block this user?',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: () => confirmBlock(target) },
      ]
    );
  };

  const runFriendAction = async () => {
    if (!friendAction) return;
    setBusy(true);
    const ok = await friendAction.onPress();
    setBusy(false);
    if (!ok) { Alert.alert('Error', 'Something went wrong. Please try again.'); return; }
    onClose();
  };

  return (
    <Modal visible={!!openFor} transparent animationType="fade" onRequestClose={close}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={close}>
        <TouchableOpacity activeOpacity={1} style={styles.sheet}>
          {user && (
            <View>
              <Text style={styles.title} numberOfLines={1}>
                {step === 'menu' ? displayName(user) : 'Why are you reporting?'}
              </Text>
              {step === 'menu' ? (
                <>
                  {friendAction && (
                    <TouchableOpacity style={styles.option} onPress={runFriendAction} activeOpacity={0.7} disabled={busy}>
                      <Ionicons name={friendAction.icon} size={18} color={colors.primary} />
                      <Text style={[styles.optionText, { color: colors.primary }]}>{friendAction.label}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.option} onPress={() => setStep('report')} activeOpacity={0.7} disabled={busy}>
                    <Ionicons name="flag-outline" size={18} color={colors.textPrimary} />
                    <Text style={styles.optionText}>Report</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.option} onPress={() => confirmBlock(user)} activeOpacity={0.7} disabled={busy}>
                    <Ionicons name="ban-outline" size={18} color={colors.accent} />
                    <Text style={[styles.optionText, { color: colors.accent }]}>Block</Text>
                  </TouchableOpacity>
                </>
              ) : (
                REPORT_REASONS.map(r => (
                  <TouchableOpacity key={r.key} style={styles.option} onPress={() => submitReport(user, r.key)} activeOpacity={0.7} disabled={busy}>
                    <Text style={styles.optionText}>{r.label}</Text>
                  </TouchableOpacity>
                ))
              )}
              {busy
                ? <ActivityIndicator style={{ marginTop: SPACING.md }} color={colors.primary} />
                : (
                  <TouchableOpacity style={styles.cancel} onPress={close} activeOpacity={0.7}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                )}
            </View>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(theme: Theme) {
  const { colors } = theme;
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.bgOverlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.bgSecondary,
      borderTopLeftRadius: RADIUS.xl,
      borderTopRightRadius: RADIUS.xl,
      padding: SPACING.lg,
      paddingBottom: SPACING.xxxl,
    },
    title: {
      fontSize: FONT_SIZES.lg,
      fontWeight: FONT_WEIGHTS.black,
      color: colors.textPrimary,
      marginBottom: SPACING.md,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      paddingVertical: SPACING.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderDefault,
    },
    optionText: { fontSize: FONT_SIZES.md, color: colors.textPrimary },
    cancel: { padding: SPACING.lg, alignItems: 'center', marginTop: SPACING.sm },
    cancelText: { color: colors.textMuted, fontWeight: FONT_WEIGHTS.bold, fontSize: FONT_SIZES.sm },
  });
}
