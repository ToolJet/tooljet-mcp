import { z } from 'zod';

const colorPair = z.object({
  light: z.string().trim().min(1).max(100),
  dark: z.string().trim().min(1).max(100),
}).strict();

export const legacyThemeDefinition = z.object({
  brand: z.object({
    colors: z.object({
      primary: colorPair,
      secondary: colorPair.optional(),
      tertiary: colorPair.optional(),
    }).strict(),
  }).strict(),
  text: z.object({
    font: z.string().trim().min(1).max(200),
    colors: z.object({
      primary: colorPair,
      placeholder: colorPair.optional(),
      disabled: colorPair.optional(),
    }).strict(),
  }).strict(),
  border: z.object({
    radius: z.object({
      default: z.number().nonnegative(),
      small: z.number().nonnegative(),
      large: z.number().nonnegative(),
    }).strict(),
    colors: z.object({
      default: colorPair,
      weak: colorPair.optional(),
      disabled: colorPair.optional(),
    }).strict(),
  }).strict(),
  systemStatus: z.object({
    colors: z.object({
      success: colorPair,
      error: colorPair.optional(),
      warning: colorPair.optional(),
    }).strict(),
  }).strict(),
  surface: z.object({
    colors: z.object({
      appBackground: colorPair,
      surface1: colorPair,
      surface2: colorPair,
      surface3: colorPair,
    }).strict(),
  }).strict(),
}).strict();

const legacy = legacyThemeDefinition.shape;
const colors = z.strictObject({
  brand: legacy.brand.shape.colors,
  text: legacy.text.shape.colors.omit({ disabled: true }).extend({ onSolid: colorPair.optional() }),
  border: legacy.border.shape.colors.omit({ disabled: true }),
  systemStatus: legacy.systemStatus.shape.colors,
  surface: legacy.surface.shape.colors,
});

const item = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(50).describe('Must equal id. Use letters, digits and _, starting with a letter.'),
  locked: z.boolean().optional(),
});
const offset = z.number().min(-999).max(999);
const size = z.number().min(0).max(999);
const lists = {
  borderRadius: z.array(item.extend({ value: size })).max(100).optional(),
  shadows: z.array(item.extend({ x: offset, y: offset, blur: size, spread: offset, color: colorPair })).max(100).optional(),
};

type NamedItem = { id: string; name: string };
const builtInNames = {
  borderRadius: ['none', 'small', 'medium', 'large'],
  shadows: ['none', 'b100', 'b200', 'b300', 'b400', 'b500'],
} as const;

function itemListError(key: keyof typeof builtInNames, incoming?: NamedItem[], stored?: unknown): string | undefined {
  if (!incoming) return;
  const builtIns: readonly string[] = builtInNames[key];
  const itemType = key === 'borderRadius' ? 'border radius' : 'box shadow';
  const namesById = new Map<string, string>();
  if (Array.isArray(stored)) {
    for (const entry of stored) {
      if (typeof entry?.id === 'string' && typeof entry.name === 'string' && !namesById.has(entry.id)) {
        namesById.set(entry.id, entry.name);
      }
    }
  }
  const normalize = (name: string) => name.trim().toLowerCase();
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const { id, name } of incoming) {
    const normalized = normalize(name);
    if (id === 'custom' || normalized === 'custom') return `"Custom" is reserved for a widget's own ${key} value.`;
    if (!normalized || !id.trim()) return `${key} items need a nonempty id and name.`;
    if (seenIds.has(id)) return `Duplicate id "${id}" in ${key}.`;
    if (seenNames.has(normalized)) return `Duplicate name "${name.trim()}" in ${key}.`;
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      return `Invalid ${itemType} name "${name}": use letters, digits and _, starting with a letter.`;
    }
    if (id !== name) return `A ${itemType}'s id must be its name: "${name}", not "${id}".`;
    if (namesById.has(id) && namesById.get(id) !== name) return `Cannot rename ${key} item "${namesById.get(id)}" (id "${id}").`;
    if (builtIns.includes(normalized) && normalized !== id) return `The ${key} name "${name}" belongs to built-in id "${normalized}".`;
    seenIds.add(id);
    seenNames.add(normalized);
  }
  // Omitted built-ins are restored by the server. Omitted custom items are deleted.
  const missingBuiltIns = builtIns.filter(name => !seenIds.has(name)).length;
  if (incoming.length + missingBuiltIns > 100) return `${key} accepts at most 100 items including built-ins.`;
}

