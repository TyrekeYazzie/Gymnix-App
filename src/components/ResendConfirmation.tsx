import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { EMAIL_CONFIRMED_URL } from '@/constants/links';
import { FONT_SIZES, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

// Supabase refuses a second email to the same address within 60 seconds.
const COOLDOWN_SECONDS = 60;

/** "Resend confirmation email" link. `startOnCooldown` is for right after sign-up, which just sent one. */
export default function ResendConfirmation({ email, startOnCooldown = false }: { email: string; startOnCooldown?: boolean }) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [secondsLeft, setSecondsLeft] = useState(startOnCooldown ? COOLDOWN_SECONDS : 0);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');

  const coolingDown = secondsLeft > 0;
  useEffect(() => {
    if (!coolingDown) return;
    const timer = setInterval(() => setSecondsLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [coolingDown]);

  const handleResend = async () => {
    setSending(true);
    setMessage('');
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: EMAIL_CONFIRMED_URL },
      });
      if (!error) {
        setMessage('If this address still needs confirming, a new link is on its way.');
        setSecondsLeft(COOLDOWN_SECONDS);
      } else if (error.status === 429) {
        setMessage('Please wait a minute before asking for another email.');
        setSecondsLeft(COOLDOWN_SECONDS);
      } else {
        setMessage("Couldn't send the email. Check your connection and try again.");
      }
    } catch {
      setMessage("Couldn't send the email. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const disabled = sending || coolingDown;
  return (
    <View style={{ marginBottom: SPACING.md }}>
      {message ? (
        <Text style={{ color: colors.textSecondary, fontSize: FONT_SIZES.sm, marginBottom: SPACING.xs }}>{message}</Text>
      ) : null}
      <TouchableOpacity
        onPress={handleResend}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        style={{ paddingVertical: SPACING.sm }}
      >
        <Text style={{ color: disabled ? colors.textMuted : colors.primary, fontSize: FONT_SIZES.sm }}>
          {sending ? 'Sending…' : coolingDown ? `Resend email in ${secondsLeft}s` : 'Resend confirmation email'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
