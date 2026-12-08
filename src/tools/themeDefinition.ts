import { z } from 'zod';

const colorPair = z.object({
  light: z.string().trim().min(1).max(100).describe('Color used in light mode; hex is recommended.'),
  dark: z.string().trim().min(1).max(100).describe('Color used in dark mode; hex is recommended.'),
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
  border: legacy.border.shape.colors.omit({ default: true, disabled: true }).extend({ strong: colorPair }),
  systemStatus: legacy.systemStatus.shape.colors,
  surface: legacy.surface.shape.colors,
});

const item = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(50),
  locked: z.boolean().optional(),
});
const offset = z.number().min(-999).max(999);
const size = z.number().min(0).max(999);
const lists = {
  borderRadius: z.array(item.extend({ value: size })).max(100).optional(),
  shadows: z.array(item.extend({ x: offset, y: offset, blur: size, spread: offset, color: colorPair })).max(100).optional(),
};

export const themeDefinition = z.union([
  legacyThemeDefinition.extend({ version: z.literal(2).optional(), ...lists }),
  legacyThemeDefinition.partial().extend({
    version: z.literal(2).optional(), colors, ...lists,
    text: legacy.text.partial().optional(),
    border: legacy.border.partial().optional(),
  }),
]);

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
  if (!('colors' in def) && !def.borderRadius && !def.shadows && !def.version) return def;
  const oldServer = themes.some(t => t.definition?.brand) && !themes.some(t => t.definition?.colors || t.definition?.version === 2);
  if (oldServer && (def.borderRadius || def.shadows || ('colors' in def && def.colors.text.onSolid))) {
    throw new Error('This workspace exposes legacy themes. Named border radii, shadows and onSolid require theme v2.');
  }
  const { version, borderRadius, shadows, ...rest } = def;
  if (!('colors' in rest)) return oldServer ? rest : def;
  const { colors: palette } = rest;
  const before = stored?.definition as Partial<Legacy> | undefined;
  const { onSolid, ...textColors } = palette.text;
  const { strong, ...borderColors } = palette.border;
  const groups = {
    brand: { colors: palette.brand },
    text: { font: rest.text?.font ?? before?.text?.font ?? defaults.text.font, colors: textColors },
    border: { radius: rest.border?.radius ?? before?.border?.radius ?? defaults.border.radius,
      colors: { default: strong, ...borderColors } },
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
