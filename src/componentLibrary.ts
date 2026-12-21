/* The component library an app is built in: ToolJet UI 1.0 (the native widgets) or ToolJet UI 2.0 (the Shad* types,
   composed in FlexContainers). ToolJet saves it per app version in globalSettings.componentLibrary and the components
   panel lists that library. New apps are created on 'ui2'; an app from before the setting has none, so its library is
   inferred: 'ui2' when it already holds a Shad* widget, else 'ui1' (the same rule as the ToolJet frontend's
   RightSideBar/ComponentManagerTab/componentLibrary.js). */
import { libraryPacksAll, serverLibraryPacks } from './libraryPack.js';

export type ComponentLibrary = 'ui1' | 'ui2';
export interface ResolvedComponentLibrary {
  library: ComponentLibrary;
  /** "saved": the app's own setting; "inferred": no setting, read from the widgets the app holds. */
  source: 'saved' | 'inferred';
  /** Catalog ID for the Lib_<pack>_<Component> types this version uses. */
  pack?: string;
  /** Exact picker value when it cannot be recovered from the catalog ID. */
  selection?: string;
}

/** The editor's persisted picker value and the catalog prefix used to author its components. */
export function componentLibraryChoices() {
  return serverLibraryPacks().map(p => ({
    value: p.kind === 'builtin' ? `pack:${p.pack}` : `lib:${p.libraryId}`,
    name: p.kind === 'builtin' && p.pack === 'shadcn' ? 'Rocket 2.0' : p.libraryName,
    ...(p.kind === 'builtin' && p.pack === 'shadcn' && p.libraryName !== 'Rocket 2.0' && { aliases: [p.libraryName] }),
    pack: p.prefix.slice(4, -1),
  }));
}

/**
 * A library_selection checked against the workspace's choices. A component_library or component_pack sent with it must
 * name the same library: every selection is a UI 2.0 library, so "ui2" agrees, and so does the pack ID it selects (the
 * selection's own ID or its catalog ID). The caller then saves the selection alone. Anything else would save a different
 * library and is refused. Models sent component_library "ui2" with a pack's library_selection, the pair
 * get_app_summary reports, and each was refused and retried with the selection alone (15 times in one day's builds).
 */
export function checkedLibrarySelection(value: string, library?: string, pack?: string): string {
  const choices = componentLibraryChoices();
  const choice = choices.find(item => item.value === value);
  if (!choice) {
    throw new Error(`Component library "${value}" is unavailable in this workspace. Read get_app_summary for the available choices.`);
  }
  const id = pack?.trim().toLowerCase();
  // A pack ID that is another shipped pack's own ID names that pack, even when it is also this selection's catalog ID
  // (shipped packs "polar-kit" and "polarkit" share the catalog ID "polarkit").
  const namesOther = id !== undefined && choices.some(item => item.value !== value && item.value.toLowerCase() === `pack:${id}`);
  const samePack = id === undefined || value.toLowerCase() === `pack:${id}` || (id === choice.pack.toLowerCase() && !namesOther);
  const conflicting = [
    ...(library !== undefined && library !== 'ui2' ? ['component_library'] : []),
    ...(samePack ? [] : ['component_pack']),
  ];
  if (conflicting.length) {
    throw new Error(
      `Provide only one library selection: library_selection on its own (${conflicting.join(' and ')} ` +
        `${conflicting.length > 1 ? 'name' : 'names'} a different library).`
    );
  }
  return value;
}

/** The pack a new UI 2.0 app is built with: the agent's default (MCP_AGENT_PACK), until the user picks another. Unset,
 *  it is Rocket 2.0 (shadcn): ToolJet UI 2.0's own Shad* widgets do not ship on this branch, so a UI 2.0 plan always
 *  draws in a pack. MCP_AGENT_PACK="" builds with no pack. */
export const defaultPack = (): string | undefined => {
  const raw = process.env.MCP_AGENT_PACK;
  return (raw === undefined ? 'shadcn' : raw).trim().toLowerCase() || undefined;
};

/** The globalSettings.componentLibrary an app saves: a pack's "pack:<id>" for UI 2.0, the pack asked for (create_app or
 *  update_app_settings component_pack) or else the default one. */
