'use client';

import React, { useState } from 'react';
import Link from 'next/link';

export interface CinematicFlipStageProps {
  imageSrc: string | null;
  imageAlt: string;
  videoUrl?: string | null;
  title: string;
  subtitle?: string;
  badgeText?: string;
  priceLabel?: string;
  etaLabel?: string;
  ratingLabel?: string;
  highlights?: string[];
  accentTone?: 'quick' | 'marketplace' | 'gold';
  aspectRatio?: string;
  maxHeight?: string;
  href?: string;
  compact?: boolean;
  ctaLabel?: string;
  onCtaClick?: () => void;
}

interface AccentTheme {
  backdrop: string;
  pillBg: string;
  pillBorder: string;
  chipBorder: string;
  ctaBg: string;
  ctaColor: string;
  dotColor: string;
}

const ACCENT_THEMES: Record<'quick' | 'marketplace' | 'gold', AccentTheme> = {
  quick: {
    backdrop: 'linear-gradient(155deg, #071f15 0%, #0d3626 48%, #061810 100%)',
    pillBg: 'rgba(12, 122, 72, 0.86)',
    pillBorder: 'rgba(110, 231, 183, 0.48)',
    chipBorder: 'rgba(110, 231, 183, 0.42)',
    ctaBg: '#10b981',
    ctaColor: '#042317',
    dotColor: '#34d399',
  },
  marketplace: {
    backdrop: 'linear-gradient(155deg, #1d0c14 0%, #3c1829 48%, #15090e 100%)',
    pillBg: 'rgba(85, 38, 58, 0.88)',
    pillBorder: 'rgba(214, 168, 75, 0.5)',
    chipBorder: 'rgba(214, 168, 75, 0.45)',
    ctaBg: '#d6a84b',
    ctaColor: '#22160c',
    dotColor: '#d6a84b',
  },
  gold: {
    backdrop: 'linear-gradient(155deg, #1d1508 0%, #3d2c10 48%, #161006 100%)',
    pillBg: 'rgba(140, 103, 24, 0.9)',
    pillBorder: 'rgba(245, 212, 135, 0.56)',
    chipBorder: 'rgba(245, 212, 135, 0.48)',
    ctaBg: '#d6a84b',
    ctaColor: '#22160c',
    dotColor: '#f5d487',
  },
};

function OrbitReelIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  );
}

function FlipBackIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="9 14 4 9 9 4" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

