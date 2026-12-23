import { describe, expect, it } from 'vitest';
import { detectLanguage, languageName } from '@/lib/language-detect';

describe('language detection', () => {
  it('dubbing keywords win over the text language', () => {
    expect(detectLanguage(['The CEO returns (VF)', 'She is back and he is sorry'])).toBe('Français');
    expect(detectLanguage(['Le retour du PDG', 'English dub'])).toBe('English');
  });
  it('detects the language of the synopsis with full names', () => {
    expect(detectLanguage(['Belle-mère cowgirl', 'Une cow-girl intrépide venue du Texas débarque dans le domaine pour faire face à un PDG'])).toBe('Français');
    expect(detectLanguage(['Marrying a billionaire', 'She is the heir of the family and he is a waiter'])).toBe('English');
    expect(detectLanguage(['霸道总裁'])).toBe('中文');
  });
  it('returns nothing when unclear and never an abbreviation', () => {
    expect(detectLanguage(['PDG'])).toBeUndefined();
    expect(languageName('fr')).toBe('Français');
    expect(languageName('pt-BR')).toBe('Português');
  });
});
