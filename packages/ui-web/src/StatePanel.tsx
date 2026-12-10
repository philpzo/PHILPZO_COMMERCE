import React from 'react';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { Button } from './Button.js';

export type UiViewState = 'loading' | 'empty' | 'error' | 'permission-denied' | 'success';

export interface StatePanelProps {
  state: UiViewState;
  title: string;
  description: string;
  onRetry?: () => void;
  actionHref?: string;
  actionLabel?: string;
}

export function StatePanel({
  state,
  title,
  description,
  onRetry,
  actionHref,
  actionLabel,
}: StatePanelProps) {
  const accentColor =
    state === 'error' || state === 'permission-denied'
      ? PHILPZO_COLORS.danger
      : state === 'success'
        ? PHILPZO_COLORS.success
        : state === 'loading'
          ? PHILPZO_COLORS.antiqueGoldAccessible
          : PHILPZO_COLORS.burgundy;

  return (
    <section
      role={state === 'error' || state === 'permission-denied' ? 'alert' : 'status'}
      aria-busy={state === 'loading' || undefined}
      style={{
        backgroundColor: PHILPZO_COLORS.white,
        border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
        borderLeft: `4px solid ${accentColor}`,
        borderRadius: '0.75rem',
        padding: '1.25rem 1.5rem',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '1.05rem', color: PHILPZO_COLORS.charcoal }}>{title}</h2>
      <p
        style={{ margin: '0.45rem 0 0', color: PHILPZO_COLORS.charcoalMuted, fontSize: '0.92rem' }}
      >
        {description}
      </p>
      {state === 'loading' ? (
        <div
          aria-hidden="true"
          style={{
            marginTop: '0.85rem',
            height: '0.75rem',
            width: '60%',
            borderRadius: '999px',
            backgroundColor: PHILPZO_COLORS.warmIvory,
          }}
        />
      ) : null}
      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
        {onRetry ? (
          <Button type="button" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        ) : null}
        {actionHref && actionLabel ? (
          <Button asChild variant="primary">
            <a href={actionHref} style={{ textDecoration: 'none' }}>
              {actionLabel}
            </a>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