export const themeDefinition = legacyThemeDefinition.partial().extend({
  version: z.literal(2).optional(),
  typography: z.strictObject({ fontFamily: legacy.text.shape.font }).optional(),
  colors: colors.optional(),
  text: legacy.text.partial().optional(),
  border: legacy.border.partial().optional(),
  ...lists,
}).superRefine((definition, ctx) => {
  for (const key of ['borderRadius', 'shadows'] as const) {
    const error = itemListError(key, definition[key]);
    if (error) ctx.addIssue({ code: 'custom', path: [key], message: error });
  }
  if (definition.colors) return;
  const { version, colors, typography, borderRadius, shadows, ...groups } = definition;
  const parsed = legacyThemeDefinition.safeParse(groups);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
  }
}).describe('Supply complete legacy brand, text, border, systemStatus and surface groups, or a complete v2 colors palette. Colors are literal light/dark pairs.');

type Definition = z.infer<typeof themeDefinition>;
type Legacy = z.infer<typeof legacyThemeDefinition>;
type Stored = { definition?: Record<string, unknown> };

export function themeLightColor(definition: unknown, group: string, token: string): unknown {
  type Tokens = Record<string, { light?: unknown }>;
  const def = definition as { colors?: Record<string, Tokens> } & Record<string, { colors?: Tokens }>;
  return (def?.colors?.[group] ?? def?.[group]?.colors)?.[token]?.light;
}

/** Legacy calls keep their exact payload. When v2 colours are supplied, retain the typography and
 * pack radius scale on update, and materialize their legacy groups for older consumers. */
export function themeForWrite(def: Definition, themes: Stored[], defaults: Legacy, stored?: Stored): Record<string, unknown> {
  for (const key of ['borderRadius', 'shadows'] as const) {
    const error = itemListError(key, def[key], stored?.definition?.[key]);
    if (error) throw new Error(error);
  }
  const supportsV2 = themes.some(theme => theme.definition?.version === 2 || theme.definition?.colors);
  const before = stored?.definition as (Partial<Legacy> & Pick<Definition, 'typography'>) | undefined;
  const storedFamily = before?.typography?.fontFamily ?? before?.text?.font;
  if (def.typography) {
    const family = def.typography.fontFamily;
    const inherited = family === storedFamily;
    const nativeTypography = themes.some(theme => theme.definition?.typography) || !!before?.typography;
    // The first typography picker exposes this family. An older or unidentified host can
    // represent it through text.font. Other new picker selections need native validation.
    if (!nativeTypography && !inherited && family !== 'IBM Plex Sans') {
      throw new Error('This workspace does not advertise typography. Use text.font for a legacy font choice.');
    }
    const { typography, ...rest } = def;
    // Old rows may contain a family outside the current picker. Preserve the existing family
    // through the legacy mirror on an unrelated edit; let the server validate new selections.
    def = {
      ...rest, text: { ...rest.text, font: family },
      ...(nativeTypography && !inherited ? { typography } : {}),
    };
  }
  const scale = def.border?.radius;
  // Only new themes inherit the pack scale. Legacy edits to an existing theme must keep its named items.
  if (supportsV2 && !stored && !def.borderRadius && scale && Object.values(scale).every(value => value <= 999)) {
    def = { ...def, borderRadius: [
      { id: 'none', name: 'none', value: 0 },
      { id: 'small', name: 'small', value: scale.small },
      { id: 'medium', name: 'medium', value: scale.default },
      { id: 'large', name: 'large', value: scale.large },
    ] };
  }
  if (!def.colors && !def.borderRadius && !def.shadows && !def.version) return def;
  const oldServer = !supportsV2;
  if (oldServer && (def.borderRadius || def.shadows || def.colors?.text.onSolid)) {
    throw new Error('This workspace exposes legacy themes. Named border radii, shadows and onSolid require theme v2.');
  }
  const { version, borderRadius, shadows, ...rest } = def;
  if (!rest.colors) return oldServer ? rest : def;
  const { colors: palette } = rest;
  const { onSolid, ...textColors } = palette.text;
  const groups = {
    brand: { colors: palette.brand },
    text: { font: rest.text?.font ?? storedFamily ?? defaults.text.font, colors: textColors },
    border: { radius: rest.border?.radius ?? before?.border?.radius ?? defaults.border.radius,
      colors: palette.border },
    systemStatus: { colors: palette.systemStatus },
    surface: { colors: palette.surface },
  };
  if (oldServer) return groups;
  // For rows carrying both layouts the server compares each pair with the stored row to
  // decide which copy the client edited. Preserve both inputs for that reconciliation.
  return {
    ...def,
    brand: rest.brand ?? groups.brand,
    text: { ...groups.text, ...rest.text },
    border: { ...groups.border, ...rest.border },
    systemStatus: rest.systemStatus ?? groups.systemStatus,
    surface: rest.surface ?? groups.surface,
  };
}