export const savedComponentLibrary = (library: ComponentLibrary, pack?: string): string => {
  const chosen = pack?.trim().toLowerCase() || defaultPack();
  return library === 'ui2' && chosen ? `pack:${chosen}` : library;
};

/** Retained for callers that already know a shipped pack ID. */
export const COMPONENT_PACK_DESCRIPTION =
  'A shipped component pack ID for UI 2.0. For named libraries use library_selection with a value from the workspace catalog.';

export const COMPONENT_LIBRARY_NAMES: Record<ComponentLibrary, string> = {
  ui1: 'ToolJet UI 1.0',
  ui2: 'ToolJet UI 2.0',
};

export const isUi2Type = (type: unknown): boolean => typeof type === 'string' && /^Shad[A-Z]/.test(type);
/** A component pack's widget (Lib_<pack>_<Component>): a UI 2.0 widget drawn in the pack's look. */
const isPackType = (type: unknown): boolean => typeof type === 'string' && /^Lib_[a-z0-9]+_/i.test(type);

export function resolveComponentLibrary(
  globalSettings: unknown,
  componentTypes: Iterable<unknown>,
): ResolvedComponentLibrary {
  // GET /api/apps/:id snake-cases free-form settings keys; the version endpoint keeps them camelCase.
  const settings = globalSettings as { componentLibrary?: unknown; component_library?: unknown } | undefined;
  const saved = settings?.componentLibrary ?? settings?.component_library;
  if (saved === 'ui1' || saved === 'ui2') return { library: saved, source: 'saved' };
  if (typeof saved === 'string' && saved.startsWith('pack:') && saved.length > 5) {
    const id = saved.slice(5);
    const catalogId = componentLibraryChoices().find(choice => choice.value === saved)?.pack ?? id;
    return { library: 'ui2', source: 'saved', pack: catalogId, ...(id !== catalogId && { selection: saved }) };
  }
  if (typeof saved === 'string' && saved.startsWith('lib:')) {
    const choice = componentLibraryChoices().find(item => item.value === saved);
    return { library: 'ui2', source: 'saved', selection: saved, ...(choice && { pack: choice.pack }) };
  }
  for (const type of componentTypes) if (isUi2Type(type) || isPackType(type)) return { library: 'ui2', source: 'inferred' };
  return { library: 'ui1', source: 'inferred' };
}

const styleValue = (styles: unknown, key: string): unknown => {
  const entry = (styles as Record<string, unknown> | undefined)?.[key];
  return entry && typeof entry === 'object' && 'value' in entry ? (entry as { value?: unknown }).value : entry;
};

/** Native types a UI 2.0 page composes with: FlexContainer lays it out, the Table draws in the UI 2.0 look
 *  (styles.tableLook "shadcn", set for it among UI 2.0 widgets), and the Map takes the same frame. */
function nativeFitsUi2(component: { type?: unknown; styles?: unknown }): boolean {
  if (component.type === 'FlexContainer' || component.type === 'Map') return true;
  return component.type === 'Table' && styleValue(component.styles, 'tableLook') !== 'default';
}

/** The pack a UI 2.0 app's widgets draw as: its saved pack, else on a server that ships packs (which has no Shad*
 *  widgets, lint.ts refuses them) the pack a new app is created with. Undefined on a server without packs. */
function buildPack(library: { source: string; pack?: string }): string | undefined {
  if (library.pack) return library.pack;
  return serverLibraryPacks().length ? defaultPack() : undefined;
}

/** The UI 2.0 advice for an app built with a pack: its Lib_<pack>_* types, and the dialog and side sheet it has. */
function packFix(pack: string): string {
  const components = libraryPacksAll().find((p) => p.prefix === `Lib_${pack}_`)?.components ?? {};
  const first = (...names: string[]) => names.find((name) => components[name]);
  const dialog = first('Dialog', 'Modal');
  const sheet = first('Drawer', 'Sheet');
  return (
    `Build with the app's component pack instead: types whose names start with Lib_${pack}_ (get_component_catalog ` +
    'lists them), laid out in FlexContainers; ' +
    (dialog ? `Lib_${pack}_${dialog} for dialogs; ` : '') +
    (sheet ? `Lib_${pack}_${sheet} for side sheets; ` : '') +
    'for tables ToolJet\'s Table (styles.tableLook "shadcn").'
  );
}

