import { paintsDarkCanvasInLightMode } from '../src/appSettings.js';
import { accentWarning } from '../src/themeAccent.js';
import { themeForWrite } from '../src/tools/themeDefinition.js';
import { describe, expect, it } from 'vitest';
import { definitionFromChoices, themeDefinition } from '../src/tools/manageTheme.js';

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('definitionFromChoices', () => {
  it('needs a primary', () => {
    expect(definitionFromChoices({})).toBeUndefined();
  });

  it('makes a definition the schema accepts, with the choices in it', () => {
    const definition = definitionFromChoices({ primary: '#0D9488', font: 'Manrope', radius: 10 })!;
    expect(() => themeDefinition.parse(definition)).not.toThrow();
    expect(definition.brand.colors.primary.light).toBe('#0D9488');
    expect(definition.text.font).toBe('Manrope');
    expect(definition.border.radius).toEqual({ default: 10, small: 8, large: 14 });
  });

  it('gives two accents different neutrals, not the same greys', () => {
    const teal = definitionFromChoices({ primary: '#0D9488' })!;
    const rose = definitionFromChoices({ primary: '#E11D48' })!;
    for (const pick of [
      (d: typeof teal) => d.surface.colors.appBackground.light,
      (d: typeof teal) => d.surface.colors.surface2.dark,
      (d: typeof teal) => d.border.colors.default.light,
      (d: typeof teal) => d.text.colors.primary.light,
    ]) expect(pick(teal)).not.toBe(pick(rose));
  });

  it.each(['#4F46E5', '#E11D48', '#B45309', '#059669', '#0284C7'])('keeps text readable on every surface with %s', (primary) => {
    const d = definitionFromChoices({ primary })!;
    for (const surface of Object.values(d.surface.colors)) {
      expect(contrast(d.text.colors.primary.light, surface.light)).toBeGreaterThan(7);
      expect(contrast(d.text.colors.primary.dark, surface.dark)).toBeGreaterThan(7);
    }
  });
});

