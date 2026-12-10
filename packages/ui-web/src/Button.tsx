import React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  asChild?: boolean;
}

export function Button({
  variant = 'primary',
  asChild = false,
  disabled,
  style,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';

  const variantStyle: Record<NonNullable<ButtonProps['variant']>, React.CSSProperties> = {
    primary: {
      backgroundColor: PHILPZO_COLORS.burgundy,
      color: PHILPZO_COLORS.white,
      border: `1px solid ${PHILPZO_COLORS.burgundy}`,
    },
    secondary: {
      backgroundColor: PHILPZO_COLORS.white,
      color: PHILPZO_COLORS.burgundy,
      border: `1px solid ${PHILPZO_COLORS.burgundy}`,
    },
    ghost: {
      backgroundColor: 'transparent',
      color: PHILPZO_COLORS.charcoal,
      border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
    },
    danger: {
      backgroundColor: PHILPZO_COLORS.danger,
      color: PHILPZO_COLORS.white,
      border: `1px solid ${PHILPZO_COLORS.danger}`,
    },
  };

  return (
    <Comp
      disabled={disabled}
      aria-disabled={disabled || undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        padding: '0.625rem 1.125rem',
        borderRadius: '0.5rem',
        fontWeight: 600,
        fontSize: '0.9rem',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        transition: 'opacity 150ms ease',
        ...variantStyle[variant],
        ...style,
      }}
      {...props}
    >
      {children}
    </Comp>
  );
}
