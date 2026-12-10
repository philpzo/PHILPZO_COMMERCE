import { describe, expect, it } from 'vitest';
import { Button, StatePanel, StatusBadge } from './index.js';

describe('ui-web exports', () => {
  it('exports accessible UI primitives', () => {
    expect(typeof Button).toBe('function');
    expect(typeof StatePanel).toBe('function');
    expect(typeof StatusBadge).toBe('function');
  });
});
