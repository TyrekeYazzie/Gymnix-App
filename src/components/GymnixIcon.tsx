import React from 'react';
import { ColorValue, StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GYMNIX_FILLED_ICONS, GYMNIX_ICONS, GymnixIconName } from '@/constants/gymnixIcons';

interface Props {
  name: GymnixIconName;
  size?: number;
  color: ColorValue;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
}

// Drop-in for the Ionicons glyphs the app's own concepts used (tabs, log
// types, cardio, meals, progress, muscle groups): same size/color props,
// drawn from constants/gymnixIcons.ts. strokeWidth only affects the outline
// icons; the filled ones carry their line weight in the shape.
export default function GymnixIcon({ name, size = 24, color, strokeWidth = 2, style }: Props) {
  if (name in GYMNIX_FILLED_ICONS) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
        <Path d={GYMNIX_FILLED_ICONS[name as keyof typeof GYMNIX_FILLED_ICONS]} fill={color} fillRule="evenodd" />
      </Svg>
    );
  }
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      {GYMNIX_ICONS[name as keyof typeof GYMNIX_ICONS].map((d, i) => <Path key={i} d={d} />)}
    </Svg>
  );
}
