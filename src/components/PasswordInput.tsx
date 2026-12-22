import React, { useState } from 'react';
import { StyleProp, StyleSheet, TextInput, TextInputProps, TextStyle, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/context/ThemeContext';

type Props = Omit<TextInputProps, 'secureTextEntry' | 'style'> & { style?: StyleProp<TextStyle> };

/** A password field with an eye button that shows or hides what was typed. Always starts hidden. */
export default function PasswordInput({ style, ...inputProps }: Props) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [visible, setVisible] = useState(false);
  // The margin goes on the wrapper, so the eye centres on the field itself.
  const { marginBottom, ...inputStyle } = StyleSheet.flatten(style) ?? {};

  return (
    <View style={{ marginBottom }}>
      <TextInput
        {...inputProps}
        style={[inputStyle, styles.input]}
        secureTextEntry={!visible}
        // While visible it's an ordinary text field to the keyboard, which
        // would otherwise capitalize, correct or learn the password.
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <TouchableOpacity
        style={styles.toggle}
        onPress={() => setVisible(v => !v)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
      >
        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { paddingRight: 52 },
  toggle: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
});
