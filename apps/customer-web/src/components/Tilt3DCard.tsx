'use client';

import React, { useEffect, useRef, useState } from 'react';

export function Tilt3DCard({
  children,
  className = '',
  style,
  maxTilt = 8,
  glare = true,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  maxTilt?: number;
  glare?: boolean;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => {
      const matches = mediaQuery.matches;
      setReducedMotion(matches);
      if (matches && cardRef.current) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        cardRef.current.removeAttribute('data-tilting');
        cardRef.current.style.transform = '';
        cardRef.current.style.setProperty('--glare-opacity', '0');
      }
    };

    syncPreference();
    mediaQuery.addEventListener('change', syncPreference);
    return () => {
      mediaQuery.removeEventListener('change', syncPreference);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const node = cardRef.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const rotateX = (0.5 - py) * 2 * maxTilt;
    const rotateY = (px - 0.5) * 2 * maxTilt;
    const glareX = `${(px * 100).toFixed(1)}%`;
    const glareY = `${(py * 100).toFixed(1)}%`;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const target = cardRef.current;
      if (!target) return;
      target.setAttribute('data-tilting', 'true');
      target.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(6px)`;
      target.style.setProperty('--glare-x', glareX);
      target.style.setProperty('--glare-y', glareY);
      target.style.setProperty('--glare-opacity', '1');
    });
  };

  const handleMouseLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const node = cardRef.current;
    if (!node) return;

    node.setAttribute('data-tilting', 'false');
    node.style.setProperty('--glare-opacity', '0');
    if (!reducedMotion) {
      node.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0px)';
    } else {
      node.style.transform = '';
    }
  };

  const mergedClassName = className ? `tilt-3d-shell ${className}` : 'tilt-3d-shell';

  return (
    <div
      ref={cardRef}
      className={mergedClassName}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transformStyle: 'preserve-3d',
        transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease, border-color 0.25s ease',
        ...style,
      }}
    >
      {children}
      {glare && !reducedMotion ? <div aria-hidden="true" className="tilt-3d-glare" /> : null}
    </div>
  );
}
