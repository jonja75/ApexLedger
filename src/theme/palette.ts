import type { Status } from '../lib/targets.ts';

export const palette = {
  dark: {
    bg: '#07090C',
    card: '#11151A',
    cardRaised: '#171C22',
    border: '#232A33',
    track: '#1D232B',
    text: '#F4F6F8',
    textMuted: '#8A94A3',
    emerald: '#34D399',
    amber: '#FBBF24',
    rose: '#FB7185',
    sky: '#38BDF8',
    neutral: '#5B6573',
  },
  light: {
    bg: '#F2F2F7',
    card: '#FFFFFF',
    cardRaised: '#FFFFFF',
    border: '#E5E5EA',
    track: '#E9E9EF',
    text: '#0B0D10',
    textMuted: '#6B7280',
    emerald: '#059669',
    amber: '#D97706',
    rose: '#E11D48',
    sky: '#0284C7',
    neutral: '#9CA3AF',
  },
} as const;

export type Palette = (typeof palette)['dark' | 'light'];

export function statusColor(p: Palette, s: Status): string {
  return s === 'good' ? p.emerald : s === 'warn' ? p.amber : s === 'over' ? p.rose : p.neutral;
}
