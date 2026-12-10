import React from 'react';
import { PHILPZO_BRAND, PHILPZO_COLORS } from '@philpzo/design-tokens';

export interface BrandShellProps {
  portalTitle: string;
  realmLabel: string;
  subtitle?: string;
  navLinks?: Array<{ href: string; label: string }>;
  children: React.ReactNode;
}

export function BrandShell({
  portalTitle,
  realmLabel,
  subtitle,
  navLinks = [],
  children,
}: BrandShellProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: PHILPZO_COLORS.warmIvory,
        color: PHILPZO_COLORS.charcoal,
        fontFamily: 'var(--font-sans, "Plus Jakarta Sans", system-ui, sans-serif)',
      }}
    >
      <div
        role="status"
        style={{
          backgroundColor: PHILPZO_COLORS.charcoal,
          color: PHILPZO_COLORS.warmIvory,
          fontSize: '0.75rem',
          padding: '0.4rem 1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <span>
          <strong>{PHILPZO_BRAND.productName}</strong> — Development Build (No live commercial
          claims)
        </span>
        <span style={{ fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)' }}>
          REALM: {realmLabel.toUpperCase()}
        </span>
      </div>

      <header
        style={{
          backgroundColor: PHILPZO_COLORS.burgundy,
          color: PHILPZO_COLORS.white,
          borderBottom: `3px solid ${PHILPZO_COLORS.antiqueGold}`,
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            padding: '1rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem' }}>
              <span
                style={{
                  fontFamily: 'var(--font-display, "Cormorant Garamond", Georgia, serif)',
                  fontSize: '1.65rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                }}
              >
                {PHILPZO_BRAND.company}
              </span>
              <span
                style={{
                  fontSize: '0.8rem',
                  color: PHILPZO_COLORS.antiqueGold,
                  fontWeight: 600,
                }}
              >
                {portalTitle}
              </span>
            </div>
            {subtitle ? (
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', opacity: 0.9 }}>{subtitle}</p>
            ) : null}
          </div>

          {navLinks.length > 0 ? (
            <nav aria-label={`${portalTitle} navigation`}>
              <ul
                style={{
                  display: 'flex',
                  listStyle: 'none',
                  margin: 0,
                  padding: 0,
                  gap: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                {navLinks.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      style={{
                        color: PHILPZO_COLORS.white,
                        textDecoration: 'none',
                        fontSize: '0.9rem',
                        fontWeight: 500,
                        padding: '0.35rem 0.6rem',
                        borderRadius: '0.375rem',
                      }}
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </header>

      <main
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '2rem 1.5rem',
        }}
      >
        {children}
      </main>
    </div>
  );
}