describe('workspace theme formats', () => {
  const legacy = definitionFromChoices({ primary: '#703561', font: 'Georgia', radius: 11 })!;
  const pair = { light: '#191526', dark: '#dbd8e8' };
  const colors = {
    brand: legacy.brand.colors, text: { primary: pair }, border: { default: pair },
    systemStatus: legacy.systemStatus.colors, surface: legacy.surface.colors,
  };
  const modern = { version: 2 as const, colors };
  const hosts = [{ definition: modern }];

  it('accepts v2-only and mixed rows, and preserves typography and scale on update', () => {
    const input = { ...modern, borderRadius: [{ id: 'panel', name: 'panel', value: 19 }] };
    expect(themeDefinition.parse(input)).toEqual(input);
    const written = themeForWrite(input, hosts, legacy, { definition: legacy });
    expect(written).toMatchObject({ ...input, text: { font: 'Georgia' }, border: {
      radius: legacy.border.radius, colors: { default: pair } } });
    expect(themeDefinition.parse(written)).toEqual(written);
  });

  it('maps the legacy radius scale on v2 creates and preserves named items on legacy edits', () => {
    const expected = [['none', 0], ['small', 9], ['medium', 11], ['large', 15]];
    const created = themeForWrite(legacy, hosts, legacy);
    expect((created.borderRadius as Array<{id: string; value: number}>).map(r => [r.id, r.value])).toEqual(expected);
    expect(themeForWrite(legacy, hosts, legacy, hosts[0])).toBe(legacy);
    const explicit = { ...modern, border: { radius: legacy.border.radius }, borderRadius: [] };
    expect(themeForWrite(explicit, hosts, legacy).borderRadius).toEqual([]);
  });

  it('keeps legacy writes unchanged and rejects lossy v2 writes on a legacy workspace', () => {
    const old = [{ definition: legacy }];
    expect(themeForWrite(legacy, old, legacy)).toBe(legacy);
    expect(themeForWrite(modern, old, legacy)).not.toHaveProperty('colors');
    expect(() => themeForWrite({ ...modern, shadows: [] }, old, legacy)).toThrow(/legacy themes/);
    expect(themeDefinition.safeParse({ colors: { text: { onSolid: pair } } }).success).toBe(false);
    expect(themeDefinition.safeParse({ ...modern, borderRadius: [{ id: 'arch', name: 'arch', value: -1 }] }).success).toBe(false);
  });

  it('rejects ambiguous names, repeated ids and changes to existing identities before writing', () => {
    const entry = { id: 'rim', name: 'rim', value: 3 };
    const def = { ...modern, borderRadius: [entry] };
    const large = { id: 'large', name: 'large', value: 6 };
    expect(themeDefinition.safeParse({ ...modern, borderRadius: [{ ...large, name: 'Large' }] }).success).toBe(false);
    const damaged = { definition: { ...modern, borderRadius: [large, { ...large, id: 'Large' }] } };
    expect(themeForWrite({ ...modern, borderRadius: [large] }, hosts, legacy, damaged).borderRadius).toEqual([large]);
    for (const duplicate of [{ ...entry, id: 'RIM', name: 'RIM' }, { ...entry, name: 'Other' }]) {
      expect(themeDefinition.safeParse({ ...def, borderRadius: [entry, duplicate] }).success).toBe(false);
    }
    expect(() => themeForWrite({ ...def, borderRadius: [{ ...entry, name: 'rimII' }] }, hosts, legacy, { definition: def }))
      .toThrow(/id must be its name/);
    // Omitted custom items can be replaced by a new item with its own identity.
    const replacement = { ...entry, id: 'rim_2', name: 'rim_2' };
    expect(themeForWrite({ ...def, borderRadius: [replacement] }, hosts, legacy, { definition: def }).borderRadius)
      .toEqual([replacement]);
    expect(themeForWrite({ ...def, borderRadius: [{ ...entry, value: 7 }] }, hosts, legacy, { definition: def }))
      .toMatchObject({ borderRadius: [{ ...entry, value: 7 }] });
  });

  it.each(['300', 'Card large', '_edge', 'card-lift'])('explains invalid shadow name %s', (name) => {
    const shadow = { id: name, name, x: 0, y: 2, blur: 4, spread: 0, color: pair };
    expect(() => themeDefinition.parse({ ...modern, shadows: [shadow] }))
      .toThrow(/letters, digits and _, starting with a letter/);
  });

  it('requires an exact id and permits case-sensitive custom names with underscores', () => {
    const shadow = { id: 'sidePanel_2', name: 'sidePanel_2', x: 0, y: 1, blur: 2, spread: 0, color: pair };
    expect(themeDefinition.parse({ ...modern, shadows: [shadow] }).shadows).toEqual([shadow]);
    expect(() => themeDefinition.parse({ ...modern, shadows: [{ ...shadow, id: 'sidepanel_2' }] }))
      .toThrow(/id must be its name/);
  });

  it('round-trips typography and mirrors the family for servers with the earlier schema', () => {
    const picked = { ...modern, typography: { fontFamily: 'IBM Plex Sans' } };
    expect(themeDefinition.parse(picked)).toEqual(picked);
    expect(themeForWrite(modern, [{ definition: picked }], legacy, { definition: picked }).text)
      .toMatchObject({ font: 'IBM Plex Sans' });
    const latest = [{ definition: picked }];
    expect(themeForWrite(picked, latest, legacy)).toMatchObject({
      typography: picked.typography, text: { font: 'IBM Plex Sans' },
    });
    for (const rows of [hosts, [{ definition: legacy }]]) {
      const saved = themeForWrite(picked, rows, legacy);
      expect(saved).not.toHaveProperty('typography');
      expect(saved.text).toMatchObject({ font: 'IBM Plex Sans' });
    }
    const historical = { ...picked, typography: { fontFamily: 'Georgia' } };
    expect(themeForWrite(historical, latest, legacy)).toHaveProperty('typography.fontFamily', 'Georgia');
    expect(() => themeForWrite(historical, [], legacy)).toThrow(/does not advertise typography/);
    const prePicker = themeForWrite(historical, latest, legacy, { definition: legacy });
    expect(prePicker).not.toHaveProperty('typography');
    expect(prePicker.text).toMatchObject({ font: 'Georgia' });
    const edit = themeForWrite(historical, latest, legacy, { definition: historical });
    expect(edit).not.toHaveProperty('typography');
    expect(edit.text).toMatchObject({ font: 'Georgia' });
  });

  it('reserves Custom and counts omitted built-ins towards the saved list limit', () => {
    const entry = { id: 'arch', name: 'arch', value: 8 };
    for (const item of [{ ...entry, id: 'custom', name: 'custom' }, { ...entry, id: 'Custom', name: 'Custom' }]) {
      expect(themeDefinition.safeParse({ ...modern, borderRadius: [item] }).success).toBe(false);
    }
    const radii = Array.from({ length: 97 }, (_, i) => ({ id: 'r' + i, name: 'r' + i, value: i }));
    expect(themeDefinition.safeParse({ ...modern, borderRadius: radii.slice(1) }).success).toBe(true);
    expect(themeDefinition.safeParse({ ...modern, borderRadius: radii }).success).toBe(false);
  });

  it('uses the active v2 palette for canvas mode and accent inspection', () => {
    const definition = { ...legacy, colors: { ...colors, brand: { primary: { light: '#222222' } },
      surface: { appBackground: { light: '#151118' } } } };
    expect(paintsDarkCanvasInLightMode(definition)).toBe(true);
    expect(accentWarning(definition)).toContain('#222222');
  });
});
