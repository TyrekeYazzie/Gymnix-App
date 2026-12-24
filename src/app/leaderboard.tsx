import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import GymnixIcon from '@/components/GymnixIcon';
import { GymnixIconName } from '@/constants/gymnixIcons';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/context/ProfileContext';
import {
  getLevelLeaderboard, getMyLevelRank,
  getStrengthLeaderboard, getMyStrengthRank,
  getCardioLeaderboard, getMyCardioRank,
  getStreakLeaderboard, getMyStreakRank,
  MyLevelRank, MyLogCountRank, MyStreakRank,
} from '@/lib/leaderboard';
import { LevelLeaderboardEntry, LogCountLeaderboardEntry, StreakLeaderboardEntry } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import Avatar from '@/components/Avatar';
import UserActionSheet from '@/components/UserActionSheet';
import { Relation, getMyFriends, sendFriendRequest, respondToFriendRequest, removeFriend, displayName } from '@/lib/friends';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import {
  FONT_SIZES, FONT_WEIGHTS,
  SPACING, RADIUS, Theme, Colors
} from '@/constants/theme';

type TabKey = 'level' | 'strength' | 'cardio' | 'streak';
type Scope = 'everyone' | 'friends';
type Row = LevelLeaderboardEntry | LogCountLeaderboardEntry | StreakLeaderboardEntry;

function getTabs(colors: Colors): { key: TabKey; label: string; icon: GymnixIconName; color: string }[] {
  return [
    { key: 'level',    label: 'Level',    icon: 'xp',       color: colors.primary },
    { key: 'strength', label: 'Strength', icon: 'workouts', color: colors.accent },
    { key: 'cardio',   label: 'Cardio',   icon: 'cardio',   color: colors.neonGreen },
    { key: 'streak',   label: 'Streak',   icon: 'streak',   color: colors.neonOrange },
  ];
}

// Gold/silver/bronze for the podium, muted for everyone else.
function medalColor(colors: Colors, rnk: number): string {
  if (rnk === 1) return colors.neonYellow;
  if (rnk === 2) return colors.textSecondary;
  if (rnk === 3) return colors.neonOrange;
  return colors.textMuted;
}

