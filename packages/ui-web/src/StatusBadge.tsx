import React from 'react';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export interface StatusBadgeProps {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'brand';
  children: React.ReactNode;
}

export function StatusBadge({ tone = 'neutral', children }: StatusBadgeProps) {
  const palette: Record<NonNullable<StatusBadgeProps['tone']>, React.CSSProperties> = {
    neutral: { backgroundColor: PHILPZO_COLORS.warmIvory, color: PHILPZO_COLORS.charcoal },
    success: { backgroundColor: '#E6F4ED', color: PHILPZO_COLORS.success },
    warning: { backgroundColor: '#FDF3E3', color: PHILPZO_COLORS.warning },
    danger: { backgroundColor: '#FCEAEA', color: PHILPZO_COLORS.danger },
    brand: { backgroundColor: PHILPZO_COLORS.burgundy, color: PHILPZO_COLORS.white },
  };

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '0.2rem 0.6rem',
        borderRadius: '999px',
        fontSize: '0.75rem',
        fontWeight: 600,
        letterSpacing: '0.02em',
        ...palette[tone],
      }}
    >
      {children}
    </span>
  );
}
