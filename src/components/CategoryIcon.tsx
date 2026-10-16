import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import GymnixIcon from '@/components/GymnixIcon';
import { isGymnixIcon } from '@/constants/gymnixIcons';
import { WorkoutCategory } from '@/constants/workoutCategories';

interface Props {
  icon: WorkoutCategory['icon'];
  size: number;
  color: string;
}

// Muscle-group icon: the Gymnix set where we have one, Ionicons for the rest.
export default function CategoryIcon({ icon, size, color }: Props) {
  return isGymnixIcon(icon)
    ? <GymnixIcon name={icon} size={size} color={color} />
    : <Ionicons name={icon} size={size} color={color} />;
}