export default function LeaderboardScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { profile } = useProfile();
  const { theme } = useTheme();
  const { colors } = theme;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const refreshControl = usePullToRefresh(() => load(tab, scope));
  const TABS = useMemo(() => getTabs(colors), [colors]);

  const [tab, setTab] = useState<TabKey>('level');
  const [scope, setScope] = useState<Scope>('everyone');
  const [loading, setLoading] = useState(true);
  // Your relation to each user you have a friendship/request with, for the
  // ••• menu's friend action. Absent = no relation.
  const [relations, setRelations] = useState<Record<string, Relation>>({});

  const [levelEntries, setLevelEntries] = useState<LevelLeaderboardEntry[]>([]);
  const [strengthEntries, setStrengthEntries] = useState<LogCountLeaderboardEntry[]>([]);
  const [cardioEntries, setCardioEntries] = useState<LogCountLeaderboardEntry[]>([]);
  const [streakEntries, setStreakEntries] = useState<StreakLeaderboardEntry[]>([]);

  const [myLevelRank, setMyLevelRank] = useState<MyLevelRank | null>(null);
  const [myStrengthRank, setMyStrengthRank] = useState<MyLogCountRank | null>(null);
  const [myCardioRank, setMyCardioRank] = useState<MyLogCountRank | null>(null);
  const [myStreakRank, setMyStreakRank] = useState<MyStreakRank | null>(null);

  // Report/block sheet for another user's row (Guideline 1.2).
  const [actionRow, setActionRow] = useState<Row | null>(null);

  // Blocks hide in both directions server-side; drop the row from every
  // cached tab now so it disappears without a refetch.
  const removeFromLists = (userId: string) => {
    setLevelEntries(p => p.filter(r => r.user_id !== userId));
    setStrengthEntries(p => p.filter(r => r.user_id !== userId));
    setCardioEntries(p => p.filter(r => r.user_id !== userId));
    setStreakEntries(p => p.filter(r => r.user_id !== userId));
  };

  // Resolves false if it failed.
  const handleFriendAction = async (row: Row): Promise<boolean> => {
    const relation = relations[row.user_id];
    if (relation === 'friends') {
      setActionRow(null);
      router.push({ pathname: '/friend-profile', params: { id: row.user_id } });
      return true;
    }
    // undefined = no relation anymore, null = the call failed
    let next: Relation | null | undefined;
    if (relation === 'outgoing') {
      next = (await removeFriend(row.user_id)) ? undefined : null;
    } else if (relation === 'incoming') {
      next = (await respondToFriendRequest(row.user_id, true)) ? 'friends' : null;
    } else {
      next = await sendFriendRequest(row.user_id);
    }
    if (next === null) return false;
    setRelations(p => {
      const copy = { ...p };
      if (next) copy[row.user_id] = next; else delete copy[row.user_id];
      return copy;
    });
    return true;
  };

  const friendActionLabel = (row: Row): { label: string; icon: keyof typeof Ionicons.glyphMap } => {
    const relation = relations[row.user_id];
    if (relation === 'friends') return { label: 'View profile', icon: 'person-outline' };
    if (relation === 'outgoing') return { label: 'Cancel friend request', icon: 'close-circle-outline' };
    if (relation === 'incoming') return { label: 'Accept friend request', icon: 'checkmark-circle-outline' };
    return { label: 'Add friend', icon: 'person-add-outline' };
  };

  const loadRelations = useCallback(async () => {
    const friends = await getMyFriends();
    setRelations(Object.fromEntries(friends.map(f => [f.user_id, f.relation])));
  }, []);

  const load = useCallback(async (which: TabKey, whichScope: Scope) => {
    setLoading(true);
    const friendsOnly = whichScope === 'friends';
    loadRelations();
    if (which === 'level') {
      const [entries, mine] = await Promise.all([getLevelLeaderboard(50, friendsOnly), getMyLevelRank()]);
      setLevelEntries(entries);
      setMyLevelRank(mine);
    } else if (which === 'strength') {
      const [entries, mine] = await Promise.all([getStrengthLeaderboard(50, friendsOnly), getMyStrengthRank()]);
      setStrengthEntries(entries);
      setMyStrengthRank(mine);
    } else if (which === 'cardio') {
      const [entries, mine] = await Promise.all([getCardioLeaderboard(50, friendsOnly), getMyCardioRank()]);
      setCardioEntries(entries);
      setMyCardioRank(mine);
    } else {
      const [entries, mine] = await Promise.all([getStreakLeaderboard(50, friendsOnly), getMyStreakRank()]);
      setStreakEntries(entries);
      setMyStreakRank(mine);
    }
    setLoading(false);
  }, [loadRelations]);

  useFocusEffect(useCallback(() => { load(tab, scope); }, [tab, scope, load]));

  const activeTabDef = TABS.find(t => t.key === tab)!;
  const rows: Row[] =
    tab === 'level' ? levelEntries :
    tab === 'strength' ? strengthEntries :
    tab === 'cardio' ? cardioEntries : streakEntries;
  const myRank =
    tab === 'level' ? myLevelRank :
    tab === 'strength' ? myStrengthRank :
    tab === 'cardio' ? myCardioRank : myStreakRank;
  const myRankInList = rows.some(r => r.user_id === user?.id);
  // They haven't chosen to be on the public boards (Settings > Privacy).
  const hidden = profile?.show_on_leaderboard === false;
  // In Friends view, a board with only you on it means you haven't added anyone yet.
  const noFriendsYet = scope === 'friends' && rows.every(r => r.user_id === user?.id);

  const renderValue = (row: Row) => {
    if (tab === 'level') {
      const r = row as LevelLeaderboardEntry;
      return `Lv ${r.level} · ${r.total_xp.toLocaleString()} XP`;
    }
    if (tab === 'streak') {
      const r = row as StreakLeaderboardEntry;
      return `${r.current_streak} day${r.current_streak === 1 ? '' : 's'}`;
    }
    const r = row as LogCountLeaderboardEntry;
    return `${r.log_count.toLocaleString()} ${r.log_count === 1 ? 'session' : 'sessions'}`;
  };

  const myRankValue = () => {
    if (!myRank) return '';
    if (tab === 'level') {
      const r = myRank as MyLevelRank;
      return `Lv ${r.level} · ${r.total_xp.toLocaleString()} XP`;
    }
    if (tab === 'streak') {
      const r = myRank as MyStreakRank;
      return `${r.current_streak} day${r.current_streak === 1 ? '' : 's'}`;
    }
    const r = myRank as MyLogCountRank;
    return `${r.log_count.toLocaleString()} ${r.log_count === 1 ? 'session' : 'sessions'}`;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} activeOpacity={0.7} style={styles.backButtonRow}>
            <Ionicons name="chevron-back" size={18} color={colors.primary} />
            <Text style={styles.backButton}>Back</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.screenTitle}>Leaderboard</Text>
        <View style={styles.dividerLine} />

        {/* Tabs */}
        <View style={styles.tabRow}>
          {TABS.map(t => {
            const active = t.key === tab;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.tabButton, active && { borderColor: t.color, backgroundColor: t.color + '14' }]}
                onPress={() => setTab(t.key)}
                activeOpacity={0.7}
              >
                <GymnixIcon name={t.icon} size={18} color={active ? t.color : colors.textMuted} />
                <Text style={[styles.tabLabel, active && { color: t.color, fontWeight: FONT_WEIGHTS.bold }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Everyone / Friends */}
        <View style={styles.scopeRow}>
          {(['everyone', 'friends'] as Scope[]).map(sc => {
            const active = scope === sc;
            return (
              <TouchableOpacity
                key={sc}
                style={[styles.scopeButton, active && { backgroundColor: activeTabDef.color + '22', borderColor: activeTabDef.color }]}
                onPress={() => setScope(sc)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.scopeLabel, active && { color: activeTabDef.color, fontWeight: FONT_WEIGHTS.bold }]}>
                  {sc === 'everyone' ? 'Everyone' : 'Friends'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {(tab === 'strength' || tab === 'cardio') && (
          <Text style={styles.explainer}>
            Ranked by sessions logged, not weight lifted or pace — consistency wins.
          </Text>
        )}
        {tab === 'streak' && (
          <Text style={styles.explainer}>
            Ranked by current streak, not longest ever — miss a day and you're back at 0.
          </Text>
        )}

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="small" color={colors.primary} />
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>No one's on this board yet.</Text>
          </View>
        ) : (
          <View style={styles.card}>
            {rows.map((row, i) => {
              const isMe = row.user_id === user?.id;
              return (
                <View key={row.user_id}>
                  {i > 0 && <View style={styles.rowDivider} />}
                  <View style={[styles.row, isMe && { backgroundColor: activeTabDef.color + '10' }]}>
                    <Text style={[styles.rank, { color: medalColor(colors, row.rnk) }]}>#{row.rnk}</Text>
                    <Avatar path={row.avatar_path} name={row.full_name ?? row.username} size={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>
                        {displayName(row)}{isMe ? ' (You)' : ''}
                      </Text>
                      {!isMe && relations[row.user_id] === 'friends' && scope === 'everyone' && (
                        <Text style={styles.friendTag}>Friend</Text>
                      )}
                    </View>
                    <Text style={styles.value}>{renderValue(row)}</Text>
                    {!isMe && (
                      <TouchableOpacity
                        onPress={() => setActionRow(row)}
                        activeOpacity={0.7}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        accessibilityRole="button"
                        accessibilityLabel={`More options for ${displayName(row, 'this user')}`}
                      >
                        <Ionicons name="ellipsis-horizontal" size={16} color={colors.textMuted} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {!loading && noFriendsYet && (
          <TouchableOpacity style={styles.card} onPress={() => router.push('/friends')} activeOpacity={0.8}>
            <View style={styles.row}>
              <GymnixIcon name="friends" size={22} color={activeTabDef.color} />
              <Text style={[styles.name, { flex: 1 }]}>Add friends to compete with them here</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
          </TouchableOpacity>
        )}

        {!loading && scope === 'everyone' && hidden && (
          <TouchableOpacity style={styles.card} onPress={() => router.push('/settings')} activeOpacity={0.8}>
            <View style={styles.row}>
              <Ionicons name="eye-off-outline" size={20} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>You're not on this board</Text>
                <Text style={styles.value}>Only friends can see your progress. Change it in Settings.</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
          </TouchableOpacity>
        )}

        {/* Pinned "your rank" card when you're outside the visible top 50 */}
        {!loading && scope === 'everyone' && !hidden && myRank && !myRankInList && (
          <>
            <Text style={styles.sectionTitle}>Your rank</Text>
            <View style={[styles.card, { borderColor: activeTabDef.color }]}>
              <View style={styles.row}>
                <Text style={[styles.rank, { color: activeTabDef.color }]}>#{myRank.rnk}</Text>
                <Avatar path={profile?.avatar_path} name={profile?.full_name} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{profile?.full_name || 'You'} (You)</Text>
                </View>
                <Text style={styles.value}>{myRankValue()}</Text>
              </View>
            </View>
          </>
        )}

      </ScrollView>

      <UserActionSheet
        user={actionRow}
        onClose={() => setActionRow(null)}
        onBlocked={removeFromLists}
        friendAction={actionRow ? { ...friendActionLabel(actionRow), onPress: () => handleFriendAction(actionRow) } : undefined}
      />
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

  tabRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
  },
  tabLabel: { fontSize: FONT_SIZES.sm, color: colors.textMuted },
  explainer: {
    fontSize: FONT_SIZES.xs,
    color: colors.textMuted,
    marginBottom: SPACING.lg,
    lineHeight: 16,
  },

  loadingWrap: { paddingVertical: SPACING.xxxl, alignItems: 'center' },
  emptyText: { fontSize: FONT_SIZES.sm, color: colors.textMuted, textAlign: 'center' },

  card: {
    ...CARD.default,
    ...SHADOWS.purple,
    marginBottom: SPACING.lg,
    padding: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  rowDivider: { height: 1, backgroundColor: colors.borderDefault },
  rank: {
    width: 34,
    fontSize: FONT_SIZES.sm,
    fontWeight: FONT_WEIGHTS.black,
  },
  name: {
    fontSize: FONT_SIZES.sm,
    color: colors.textPrimary,
    fontWeight: FONT_WEIGHTS.medium,
  },
  value: {
    fontSize: FONT_SIZES.xs,
    color: colors.textSecondary,
    fontWeight: FONT_WEIGHTS.bold,
  },

  scopeRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  scopeButton: {
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: RADIUS.full,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.lg,
  },
  scopeLabel: { fontSize: FONT_SIZES.xs, color: colors.textMuted },
  friendTag: { fontSize: FONT_SIZES.xs, color: colors.neonGreen, marginTop: 1 },
  });
}