interface PlannedComponent {
  name?: string;
  type?: unknown;
  styles?: unknown;
}

/**
 * Warnings for a plan that adds widgets from the other library: UI 2.0 widgets to a UI 1.0 app, or native widgets
 * (other than FlexContainer, the Table and the Map) to a UI 2.0 app. A plan that quotes the user's request for the other
 * library (component_library_request) is not warned.
 */
export function componentLibraryWarnings(
  /** source "new": a plan linted without app_id, taken to be for a new app (created on UI 2.0). */
  library: ResolvedComponentLibrary | { library: ComponentLibrary; source: 'new' },
  pages: Array<{ name?: string; components?: PlannedComponent[] }> | undefined,
  request?: string,
): string[] {
  if (request?.trim()) return [];
  const selectedPack = 'pack' in library ? library.pack : undefined;
  const off = new Map<string, string[]>();
  for (const page of pages ?? []) {
    for (const component of page.components ?? []) {
      const type = String(component.type ?? '');
      // A pack widget is a UI 2.0 widget in the pack's look: in a UI 2.0 app it is not from the other library (warned,
      // a pack app's every lint said so; Together round, 2026-10-24).
      const ui2Side = isUi2Type(type) || isPackType(type);
      const mismatch = library.library === 'ui1' ? ui2Side
        : selectedPack ? !type.startsWith(`Lib_${selectedPack}_`) && !nativeFitsUi2(component) && type !== 'ModalV2'
        : !ui2Side && !nativeFitsUi2(component);
      if (!mismatch) continue;
      off.set(type, [...(off.get(type) ?? []), component.name ?? type]);
    }
  }
  if (!off.size) return [];
  const listed = [...off].map(([type, names]) => `${type} (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', ...' : ''})`).join('; ');
  const how = library.source === 'saved' ? 'its saved library'
    : library.source === 'inferred' ? 'the library its widgets imply'
    : 'new apps are; pass app_id to check the plan against an existing app';
  const appName = COMPONENT_LIBRARY_NAMES[library.library];
  const pack = library.library === 'ui2' ? buildPack(library) : undefined;
  const fix = library.library === 'ui1'
    ? 'Build with the native ToolJet types instead (Table, Chart, TextInput, DropdownV2, ModalV2, Container, ...).'
    : pack
      ? packFix(pack)
      : 'Build with the UI 2.0 types instead: types whose names start with Shad, laid out in FlexContainers; ShadDialog for ' +
        'dialogs and side sheets; for tables ToolJet\'s Table (styles.tableLook "shadcn").';
  return [
    `This app is built in ${appName} (${how}), and the plan adds widgets from the other library: ${listed}. ${fix} ` +
      'If the user asked for the other library in this request, keep the plan and put their words in component_library_request.',
  ];
}

/** Check the build against the chosen library without asking it to migrate pre-existing widgets. */
export function verifyLibrarySelection(
  library: ResolvedComponentLibrary | undefined,
  pages: Array<{ components: Array<{ id: string; name?: string; type?: string; styles?: unknown }> }>,
  expected: string,
  existingIds: string[],
): string[] {
  const choice = componentLibraryChoices().find(item => item.value === expected);
  const saved = library?.selection ?? (library?.pack ? `pack:${library.pack}` : undefined);
  if (!choice || saved !== expected) return ['The app version does not have the requested component library selected and available.'];
  const existing = new Set(existingIds);
  const added = pages.flatMap(page => page.components).filter(component => !existing.has(component.id));
  const prefix = `Lib_${choice.pack}_`;
  const mismatches = added.filter(c => !c.type?.startsWith(prefix) && !nativeFitsUi2(c) && c.type !== 'ModalV2');
  if (mismatches.length) return [`Use ${choice.name} components for: ${mismatches.map(c => c.name ?? c.id).join(', ')} (expected ${prefix}*).`];
  if (!existing.size && added.length && !added.some(c => c.type?.startsWith(prefix))) {
    return [`The new UI contains no components from ${choice.name}.`];
  }
  return [];
}
