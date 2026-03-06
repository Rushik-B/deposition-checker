import { describe, expect, it } from 'vitest';

import { mapSpecificity } from '@/lib/utils/specificity';

describe('specificity', () => {
  it('maps exact specificity to 1.0', () => {
    expect(mapSpecificity('exact')).toBe(1);
  });

  it('maps approximate specificity to 0.6', () => {
    expect(mapSpecificity('approximate')).toBe(0.6);
  });

  it('maps vague specificity to 0.3', () => {
    expect(mapSpecificity('vague')).toBe(0.3);
  });
});