export function CinematicFlipStage({
  imageSrc,
  imageAlt,
  videoUrl,
  title,
  subtitle,
  badgeText,
  priceLabel,
  etaLabel,
  ratingLabel,
  highlights,
  accentTone = 'marketplace',
  aspectRatio = '1 / 1',
  maxHeight,
  href,
  compact = false,
  ctaLabel,
  onCtaClick,
}: CinematicFlipStageProps): React.JSX.Element {
  const [isFlipped, setIsFlipped] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);

  const theme = ACCENT_THEMES[accentTone] ?? ACCENT_THEMES.marketplace;
  const visibleHighlights = (highlights ?? []).filter((item) => item.trim().length > 0).slice(0, 3);
  const monogram = title.trim().slice(0, 2).toUpperCase() || 'PZ';

  const handleFlipToBack = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setHoverPaused(false);
    setIsFlipped(true);
  };

  const handleFlipToFront = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsFlipped(false);
    setHoverPaused(true);
  };

  const handleMouseLeave = () => {
    setHoverPaused(false);
  };

  const frontVisual = imageSrc ? (
    <img src={imageSrc} alt={imageAlt} className="flip-front-img" />
  ) : (
    <div
      style={{
        width: compact ? '52%' : '44%',
        aspectRatio: '1 / 1',
        borderRadius: '999px',
        background: 'linear-gradient(145deg, rgba(85, 38, 58, 0.1), rgba(214, 168, 75, 0.18))',
        border: '1px solid rgba(214, 168, 75, 0.4)',
        display: 'grid',
        placeItems: 'center',
        fontWeight: 800,
        fontSize: compact ? '1rem' : '1.45rem',
        color: '#55263a',
        letterSpacing: '0.06em',
      }}
    >
      {monogram}
    </div>
  );

  return (
    <div
      className={`flip-3d-scene${compact ? ' flip-3d-scene--compact' : ''}`}
      data-accent={accentTone}
      data-hover-paused={hoverPaused ? 'true' : undefined}
      onMouseLeave={handleMouseLeave}
      style={{
        aspectRatio,
        maxHeight: maxHeight ?? undefined,
      }}
    >
      <div className={`flip-3d-inner${isFlipped ? ' is-flipped' : ''}`}>
        {/* Front Studio Photo Face */}
        <div className="flip-3d-face flip-3d-front">
          <div className="flip-front-shine" aria-hidden="true" />

          {!compact && badgeText ? (
            <span
              style={{
                position: 'absolute',
                top: '0.65rem',
                left: '0.65rem',
                zIndex: 3,
                padding: '0.24rem 0.56rem',
                borderRadius: '999px',
                fontSize: '0.7rem',
                fontWeight: 800,
                color: '#ffffff',
                background: theme.pillBg,
                border: `1px solid ${theme.pillBorder}`,
                boxShadow: '0 4px 12px rgba(20, 12, 16, 0.16)',
                pointerEvents: 'none',
              }}
            >
              {badgeText}
            </span>
          ) : null}

          {href ? (
            <Link href={href} className="flip-front-link" aria-label={`View ${title}`}>
              {frontVisual}
            </Link>
          ) : (
            <div className="flip-front-link">{frontVisual}</div>
          )}

          <button
            type="button"
            onClick={handleFlipToBack}
            aria-label={`Flip to 3D cinematic reel for ${title}`}
            aria-pressed={isFlipped}
            className="flip-toggle-pill float-3d-badge"
            style={{
              position: 'absolute',
              bottom: compact ? '0.42rem' : '0.65rem',
              right: compact ? '0.42rem' : '0.65rem',
            }}
          >
            <OrbitReelIcon />
            <span>3D Reel</span>
          </button>
        </div>

        {/* Back Live Cinematic Motion Face */}
        <div
          className="flip-3d-face flip-3d-back"
          style={{
            background: theme.backdrop,
            border: `1px solid ${theme.pillBorder}`,
          }}
        >
          {videoUrl ? (
            <video
              src={videoUrl}
              autoPlay
              muted
              loop
              playsInline
              className="cinematic-reel-video"
            />
          ) : imageSrc ? (
            <img
              src={imageSrc}
              alt=""
              aria-hidden="true"
              className="cinematic-kenburns-img"
            />
          ) : null}

          <div className="flip-back-scrim" aria-hidden="true" />
          <div className="reel-scan-beam" aria-hidden="true" />

          <div className="flip-back-hud">
            {/* Top HUD Row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '0.35rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  flexWrap: 'wrap',
                  minWidth: 0,
                }}
              >
                {etaLabel ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.28rem',
                      padding: compact ? '0.16rem 0.42rem' : '0.22rem 0.52rem',
                      borderRadius: '999px',
                      fontSize: compact ? '0.6rem' : '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.03em',
                      background: theme.pillBg,
                      border: `1px solid ${theme.pillBorder}`,
                      color: '#ffffff',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {accentTone === 'quick' ? (
                      <span
                        className="quick-pulse-dot"
                        style={{ width: '6px', height: '6px' }}
                        aria-hidden="true"
                      />
                    ) : null}
                    {etaLabel}
                  </span>
                ) : null}

                {badgeText ? (
                  <span
                    style={{
                      padding: compact ? '0.16rem 0.42rem' : '0.22rem 0.52rem',
                      borderRadius: '999px',
                      fontSize: compact ? '0.6rem' : '0.68rem',
                      fontWeight: 800,
                      background: 'rgba(214, 168, 75, 0.24)',
                      border: '1px solid rgba(245, 212, 135, 0.48)',
                      color: '#fef3c7',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {badgeText}
                  </span>
                ) : null}

                {ratingLabel && !compact ? (
                  <span
                    className="tabular-nums"
                    style={{
                      padding: '0.22rem 0.5rem',
                      borderRadius: '999px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      background: 'rgba(16, 10, 14, 0.62)',
                      border: '1px solid rgba(255, 255, 255, 0.22)',
                      color: '#fde68a',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {ratingLabel}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={handleFlipToFront}
                aria-label={`Show front photo of ${title}`}
                className="flip-toggle-pill flip-toggle-pill--light"
              >
                <FlipBackIcon />
                <span>{compact ? 'Front' : 'Front Photo'}</span>
              </button>
            </div>

            {/* Middle Kinetic Spec Chips */}
            {visibleHighlights.length > 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: compact ? '0.28rem' : '0.38rem',
                  alignContent: 'center',
                  overflow: 'hidden',
                  maxHeight: compact ? '3.3rem' : '4.5rem',
                }}
              >
                {visibleHighlights.map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className="kinetic-chip"
                    style={{
                      animationDelay: `${idx * 95 + 75}ms`,
                      borderColor: theme.chipBorder,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: '5px',
                        height: '5px',
                        borderRadius: '999px',
                        backgroundColor: theme.dotColor,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item}</span>
                  </span>
                ))}
              </div>
            ) : null}

            {/* Bottom Title, Price & Action Row */}
            <div style={{ display: 'grid', gap: compact ? '0.28rem' : '0.42rem', minWidth: 0 }}>
              {subtitle ? (
                <div
                  style={{
                    fontSize: compact ? '0.62rem' : '0.72rem',
                    fontWeight: 700,
                    color: '#ebd7aa',
                    letterSpacing: '0.02em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {subtitle}
                </div>
              ) : null}

              <div
                style={{
                  fontSize: compact ? '0.78rem' : '0.98rem',
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: '#ffffff',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {title}
              </div>

              {(priceLabel || ratingLabel || onCtaClick || href) ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.45rem',
                    flexWrap: 'wrap',
                    paddingTop: '0.1rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                    {priceLabel ? (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: compact ? '0.82rem' : '1.02rem',
                          fontWeight: 900,
                          color: '#f9dfa2',
                        }}
                      >
                        {priceLabel}
                      </span>
                    ) : null}
                    {compact && ratingLabel ? (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          color: '#fde68a',
                        }}
                      >
                        {ratingLabel}
                      </span>
                    ) : null}
                  </div>

                  {onCtaClick ? (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onCtaClick();
                      }}
                      className="flip-cta-btn"
                      style={{
                        backgroundColor: theme.ctaBg,
                        color: theme.ctaColor,
                      }}
                    >
                      {ctaLabel ?? 'View Details →'}
                    </button>
                  ) : href ? (
                    <Link
                      href={href}
                      onClick={(event) => event.stopPropagation()}
                      className="flip-cta-btn"
                      style={{
                        backgroundColor: theme.ctaBg,
                        color: theme.ctaColor,
                      }}
                    >
                      {ctaLabel ?? 'View Details →'}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
