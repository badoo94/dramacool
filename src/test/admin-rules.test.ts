import { describe, expect, it } from 'vitest';
import { safePaymentUrl, sourceVisible } from '@/lib/settings';
describe('admin visibility and payment links', () => {
  it('global API and manual switches hide their own source only', () => {
    const settings = { api_visible: false, manual_visible: true };
    expect(sourceVisible('apishort', settings)).toBe(false);
    expect(sourceVisible('manual', settings)).toBe(true);
  });
  it('accepts only HTTPS payment links', () => {
    expect(safePaymentUrl('https://pay.example/checkout')).toBe('https://pay.example/checkout');
    expect(safePaymentUrl('javascript:alert(1)')).toBeNull();
    expect(safePaymentUrl('http://pay.example')).toBeNull();
  });
});
