import { writeCatalog } from '../lib/catalogFiles.js';
// Harvests per-component property schemas from ToolJet's widget definitions into
// data/component-schemas.json, which the get_component_catalog tool serves on demand.
// Gives Codex the real props (name, type, default) + defaultSize + styles for every
// built-in component, so it can configure any of them without guessing.
//
// Usage: node scripts/generate-catalog.mjs   (env: TOOLJET_ROOT)
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The generated skill is derived from ToolJet's own source (widget catalog, canvas constants),
// so a checkout must be reachable. Default to a sibling checkout; TOOLJET_ROOT overrides.
const TOOLJET = process.env.TOOLJET_ROOT || resolve(root, '..', 'ToolJet');
const sharedDefinitions = resolve(TOOLJET, 'packages/widget-definitions/src');
const widgetsDir = existsSync(sharedDefinitions) ? resolve(sharedDefinitions, 'widgets') : resolve(TOOLJET, 'frontend/src/AppBuilder/WidgetManager/widgets');
const tableButtonManager = resolve(
  TOOLJET,
  'frontend/src/AppBuilder/RightSideBar/Inspector/Components/Table/hooks/useButtonManager.js'
);

// --- AST helpers ---
const keyName = (p) => (p.key.type === 'Identifier' ? p.key.name : p.key.value);
function prop(obj, name) {
  if (!obj || obj.type !== 'ObjectExpression') return undefined;
  const p = obj.properties.find((pr) => pr.type === 'ObjectProperty' && keyName(pr) === name);
  return p ? p.value : undefined;
}
// Resolve a node to a plain JS value ONLY if it is a literal (else undefined).
function literal(node) {
  if (!node) return undefined;
  switch (node.type) {
    case 'StringLiteral':
    case 'BooleanLiteral':
    case 'NumericLiteral':
      return node.value;
    case 'NullLiteral':
      return null;
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0]?.value?.cooked ?? '';
      return undefined;
    case 'UnaryExpression':
      if (node.operator === '-' && node.argument.type === 'NumericLiteral') return -node.argument.value;
      return undefined;
    case 'ArrayExpression': {
      const out = [];
      for (const el of node.elements) {
        const v = literal(el);
        if (v === undefined && el) return undefined; // non-literal element → give up
        out.push(v);
      }
      return out;
    }
    case 'ObjectExpression': {
      const out = {};
      for (const pr of node.properties) {
        if (pr.type !== 'ObjectProperty') return undefined;
        const v = literal(pr.value);
        if (v === undefined && pr.value.type !== 'NullLiteral') return undefined;
        out[keyName(pr)] = v;
      }
      return out;
    }
    default:
      return undefined;
  }
}
const strProp = (obj, name) => {
  const v = literal(prop(obj, name));
  return typeof v === 'string' ? v : undefined;
};
// Long code/sample defaults (e.g. a Table's demo rows) are noise — Codex binds real data. Trim them.
function trimDefault(v) {
  if (typeof v === 'string' && v.length > 160) return v.slice(0, 157).replace(/\s+/g, ' ').trim() + '…';
  return v;
}

// A union schema ({ type: 'union', schemas: [{ type: 'array' }, { type: 'string' }] }) accepts any of its members;
// without them the catalog said only "union", and callers could not tell metaFields: ['a', 'b'] was allowed.
function unionTypes(schema) {
  if (strProp(schema, 'type') !== 'union') return undefined;
  const members = prop(schema, 'schemas');
  if (!members || members.type !== 'ArrayExpression') return undefined;
  const types = members.elements.map((member) => (member?.type === 'ObjectExpression' ? strProp(member, 'type') : undefined));
  return types.length && types.every(Boolean) ? [...new Set(types)] : undefined;
}

function allowedValues(definition) {
  // clientServerSwitch presents string labels internally, but persists a boolean binding.
  // Advertising those editor-only strings as valid component values causes agents to author
  // an enum that ToolJet does not persist correctly.
  if (strProp(definition, 'type') === 'clientServerSwitch') return undefined;
  const options = literal(prop(definition, 'options'));
  if (!Array.isArray(options)) return undefined;
  const values = options.flatMap((option) => {
    if (!option || typeof option !== 'object' || !Object.prototype.hasOwnProperty.call(option, 'value')) return [];
    const value = option.value;
    return ['string', 'number', 'boolean'].includes(typeof value) ? [value] : [];
  });
  return values.length ? [...new Set(values)] : undefined;
}

// These defaults are compact machine-readable contracts, not decorative demo data. Keeping them
// exact lets callers request one property (via property_keys) without loading an entire component
// schema or leaving the catalog for external documentation.
const EXACT_PROPERTY_DEFAULTS = new Set([
  'Calendar:events',
  'Timeline:data',
  'DropdownV2:schema',
]);

// Definition defaults ToolJet writes itself and an author never sets: the catalog leaves them out. A FlexContainer's
// layoutVersion picks its layout (the MCP writes '2' on create, src/tooljetClient.ts); setting it on an existing
// container would change how a saved app lays out.
const INTERNAL_DEFINITION_PROPERTIES = new Set(['FlexContainer:layoutVersion']);

// Find the exported config ObjectExpression (has a `name` string prop).
function findConfig(ast) {
  const objs = [];
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'ObjectExpression' && strProp(n, 'name') && (prop(n, 'properties') || prop(n, 'defaultSize')))
      objs.push(n);
    for (const k of Object.keys(n)) {
      const c = n[k];
      if (Array.isArray(c)) c.forEach(visit);
      else if (c && typeof c.type === 'string') visit(c);
    }
  };
  visit(ast.program);
  return objs[0];
}

/** Read a source-exported literal so authoring contracts stay synchronized with ToolJet itself. */
function readNamedLiteral(file, variableName, { optional = false } = {}) {
  const ast = parse(readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
  let value;
  const visit = (node) => {
    if (!node || typeof node !== 'object' || value !== undefined) return;
    if (
      node.type === 'VariableDeclarator' &&
      node.id?.type === 'Identifier' &&
      node.id.name === variableName
    ) {
      value = literal(node.init);
      return;
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === 'object') visit(child);
    }
  };
  visit(ast.program);
  if (value === undefined && !optional) throw new Error(`Could not extract literal ${variableName} from ${file}`);
  return value;
}

const componentTypesFile = existsSync(sharedDefinitions) ? resolve(sharedDefinitions, 'utils.js') : resolve(TOOLJET, 'frontend/src/AppBuilder/WidgetManager/componentTypes.js');
const universalProps = readNamedLiteral(componentTypesFile, 'universalProps');
// ToolJet briefly split the universal props in two (revamped vs. legacy components) and has since
// re-merged them, so the legacy half is optional.
const legacyUniversalProps = readNamedLiteral(componentTypesFile, 'legacyUniversalProps', { optional: true }) ?? {};
const GLOBAL_STYLES = { ...(legacyUniversalProps.styles ?? {}), ...(universalProps.styles ?? {}) };
const GLOBAL_STYLE_DEFAULTS = {
  ...(legacyUniversalProps.definition?.styles ?? {}),
  ...(universalProps.definition?.styles ?? {}),
};

function extractProps(config, componentType) {
  // (1) editor `properties` schema → prop type + label (+ a fallback default)
  const meta = {};
  const order = [];
  const propsObj = prop(config, 'properties');
  if (propsObj && propsObj.type === 'ObjectExpression') {
    for (const pr of propsObj.properties) {
      if (pr.type !== 'ObjectProperty' || pr.value.type !== 'ObjectExpression') continue;
      const def = pr.value;
      const editorType = strProp(def, 'type');
      if (editorType === 'sectionHeader' || editorType === 'sectionSubHeader') continue; // UI dividers
      const validation = prop(def, 'validation');
      const schema = validation && validation.type === 'ObjectExpression' ? prop(validation, 'schema') : undefined;
      const key = keyName(pr);
      order.push(key);
      meta[key] = {
        key,
        label: strProp(def, 'displayName'),
        valueType: schema ? strProp(schema, 'type') : undefined,
        valueTypes: schema ? unionTypes(schema) : undefined,
        default: validation ? trimDefault(literal(prop(validation, 'defaultValue'))) : undefined,
        allowedValues: allowedValues(def),
      };
    }
  }
  // (2) `definition.properties` → the instance default { value } shape (authoritative default)
  const defProps = prop(prop(config, 'definition'), 'properties');
  if (defProps && defProps.type === 'ObjectExpression') {
    for (const pr of defProps.properties) {
      if (pr.type !== 'ObjectProperty' || pr.value.type !== 'ObjectExpression') continue;
      const key = keyName(pr);
      if (INTERNAL_DEFINITION_PROPERTIES.has(`${componentType}:${key}`)) continue;
      const rawValue = literal(prop(pr.value, 'value'));
      const val = EXACT_PROPERTY_DEFAULTS.has(`${componentType}:${key}`) ? rawValue : trimDefault(rawValue);
      if (!meta[key]) {
        order.push(key);
        meta[key] = { key, label: undefined, valueType: undefined, default: val };
      } else if (val !== undefined) {
        meta[key].default = val; // prefer the actual instance default
      }
    }
  }
  return order.map((k) => meta[k]);
}

function extractStyles(config) {
  const meta = {};
  const order = [];
  const stylesObj = prop(config, 'styles');
  if (stylesObj?.type === 'ObjectExpression') {
    for (const pr of stylesObj.properties) {
      if (pr.type !== 'ObjectProperty' || pr.value.type !== 'ObjectExpression') continue;
      const label = strProp(pr.value, 'displayName');
      if (!label) continue;
      const validation = prop(pr.value, 'validation');
      const schema = validation && validation.type === 'ObjectExpression' ? prop(validation, 'schema') : undefined;
      const key = keyName(pr);
      order.push(key);
      meta[key] = {
        key,
        label,
        valueType: schema ? strProp(schema, 'type') : undefined,
        valueTypes: schema ? unionTypes(schema) : undefined,
        default: validation ? trimDefault(literal(prop(validation, 'defaultValue'))) : undefined,
        allowedValues: allowedValues(pr.value),
      };
    }
  }

  // ToolJet persists additional definition.styles leaves that are not shown as authorable inspector
  // controls. They are still valid runtime keys and must be recognized during persisted validation;
  // otherwise validate_app warns about ToolJet's own generated defaults.
  const defStyles = prop(prop(config, 'definition'), 'styles');
  if (defStyles?.type === 'ObjectExpression') {
    for (const pr of defStyles.properties) {
      if (pr.type !== 'ObjectProperty' || pr.value.type !== 'ObjectExpression') continue;
      const key = keyName(pr);
      const value = trimDefault(literal(prop(pr.value, 'value')));
      if (!meta[key]) {
        order.push(key);
        meta[key] = { key, default: value };
      } else if (value !== undefined) {
        meta[key].default = value;
      }
    }
  }
  for (const [key, definition] of Object.entries(GLOBAL_STYLES)) {
    if (meta[key]) continue;
    const validation = definition?.validation;
    order.push(key);
    meta[key] = {
      key,
      label: definition?.displayName,
      valueType: validation?.schema?.type,
      default: trimDefault(GLOBAL_STYLE_DEFAULTS[key]?.value ?? validation?.defaultValue),
    };
  }
  // The inspector picks an id beside the literal style. Some widgets keep the shadow on the outer canvas.
  for (const section of ['styles', 'generalStyles']) {
    for (const field of prop(config, section)?.properties ?? []) {
      if (field.type !== 'ObjectProperty' || !strProp(field.value, 'themeTokens')) continue;
      const key = keyName(field) + 'Style';
      if (!meta[key]) order.push(key);
      meta[key] = { key, valueType: 'string', themeTokens: strProp(field.value, 'themeTokens'),
        ...(section === 'generalStyles' ? { definitionSection: section } : {}) };
    }
  }
  return order.map((key) => meta[key]);
}

function extractEvents(config) {
  const events = prop(config, 'events');
  if (!events || events.type !== 'ObjectExpression') return [];
  return events.properties
    .filter((pr) => pr.type === 'ObjectProperty')
    .map((pr) => ({
      id: keyName(pr),
      label: pr.value.type === 'ObjectExpression' ? strProp(pr.value, 'displayName') : undefined,
    }));
}

function extractActions(config) {
  const actions = literal(prop(config, 'actions'));
  if (!Array.isArray(actions)) return [];
  return actions
    .filter((action) => action && typeof action === 'object' && typeof action.handle === 'string')
    .map(({ handle, displayName, params }) => ({
      handle,
      ...(typeof displayName === 'string' ? { displayName } : {}),
      ...(Array.isArray(params) ? { params } : {}),
    }));
}

function extractExposedVariables(config) {
  const exposed = prop(config, 'exposedVariables');
  if (!exposed || exposed.type !== 'ObjectExpression') return [];
  return exposed.properties
    .filter((pr) => pr.type === 'ObjectProperty')
    .map((pr) => {
      const value = trimDefault(literal(pr.value));
      return { name: keyName(pr), ...(value !== undefined ? { default: value } : {}) };
    });
}

// --- Harvest ---
const files = readdirSync(widgetsDir).filter((f) => /\.(js|ts)$/.test(f) && f !== 'index.js');
const schemas = {};
const skipped = [];
for (const f of files) {
  const src = readFileSync(resolve(widgetsDir, f), 'utf8');
  let ast;
  try {
    ast = parse(src, { sourceType: 'module', plugins: ['jsx', ...(f.endsWith('.ts') ? ['typescript'] : [])] });
  } catch {
    skipped.push(f + ' (parse)');
    continue;
  }
  const config = findConfig(ast);
  if (!config) {
    skipped.push(f + ' (no config)');
    continue;
  }
  const name = strProp(config, 'name');
  const type = strProp(config, 'component') || name;
  schemas[type] = {
    type,
    name,
    description: strProp(config, 'description'),
    defaultSize: literal(prop(config, 'defaultSize')),
    properties: extractProps(config, type),
    styles: extractStyles(config),
    events: extractEvents(config),
    actions: extractActions(config),
    exposedVariables: extractExposedVariables(config),
    defaultChildren: literal(prop(config, 'defaultChildren')),
  };
}

// Some runtime variables are created by the widget implementation and are intentionally absent
// from the editor config. Keep these tiny, source-verified additions next to the generator rather
// than teaching the skill stale prose.
const RUNTIME_EXPOSED_VARIABLES = {
  // Calendar.jsx prepares event dates; eventsSlice.js publishes that event without a DB lookup.
  Calendar: [
    { name: 'selectedEvent', valueType: 'object', semantics: 'Clicked projected calendar event, published before onCalendarEventSelect; NOT automatically the original query row. Only fields retained in events are available; start/end become JavaScript Date objects. Preserve a stable record id and look up the original row by selectedEvent.id before prefilling an edit form that expects fields such as start_at or client_name. Guard an empty selection or missing row.' },
    { name: 'selectedSlots', valueType: 'object', semantics: 'Selected slots with start/end formatted using dateFormat, plus slots, resourceId and action; these are not ISO timestamps unless dateFormat explicitly produces ISO strings.' },
  ],
  // Verified in Widgets/Map/Map.jsx and Widgets/Date/DatePickerV2.jsx.
  Map: [
    { name: 'markers', valueType: 'array', semantics: 'Current marker objects, initialized from defaultMarkers.' },
    { name: 'selectedMarker', valueType: 'object', semantics: 'The original marker object, published before onMarkerClick. Preserve a stable record id on each defaultMarkers entry; read selectedMarker.id to resolve details. Guard a missing or empty selection before the first marker click.' },
    { name: 'bounds', valueType: 'object', shape: { northEast: { lat: 'number', lng: 'number' }, southWest: { lat: 'number', lng: 'number' } }, semantics: 'Published on bounds change.' },
  ],
  DatePickerV2: [
    { name: 'selectedDate', valueType: 'string', semantics: 'Selected date formatted using dateFormat. For date-only persistence set dateFormat="YYYY-MM-DD" and use selectedDate; handle an empty selection.' },
    { name: 'displayValue', valueType: 'string', semantics: 'Selected date formatted using dateFormat, same formatting as selectedDate.' },
    { name: 'unixTimestamp', valueType: 'number', semantics: 'Selected date timestamp; use selectedDate for formatted date-only persistence.' },
  ],
  DropdownV2: [{ name: 'value' }, { name: 'selectedOption' }, { name: 'options' }],
  // MultiselectV2.jsx reads properties.values in static mode and publishes plural values in setInputValue.
  MultiselectV2: [
    { name: 'values', valueType: 'array', semantics: 'Selected option values, published before onSelect; an empty selection is []. Read components.<name>.values, not the nonexistent .value alias. Static initial selection comes from properties.values; advanced mode uses visible/default schema entries.' },
    { name: 'selectedOptions', valueType: 'array', semantics: 'Selected option objects projected to { label, value, caption }, published with values. Not .selected and not the scalar DropdownV2 selectedOption.' },
    { name: 'options', valueType: 'array', semantics: 'Rendered options projected to { label, value, caption }; distinct from the selected values.' },
  ],
  Form: [{ name: 'formData', default: {} }, { name: 'children', default: {} }],
  Listview: [
    {
      name: 'selectedRecord',
      default: null,
      valueType: 'object',
      semantics: 'Exposed values keyed by repeated child component name; this is not the original source listItem row.',
    },
    { name: 'selectedRecordId', default: null, valueType: 'number', semantics: 'Selected rendered item index.' },
    {
      name: 'selectedRow',
      default: null,
      valueType: 'object',
      semantics: 'Alias of selectedRecord; exposed values keyed by repeated child component name.',
    },
    { name: 'selectedRowId', default: null, valueType: 'number', semantics: 'Alias of selectedRecordId.' },
  ],
  // The widget config lists only label; RadioButtonV2.jsx sets value (the selected option), options and isValid at
  // runtime, and label is the field's caption. A build filtered a table by .label and it always read empty (2026-10-01).
  RadioButtonV2: [
    { name: 'value', default: null, semantics: 'The value of the selected option (null until one is chosen). Filter and write with this.' },
    { name: 'options', default: [], semantics: 'The options as rendered: [{ label, value }].' },
    { name: 'isValid', default: true, valueType: 'boolean' },
    { name: 'label', default: 'Select', semantics: "The field's caption text, not the selected option: use value for the selection." },
  ],
  // Widgets/ReorderableList/ReorderableList.jsx: onDragEnd and transformedOptions/mount effects.
  // The editor config omits values; the runtime publishes option.value entries, not whole option objects.
  ReorderableList: [
    { name: 'values', valueType: 'array', semantics: 'Ordered option values (options.map(option => option.value)), initialized on mount and refreshed when options/schema change. Published before onChange after a reorder. Persist the order with components.<name>.values, not the nonexistent .value alias; use .options for the full option objects.' },
  ],
  Table: [
    { name: 'currentData', default: [] },
    { name: 'currentPageData', default: [] },
    { name: 'filteredData', default: [] },
    { name: 'sortApplied', default: [] },
    { name: 'newRows', default: [] },
    { name: 'updatedData', default: [] },
  ],
};
for (const [type, variables] of Object.entries(RUNTIME_EXPOSED_VARIABLES)) {
  if (!schemas[type]) continue;
  const known = new Set((schemas[type].exposedVariables || []).map((variable) => variable.name));
  schemas[type].exposedVariables.push(...variables.filter((variable) => !known.has(variable.name)));
  // Newer widget configs may already advertise these names. Retain their harvested defaults,
  // but enrich them with the same runtime semantics instead of dropping the supplement.
  if (type === 'Map' || type === 'DatePickerV2' || type === 'Calendar' || type === 'RadioButtonV2' || type === 'ReorderableList' || type === 'MultiselectV2') {
    for (const variable of variables) {
      Object.assign(schemas[type].exposedVariables.find(entry => entry.name === variable.name), variable);
    }
  }
}

if (schemas.MultiselectV2) {
  const descriptions = {
    values: 'Static mode (advanced=false) initial selection: an array of option values, matched without type coercion. Option default flags do not initialize static mode. Use [] for intentionally empty selection; do not replace it with fallback defaults.',
    schema: 'Advanced mode (advanced=true) options: initial selection uses entries with visible=true and default=true. Static mode instead reads properties.values. Preserve value types and distinguish selectedOptions objects from exposed values.',
    value: 'Inspector metadata, not the runtime initial-selection property: static mode reads values (an array). The exposed current selection is also .values, never .value.',
  };
  for (const property of schemas.MultiselectV2.properties) {
    if (descriptions[property.key]) property.description = descriptions[property.key];
  }
}

if (schemas.Calendar) {
  schemas.Calendar.description += ' Use one dateFormat for event dates and calendar bounds; raw ISO values do not match the default format. selectedEvent is the projected event, not the source row: retain its id and resolve the original record before editing.';
  for (const property of schemas.Calendar.properties) {
    if (['dateFormat', 'events', 'defaultDate', 'startTime', 'endTime'].includes(property.key)) {
      property.description = 'Calendar parses event start/end, defaultDate, startTime and endTime with the same dateFormat. Format all bound date strings consistently; raw ISO query timestamps do not match the default MM-DD-YYYY HH:mm:ss A Z pattern. Preserve the event record id for selection-to-record lookup.';
    }
  }
}

if (schemas.DatePickerV2) {
  const value = schemas.DatePickerV2.exposedVariables.find((variable) => variable.name === 'value');
  if (value) Object.assign(value, {
    semantics: 'ISO timestamp with a timezone offset, not a date-only string. For date-only fields use selectedDate with dateFormat="YYYY-MM-DD"; do not append T00:00:00 to value.',
  });
}
if (schemas.Map) {
  schemas.Map.description += ' Requires the ToolJet deployment Google Maps API configuration; structural validation does not verify provider access.';
}

// Exact runtime shapes used by datasource-neutral server-side Table bindings. The widget config
// advertises the variable names but not their members, which otherwise forces browser probing.
if (schemas.Kanban) {
  const movement = schemas.Kanban.exposedVariables.find((variable) => variable.name === 'lastCardMovement');
  if (movement) Object.assign(movement, {
    valueType: 'object',
    shape: {
      originColumnId: 'origin column id', destinationColumnId: 'destination column id',
      originCardIndex: 'number', destinationIndex: 'number',
      cardDetails: { id: 'moved card id', columnId: 'destination column id', '...': 'source card fields' },
    },
    semantics: 'Published for onCardMoved. Use cardDetails.id and destinationColumnId in persistence queries; cardId, sourceColumn and destinationColumn are not exposed members.',
  });
}
// The UI 2.0 board publishes its own names and the native Kanban's for a move (kanbanBoard.ts moveCard). The lint
// refuses any other member: a build saved a move with lastCardMovement.toColumn (2026-10-18).
if (schemas.ShadKanban) {
  const movement = schemas.ShadKanban.exposedVariables.find((variable) => variable.name === 'lastCardMovement');
  if (movement) Object.assign(movement, {
    valueType: 'object',
    shape: {
      cardId: 'moved card id (idField value)', card: { '...': 'the moved card row, with its new status' },
      from: 'origin column id', to: 'destination column id', toIndex: 'number',
      cardDetails: { '...': 'the moved card row (native name)' }, originColumnId: 'origin column id (native name)',
      destinationColumnId: 'destination column id (native name)', originCardIndex: 'number (native name)',
      destinationIndex: 'number (native name)',
    },
    semantics: 'Published for onCardMoved. Save a move with lastCardMovement.cardId and .to; the native names cardDetails.id and destinationColumnId also work.',
  });
}
// The UI 2.0 Schedule's slot (Schedule/scheduleModel.ts). A build read an invented selectedSlot.start_time and fell back
// to startTime, 'HH:mm' text that parses as an invalid date (2026-10-18).
if (schemas.ShadSchedule) {
  const slot = schemas.ShadSchedule.exposedVariables.find((variable) => variable.name === 'selectedSlot');
  if (slot) Object.assign(slot, {
    valueType: 'object',
    shape: {
      resourceId: 'the resource id', resource: 'the resource name', start: 'ISO date-time (prefill a date-time field from this)',
      end: 'ISO date-time', date: "'YYYY-MM-DD'", startTime: "'HH:mm' text, not a date", endTime: "'HH:mm' text, not a date",
      label: 'a readable label for the slot',
    },
  });
}
if (schemas.Table) {
  const tableVariables = new Map(schemas.Table.exposedVariables.map((variable) => [variable.name, variable]));
  Object.assign(tableVariables.get('pageIndex') ?? {}, {
    valueType: 'number',
    semantics: '1-based current page index',
  });
  Object.assign(tableVariables.get('searchText') ?? {}, {
    valueType: 'string',
  });
  Object.assign(tableVariables.get('sortApplied') ?? {}, {
    valueType: 'array',
    itemShape: { column: 'display column name', columnKey: 'data key', direction: 'asc | desc' },
  });
  Object.assign(tableVariables.get('filters') ?? {}, {
    valueType: 'array',
    itemShape: { column: 'data key', condition: 'Table filter condition', value: 'filter value' },
  });
}

// Dependencies that ToolJet's flat inspector schema cannot express. Keep them on the individual
// property so a selective property_keys lookup remains both small and sufficient to author safely.
if (schemas.DropdownV2) {
  const dynamicSchema = schemas.DropdownV2.properties.find((property) => property.key === 'schema');
  if (dynamicSchema) {
    dynamicSchema.requires = { advanced: '{{true}}' };
    dynamicSchema.mutuallyExclusiveWith = ['options'];
  }
  const staticOptions = schemas.DropdownV2.properties.find((property) => property.key === 'options');
  if (staticOptions) {
    staticOptions.requires = { advanced: '{{false}}' };
    staticOptions.mutuallyExclusiveWith = ['schema'];
  }
}

// FlexContainer stores its children's order in properties.childOrder (frontend flexContainerSlice.js), a key the
// widget config does not declare. Declare it so a written order is a known key, never stripped as unknown.
if (schemas.FlexContainer && !schemas.FlexContainer.properties.some((property) => property.key === 'childOrder')) {
  schemas.FlexContainer.properties.push({
    key: 'childOrder',
    label: 'Child order',
    valueType: 'array',
    default: [],
    description: 'Child component ids in render order. MCP writes it when children are created or reparented; update_components also accepts child names.',
  });
}

// Curated rendering hints (not harvestable from the widget defs) — sizing/readability defaults the
// design guardrails reference, served as DATA via get_component_catalog(type) so the agent reads them
// rather than relying on prose. Defaults, not hard limits.
const RENDERING_HINTS = {
  Text: {
    minimumSingleLineHeight: 'ceil(textSize * lineHeight + 6px) for static height; round up to ToolJet\'s 10px grid',
    headingExamples: { '24px at 1.5 line-height': '50px authored height', '32px at 1.5 line-height': '60px authored height' },
    surfaceInset: 'Text styles.padding does not provide inner content padding. On a colored card surface, use an HTML wrapper with padding inside textFormat:html, inset native Text within a Container, or center a compact value when appropriate. Include the inset in the authored height; plain transparent labels need no card treatment.',
    note: 'The canvas wrapper and Text border consume 6px. A 24px Text at the default 1.5 line-height needs 42px, so the default 40px component clips glyphs/descenders. Use 50px, or dynamicHeight for wrapping content.',
  },
  Chart: {
    recommendedWidthCols: '≈13–15 for a compact few-category pie/donut; ≈20–24 for a categorical bar with longer labels',
    maxPerContentRow: 2,
    note: 'Native title clips at common dashboard sizes — set title.value="" and put a separate Text heading above the chart; enable a native title only after visual verification.',
  },
  Statistics: {
    recommendedMinHeightPx: '≈110–120 for a compact tile with no visible secondary content; ≈130–150 with useful secondary content',
    recommendedMinWidthCols: 'At least 12 for a value-only tile with hideSecondary=true; at least 18 when secondary content is visible. Prefer at most three value-only or two secondary-content tiles per content row.',
    narrowValueOnlyLabel: 'A 12–17 column value-only tile is safe only for a short one- or two-word primaryValueLabel (roughly 12 characters or fewer). Longer labels can wrap vertically and hide the value; shorten them, use at least 18 columns, or browser-verify.',
    secondaryValueUsage: 'secondaryValue renders in a narrow delta slot: reserve it for a number or percentage. Put prose in secondaryValueLabel and leave secondaryValue empty.',
  },
  Table: {
    visibleRowCapacity: {
      regularRowHeightPx: 46,
      condensedRowHeightPx: 40,
      fixedChromePx: '≈154 with the default 56px toolbar, 40px column header, 56px footer, and borders',
      formula: 'minimum static height ≈ fixed chrome + rowsPerPage × row height',
      rule: 'If authored height is smaller, the page rows remain reachable through an inner scrollbar but appear clipped. Reduce rowsPerPage, use dynamicHeight, or increase the authored height.',
    },
  },
  ModalV2: {
    childCoordinateSpace: 'Modal-local 43-column grid; child (0,0) is the modal body top-left.',
    recommendedFieldAlignment: 'top',
    recommendedSingleLineFieldHeightPx: 40,
    topAlignedRenderedFootprintPx: 60,
    recommendedFieldRowStepPx: 'authored field height + 30px (20px label/validation footprint + 10px gap); this is 70px only for a 40px-authored field',
    recommendedTextAreaHeightPx: '90–100',
    recommendedTwoColumnGutterCols: 2,
  },
  // Verified in Widgets/FlexContainer (FlexContainer.jsx, flexContainer.utils.js, useFlexWidgetLayout.js).
  FlexContainer: {
    childOrder: 'Children render in the order of properties.childOrder (an array of child component ids); grid top/left of a child are ignored. A child missing from childOrder lands after the listed ones in an arbitrary order. MCP writes childOrder: request order when the container and its children are created together, appended for a child added or reparented later.',
    childWidth: 'A child fills the free main-axis width by default (layouts.desktop.fillWidth true). Fill children in a row share the line: equally by default, or by layouts.desktop.grow (grow 2 beside grow 1 takes two thirds). layouts.desktop.minWidthPx is the narrowest a fill child may get; in a row with properties.flexWrap {{true}} a child that would go narrower wraps to the next line (a responsive card grid). For a fixed width set fillWidth=false and widthPx=<pixels>. The grid width/left are still required by the API but do not change the rendered width.',
    childHeight: 'A child is its authored layout height in px. Only a child with its own dynamicHeight on grows to its content (in view mode). In a row with properties.alignItems \"stretch\", child FlexContainers (cards) fill the line\'s height so sibling cards share one height; other children keep their own height. alignItems \"last baseline\" lines up the last text line of each child (a labelled field\'s value, a badge, a button label).',
    containerHeight: 'With properties.dynamicHeight {{true}} the container grows to fit its children in view mode; the editor keeps the authored height. Without it, children beyond the authored height (padding included) are cut off.',
    shadcnCard: "cardStyle 'shadcnCard' draws a ToolJet UI 2.0 card: a light surface with a 14px radius, a 1px border and a faint shadow, plus a header with cardTitle (semibold) and cardExtra as a muted description beneath it. The header takes 48px with a title only and 70px with a description, from the body. Pair it with the Shad* widgets.",
    spacing: 'padding and gap are properties in px, not styles.',
    surface: "A FlexContainer is pure layout and is created transparent (no background, no border) unless you give it a surface: cardStyle 'shadcnCard' (a ToolJet UI 2.0 card with optional cardTitle/cardExtra header) or your own backgroundColor/borderColor. Add a surface only where you want one; rows and columns used for layout stay invisible.",
  },
  KeyValuePair: {
    currentPaddingBehavior: 'In the current ToolJet renderer, styles.padding values "default" and "none" do not add a visible content inset. Do not rely on this property to create card padding.',
    compactSideAlignment: 'The persisted defaults alignment="side", autoLabelWidth=false, and labelWidth=33 reserve one third of a wide component for labels and look broken. For a native horizontal details panel, set styles.autoLabelWidth.value="{{true}}" so the value column starts after the longest label.',
    approximateStaticHeight: 'Rows occupy about 38px plus a 12px gap. For N read-only fields, start near 50*N-12px rather than stretching the component; browser-verify wrapping and date/JSON fields.',
    polishedReadOnlyAlternative: 'For a display-only details card that needs reliable inset, spacing, and responsive columns, prefer one Html component with an explicitly projected binding and root CSS padding/box-sizing instead of KeyValuePair.',
  },
};
for (const t of ['TextInput', 'NumberInput', 'CurrencyInput', 'EmailInput', 'TextArea', 'DropdownV2', 'MultiselectV2', 'DatePickerV2', 'DatetimePickerV2']) {
  RENDERING_HINTS[t] = {
    ...(RENDERING_HINTS[t] ?? {}),
    formLabelAlignment: 'Use styles.alignment.value="top" in forms, modals, and fields 18 columns or narrower.',
  };
}
for (const t of ['TextInput', 'NumberInput', 'CurrencyInput', 'EmailInput', 'DropdownV2', 'MultiselectV2', 'DatePickerV2', 'DatetimePickerV2']) {
  if (!schemas[t]) continue;
  RENDERING_HINTS[t] = {
    ...(RENDERING_HINTS[t] ?? {}),
    compactFormHeight: 'Use the harvested defaultSize.height (normally 40px) for a standard single-line field. With a top label it occupies about 60px; use a 70px top-to-top row step for a 10px gap.',
    valueTextSizing: 'Authored height does not enlarge the value text. Only labelFontSize is exposed; oversized fields make the unchanged value text look too small.',
  };
}
for (const [t, hints] of Object.entries(RENDERING_HINTS)) {
  if (schemas[t]) schemas[t].renderingHints = hints;
}

// Authoring contracts that are nested inside component properties rather than represented by the
// top-level widget property schema. `actions` above means control-component runtime methods; it is
// not the deprecated Table action-buttons property and not the modern per-row Button-column shape.
const TABLE_BUTTON_DEFAULTS = readNamedLiteral(tableButtonManager, 'DEFAULT_BUTTON');
const FORM_SCHEMA_FIELD_TYPES = [
  'textinput', 'textarea', 'dropdown', 'multiselect', 'number', 'emailinput', 'password',
  'datepicker', 'checkbox', 'radio', 'toggle', 'starrating', 'filepicker',
];
const SAFE_GENERATED_FORM_FIELD_TYPES = [
  'textinput', 'number', 'emailinput', 'password', 'datepicker', 'checkbox',
];
const AUTHORING_HINTS = {
  Button: {
    outlineContrast: 'styles.type=outline renders a transparent background, ignoring backgroundColor. Set textColor, visible iconColor and loaderColor for contrast against the actual page/card; var(--cc-primary-text) is appropriate on a normal light surface. The primary-button default var(--cc-surface1-surface) can disappear there. Preserve intentional contrasting colors on dark parents; do not assume changing type remaps semantic color tokens.',
  },
  NumberInput: {
    validationPlacement: 'Set bounds in top-level validation.minValue and validation.maxValue as {value: ...}. The legacy properties.minValue/maxValue defaults are ignored by the current renderer; leave them empty. Use validation.mandatory for required input.',
    submitGuard: 'A standalone Button is not automatically blocked by an invalid input. Gate its action using the input isValid state and an explicit finite numeric range check; truthiness accepts negative numbers and rejects valid zero. Keep database constraints authoritative.',
  },
  FilePicker: {
    acceptedTypes: 'Use top-level validation.fileType, a comma-separated MIME string; for images and PDFs use image/*,application/pdf. enableValidation controls mandatory state and does not disable the file-type restriction. Labels and parseFileType do not change accepted types.',
    filePayload: 'components.<picker>.file[0].dataURL is bare base64, without a data: prefix; base64Data contains the same payload. Preserve name, type (MIME) and payload together. content is decoded text, not a reliable binary-document representation.',
    preview: 'Never bind bare base64 directly to href or src: it becomes a relative URL. For a consumer that supports data URLs, construct data:<validated MIME>;base64,<payload> from an allowlisted document/image MIME and the stored payload. Browser top-level data-URL navigation may be blocked; use a supported native preview or an explicit Blob download workflow and verify reopening the saved document. Filename display alone does not prove preview works.',
    processing: 'FilePicker reads file content; it does not provide OCR or PDF rasterization. Inspect configured native JS libraries before promising those workflows. Preserve originals and handle missing dependencies honestly.',
  },
  Map: {
    providerSetup: 'Map.jsx loads Google Maps using deployment public_config.GOOGLE_MAPS_API_KEY. If Google reports a configuration/access error, report the dependency and ask the deployment owner to fix it; do not invent a working key, suppress the warning, or claim the map is production-ready.',
    markerSelection: 'Use defaultMarkers entries with lat, lng and a stable source-record id. onMarkerClick publishes that whole object as selectedMarker before handlers run. Capture the selected id into the same detail context used by list selection. Do not match solely by coordinates: different visits may share a property.',
    // 2026-10-12: the Google Map in ToolJet UI 2.0 apps, beside the pack's own key-free map.
    look: "In an app built in ToolJet UI 2.0, prefer ShadMap: markers from rows, status-toned pins, groups for thousands of rows, a popup and selection, on open tiles that need no API key. Use this Map only when the app needs Google's map (places search, Google's own tiles) and the deployment sets GOOGLE_MAPS_API_KEY; then set styles.mapLook \"shadcn\" for the UI 2.0 frame (theme radius, hairline border, card surface). Without a key it shows 'Add a Google Maps API key to show this map'.",
  },
  FlexContainer: {
    creation: 'Create the container and its children in one add_components call: the container gets a client_ref, each child the matching parent_ref, listed in display order. Children may share the same top/left (for example 0,0): flex children are not linted for overlap.',
    reorder: 'Reorder with update_components on the container: definition.properties.childOrder = [child names or ids] in the wanted order; children left out keep their relative order after the listed ones.',
    childOrderManaged: 'Do not author childOrder ids on create; MCP fills them in. A childOrder given on create may name batch children by client_ref or name.',
  },
  ButtonGroupV2: {
    selectionTiming: {
      rule: 'onClick can fire before an immediate run-query action observes the new selected value. A page query and count query can therefore disagree after one click.',
      datasourceFilterPattern: 'Bind query options to components.<group>.selected, set runOnDependencyChange=true on those reads, and use onClick only for side effects such as resetting a Table to page 1. Do not also run the same reads from onClick.',
    },
  },
  DaterangePicker: {
    emptyDatasourceBinding: {
      rule: 'An empty picker can resolve to the literal strings "undefined" or "Invalid date" inside datasource options; a simple value || fallback does not cover those strings.',
      startExample: "{{!components.range.startDate || components.range.startDate === 'undefined' || components.range.startDate === 'Invalid date' ? '1900-01-01' : components.range.startDate}}",
      endExample: "{{!components.range.endDate || components.range.endDate === 'undefined' || components.range.endDate === 'Invalid date' ? '2999-12-31' : components.range.endDate}}",
    },
  },
  ModalV2: {
    nativeSlots: {
      mcpField: 'slot_name',
      allowedValues: ['header', 'body', 'footer'],
      defaultValue: 'body',
      rule: 'Put the modal title Text in header, fields/content in body, and native action buttons in footer. Do not leave showHeader enabled with an empty header and add a duplicate title row to the body.',
      parentRule: 'Set parent_ref for a same-batch modal or parent for an existing modal; coordinates are relative to the selected slot canvas.',
    },
    closeLifecycle: {
      event: 'onClose',
      rule: 'Put transient selected-record/form cleanup on ModalV2 onClose, not only on a Cancel button: native X and enabled Escape/outside-dismiss paths must not leave stale selection. If a Table opens the detail modal, deselect its row on close when needed so clicking that same row again can reopen its details. Keep cleanup idempotent and never write or delete database records as cleanup.',
      verification: 'Test Cancel, native X, each enabled dismissal path and successful-save close, then reopen the same record and a different record. Do not assume a working Cancel proves every close path.',
    },
  },
  DropdownV2: {
    optionModes: {
      rule: 'ToolJet reads schema only when advanced=true; otherwise it silently renders options.',
      static: {
        modeProperty: 'properties.advanced.value',
        modeValue: '{{false}}',
        dataProperty: 'properties.options.value',
      },
      dynamic: {
        modeProperty: 'properties.advanced.value',
        modeValue: '{{true}}',
        dataProperty: 'properties.schema.value',
      },
      preselectionRule: 'The selected option must have visible=true and default=true.',
    },
  },
  Form: {
    jsonSchemaFields: {
      supportedTypes: FORM_SCHEMA_FIELD_TYPES,
      safeGeneratedTypes: SAFE_GENERATED_FORM_FIELD_TYPES,
      exactTypeRule: 'Use these exact lowercase names; aliases such as email, star, and file are invalid.',
      decisionRule: 'Use generated Form only when every field is one of safeGeneratedTypes. If any field needs dropdown, multiselect, textarea, radio, toggle, starrating, or filepicker, build the entire form from standalone components.',
      selectContract: 'dropdown/multiselect use values plus displayValues, not options.',
      validationContract: 'There is no required flag; use validation.minLength or validation.customRule.',
      unsafeTypes: {
        filepicker: 'Currently crashes the entire Form while reading minSize. Use a standalone FilePicker component.',
      },
      standaloneFilePickerValue: 'components.<picker>.file is an array of {name, content, dataURL, type, parsedValue}.',
      emptyDateValue: '{{null}}',
      standaloneLayout: 'Set styles.alignment.value="top" on every labelled input; use one aligned two-column grid for compact fields and full-width TextArea fields.',
      hardLayoutLimit: 'FormUtils does not pass alignment through to generated fields. Dropdown/Multiselect labels are misaligned and TextArea retains a literal "Label" and can render as a single-line control.',
      standaloneReplacement: {
        batchRule: 'Create the full field set and its modal/container parent in one add_components call using client_ref/parent_ref.',
        alignment: { path: 'styles.alignment.value', value: 'top' },
        requiredValidationPath: 'validation.mandatory',
        valuePath: 'components.<field>.value',
        fileValuePath: 'components.<picker>.file[0]',
        compactFieldLayout: 'Use a consistent two-column grid with one shared gutter.',
        textAreaLayout: 'Use a full-width, multi-line TextArea aligned to the same left/right edges.',
        conditionalVisibility: 'Bind visibility on each standalone component; do not place corrective fields beside a generated Form.',
      },
    },
  },
  KeyValuePair: {
    dataProjection: {
      rule: 'An explicit fields array does not suppress undeclared keys from data; ToolJet appends those keys as visible rows. Bind data to a new object containing only intended field keys.',
      safeExample: '{{({work_order:variables.selectedWorkOrder.wo_ref,client:variables.selectedWorkOrder.client_name,status:variables.selectedWorkOrder.status})}}',
      unsafeExamples: ['{{variables.selectedWorkOrder}}', '{{({...variables.selectedWorkOrder, status:variables.selectedWorkOrder.status})}}'],
      updateRule: 'Keep the complete fields array and the projected data object keyed identically. Object spreads are not safe projections.',
      defaultFieldRule: 'When explicit fields are authored, MCP populates fieldDeletionHistory to suppress ToolJet catalog demo fields that would otherwise be appended or positionally merged into custom field definitions.',
    },
    detailPanelLayout: {
      nativeSideRule: 'Never accept the persisted side-alignment defaults for a wide details panel. Set styles.autoLabelWidth.value="{{true}}"; fixed autoLabelWidth=false with labelWidth=33 creates an oversized empty label column.',
      paddingCaveat: 'In the current renderer, styles.padding default/none does not create a content inset. Use the native component only when that edge treatment is acceptable and browser-verified.',
      readOnlyAlternative: 'For a polished read-only details card, prefer Html with a freshly projected object and explicit root padding, gap, and box-sizing. Keep KeyValuePair when native field editing/changeSet behavior is required.',
    },
  },
  Kanban: {
    cardContent: {
      renderingRule: 'A card body is rendered by child components bound to cardData.*. Valid columns, cards, and counts can still show blank card bodies when no child is parented to the Kanban.',
      mcpDefaultRule: 'add_component(s) materializes the catalog default card children only when no explicit same-batch child targets the Kanban client_ref.',
      customChildRule: 'For custom card content, give the Kanban a client_ref and create one or more children with the matching parent_ref in the same add_components call.',
      wrappedText: {
        recommendedComponent: 'Html',
        propertyPath: 'properties.rawHtml.value',
        rule: 'Nested Text clips to one line; use one Html child with normal wrapping/overflow-wrap CSS for multi-line title and description content.',
        bindingContext: ['cardData'],
      },
      widthRule: 'Do not infer the rendered Kanban column width from cardWidth. Pin the Html content width/max-width explicitly in CSS and verify it in the viewer; current columns can retain a wider minimum than the card canvas.',
      interactionRule: {
        selectionDependency: 'onCardSelected fires only when openModalOnCardClick is true; ToolJet returns before setting lastSelectedCard or firing the event when it is false. MCP rejects that dead event binding.',
        selectedRecord: 'Read components.<board>.lastSelectedCard (not selectedCard) in onCardSelected. Preserve its id and raw fields before switching pages; use the id to find the source query record when cards contain display projections.',
        customHtmlModal: 'Card children (native or Html) do not populate the card-click modal. Author its detail/edit controls with parent_ref pointing to the Kanban and slot_name:"modal"; bind cardData or lastSelectedCard. Page-root controls remain behind the modal backdrop. For a board without selection, disable openModalOnCardClick and omit onCardSelected.',
      },
    },
  },
  // 2026-10-10: the shadcn/ui data table. Native Table names and server-side conventions.
  ShadTable: {
    table: {
      columns: 'properties.columns: [{ key, name, columnType }]. columnType: string (default), number, currency, date, datetime, badge (status chips; badgeColors per column or table-wide, or options [{value,label}]), tags (array or comma list), boolean, link (displayText, linkTarget), image (imageShape round|square), avatar (a name or {name, src}), progress (maxValue), button (buttons: [{ id, label, variant default|outline|secondary|ghost|destructive }]), json, html. Per column: horizontalAlignment, columnSize (px), decimalPlaces, currency, dateFormat, prefix, suffix, columnVisibility, sortable, isEditable, wrap, fontWeight. Per-row styling is data, never a nested binding (a {{ }} inside the columns binding breaks it): conditionalStyles: [{ condition, value, textColor, backgroundColor, fontWeight }] (first match wins; conditions as filters: equals, ne, contains, gt, lt, gte, lte, isEmpty, ...; add key to test another field of the row). A button\'s disabledWhen / hiddenWhen: { key, condition, value }. Empty columns are generated from the data.',
      selection: 'allowSelection (single; selectedRow, selectedRowId = data index), showBulkSelector (checkbox column; selectedRows, selectedRowsId), highlightSelectedRow, disableRowDeselection, defaultSelectedRow {key: value}. onRowClicked fires after selectedRow is set; onSelectionChanged on any selection change. Row ids come from idField (default id), so a selection survives a refetch.',
      actions: 'A button column fires onActionButtonClicked after setting lastActionClicked { buttonId, columnKey, row } and selectedRow to that row: one event handler serves every button, branching on components.<table>.lastActionClicked.buttonId.',
      serverSide: 'Server-side pagination: serverSidePagination true, data is the current page, bind the query offset to components.<table>.pageIndex (1-based) and rowsPerPage, set totalRecords for page numbers (or toggle enableNextButton), refetch onPageChanged. serverSideSearch / serverSideSort / serverSideFilter stop the table filtering, sorting or searching locally: read searchText, sortApplied [{column, columnKey, direction}] and filters [{column, condition, value}] in the query and refetch on onSearch / onSort / onFilterChanged (each resets pageIndex to 1 except sort). setPage does not fire onPageChanged.',
      editing: 'isEditable columns edit in place: changeSet {dataIndex: {key: value}}, dataUpdates (full edited rows), updatedData; onCellValueChanged per edit; the Save changes bar fires onBulkUpdate (save there, then refetch: edits clear when the data changes); Discard fires onCancelChanges.',
      chrome: 'Toolbar: displaySearchBox, showFilterButton, hideColumnSelectorButton (false shows the column chooser), showDownloadButton (CSV/JSON of the filtered, sorted, edited rows), showRefreshButton (onRefresh). cellSize condensed|regular|spacious, tableType regular|striped|bordered, stickyHeader. More than 150 rows on a page are virtualised. Styles: accent, background, header background/text, cell text, secondary text, border, hover, selected, striped, radius, font size, header casing, outer border.',
    },
  },
  // 2026-10-10: shadcn/ui layout containers. Same contracts as the native Tabs and Listview.
  ShadTabs: {
    tabs: {
      items: 'Author properties.tabItems as [{id:"t0", title:"Profile"}, {id:"t1", title:"Billing"}] (ids t0, t1, ...), or set useDynamicOptions "{{true}}" and bind tabs to [{id, title}]. The catalog default titles (Overview / Activity / Settings) are placeholders: replace them. defaultTab is a tab id.',
      content: 'Each tab is its own canvas: create its components with parent_ref to the Tabs and slot_name "tab-<id>" (tab-t0, tab-t1). A tab without children renders an empty panel.',
      styles: 'variant "pills" (the default: a muted pill bar), "underline" (a bottom border with an accent indicator) or "steps" (a wizard: numbered steps, Back / Next / Finish buttons below, onFinish on the last step; linearSteps keeps steps in order). tabsAlign start | center | stretch. The tab strip is 50px; panels pad 8px; the wizard footer adds 56px. Style colours (accent, tab text, active tab, bar, panel, border, radius, font size) fall back to the theme.',
      actions: 'setTab(id), nextTab, previousTab, setTabDisable / setTabLoading / setTabVisibility (tabId, value), setVisibility, setDisable, setLoading. Exposed: currentTab, currentTabTitle, currentStepIndex, isFirstStep, isLastStep.',
    },
  },
  ShadListView: {
    list: {
      content: 'One canvas repeated per item: create the item components with parent_ref to the list (no slot) and bind them to {{listItem.<field>}}. Every item has the same height, properties.rowHeight in px: size it to the item content. mode "grid" with columns repeats items in a grid; each cell has its own 43-column canvas (a full-cell child is left 0, width 43).',
      selection: 'A click selects the item and fires onRecordClicked: selectedItem (the data item) and selectedItemId (its idField value); selectedRecord / selectedRecordId keep the native Listview meaning (the item\'s component values and its index). selectItem(id) selects from an action. A button in an item acts on that item through listItem.',
      paging: 'enablePagination with rowsPerPage slices the data client side. With serverSidePagination the data is the current page: bind the query to components.<list>.pageIndex (1-based), set totalRecords for page numbers, and refetch on onPageChanged (fired by the pager, not by setPage).',
      styles: 'Item background, hover, selected, border, radius and shadow, dividers (showBorder, list mode), list background and padding, accent: each falls back to the theme.',
    },
  },
  // 2026-10-10: the shadcn/ui board's editing contract. Its events fire for UI changes and for its actions alike.
  ShadKanban: {
    board: {
      customCards: 'For card content the fields cannot express (buttons on a card, a custom layout), set cardLayout "custom" and cardHeight (px, the same for every card), then add child components with parent_ref to the board (no slot_name, or "body"). They are laid out on the card canvas: 43 grid columns across the card width (about 7px each on a 3-column board), top in px from the card top. Bind them to {{cardData.<field>}}; every card renders the same children with its own row. A button on a card can act on that card with cardData.id. Children of a board left on Fields content are never shown. Prefer Fields when the mapped fields fit: they need no layout and look right by default.',
      sizing: 'collapsedHeight (px of card content): taller cards show only that top part with a Show more toggle; put what must always be visible above it (title, owner, status) and details below. Empty shows every card whole; the Show more toggle appears on hover. Columns fold to a narrow strip from a chevron in their header (collapsibleColumns, on by default) and still take dropped cards; collapsedColumns lists column ids folded at start (e.g. a Done or Closed column on a long-running board); components.<name>.collapsedColumns is the current list. columnWidth (px) fixes every column, and the board scrolls sideways when they do not fit; empty shares the board width (at least 240px each).',
      content: 'A card shows only the fields you map: titleField, descriptionField, badgeField (priority words colour the badge), tagsField (an array or a comma list), progressField (0 to 100), metaField (a short date or count), avatarField (a name, shown as initials). Map what the job needs; leave the rest empty. density "compact" for long boards.',
      saving: 'Every change shows on the board at once and fires an event with its payload: onCardMoved (lastCardMovement { cardId, card, from, to, toIndex }: card is the moved row, to its new column), onCardAdded (lastAddedCard), onCardUpdated (lastUpdatedCard), onCardRemoved (lastRemovedCard); components.<name>.updatedCardData is the whole board. A card click fires onCardSelected with lastSelectedCard. Save in that event handler with a query. The actions (addCard, updateCardData, moveCard, deleteCard) fire the same events, so either call an action and save in its event, or save with a query and refresh the data; never both, or the save runs twice. Keep allowDrag on when a column is something a card can change (stage, status, owner, assignee): dragging is how people expect to change it, so save the move in onCardMoved. Turn it off only when columns are fixed facts (a date, a site).',
      addFlow: 'allowAdd shows an Add card button under each column: it sets addCardColumn and fires onAddCardClick. Open a modal form there; on submit run the insert with status components.<name>.addCardColumn, then refresh the data query (or call addCard without a separate insert).',
      deleteFlow: 'allowDelete shows a delete button on card hover: the card leaves the board and onCardRemoved fires with lastRemovedCard; delete the row in that handler.',
      styles: 'Every colour falls back to the app theme, so set only what the design needs to blend in: accentColor (selection outline, progress bars, drop line, hover borders); columns: columnBackgroundColor, columnBorderColor, columnBorderRadius (px), columnTitleColor, columnCountBackgroundColor, columnCountTextColor, columnGap (px); cards: cardBackgroundColor, cardBorderColor, cardBorderRadius (px), cardShadow ("none" | "sm" | "md" | "lg", default "sm"), cardTitleColor, cardTextColor (description, meta, progress label), progressColor (progress bars; else the accent). properties.badgeColors maps badge values to colours, e.g. { High: "#dc2626", Low: "#16a34a" } (tinted chip, coloured text); unnamed values keep the built-in colours. Take colours from the app theme or brand, never the defaults of another product.',
    },
  },
  Listview: {
    modes: {
      componentType: 'Listview',
      propertyPath: 'properties.mode.value',
      allowedValues: ['list', 'grid'],
      gridViewRule: 'There is no separate GridView component type. Create type:"Listview" with mode:"grid"; GridView is only a get_component_catalog lookup alias.',
    },
    repeatedChildren: {
      bindingContext: ['listItem'],
      atomicBatchRule: 'Create the Listview and every child that reads listItem in the same add_components call using client_ref/parent_ref. A listItem-bound child added later under an existing Listview can mount with empty exposed values.',
      localCanvasRule: 'Every repeated item, including every grid-mode cell, gives its children a fresh 43-column local canvas. A full-row child is left:0,width:43 even when the parent Listview renders several grid columns; do not divide child coordinates by the parent column count. Use smaller widths only to compose multiple children side by side inside one item.',
      htmlSizingRule: 'For an Html child, make the root element height:100% and box-sizing:border-box. Do not repeat the authored component height as a fixed px CSS height; wrapper chrome can make the inner canvas shorter and create a scrollbar in every item.',
      actionCompositionRule: 'When a native Button follows an Html card inside each repeated item, keep them visually contiguous (shared surface/border treatment and no arbitrary vertical gap) and set rowHeight to at least the lowest child bottom plus about 10px. A detached button reads as a separate record and an undersized row clips it.',
    },
    selection: {
      recommendedEvent: 'onRecordClicked',
      selectedRecordShape: 'Object keyed by repeated child component name. Each value is that child instance\'s exposed-variable object (for example selectedRecord.cardHtml.rawHTML); it is not the original listItem source row.',
      sourceRowRule: 'If an action needs source-row fields, expose them through a repeated child or store the source row explicitly; do not assume components.<listview>.selectedRecord.<sourceField>.',
      aliases: ['selectedRow is the same child-exposed-value map', 'selectedRowId is the same index as selectedRecordId'],
      paginationCaveat: 'selectedRecordId/selectedRowId are rendered-item indexes and can be page-local when pagination is enabled; do not use them as durable record ids.',
    },
  },
  Table: {
    look: "styles.tableLook \"shadcn\" draws this Table in the ToolJet UI 2.0 look (card frame, search-first toolbar, quiet header, hairline rows, UI 2.0 buttons and pagination); use it for tables in apps built in ToolJet UI 2.0. Properties, columns, row action buttons, events and exposed values are the Table's own in both looks.",
    // 2026-10-12: row actions as icons or a menu, and the checkbox column, in the ToolJet UI 2.0 look.
    rowActionDisplay: "In the UI 2.0 table look a button column takes buttonDisplay: 'icons' (32px ghost icon buttons, the label as tooltip) for one to three actions every row needs at a glance (View, Edit, Delete), or 'menu' (one '...' button at the row's right edge opening a dropdown) for three or more actions or rarely used ones; 'buttons' (default) keeps labelled buttons, for a single primary row action ('Check in', 'Approve'). Icons come from buttonIconName with buttonIconVisibility true, else from the label's verb (Edit pencil, Delete trash, View eye, Approve check, Send, Export, Copy, Archive...): give every button a short verb label. Delete, Remove and Reject draw in the destructive colour, set apart at the end of the menu. Events, rowData bindings (buttonVisibility, disableButton) and selectedRow work as for labelled buttons; leave name empty or 'Actions' and do not pin it. The ToolJet look ignores buttonDisplay.",
    checkboxSelection: "For bulk actions (approve, export, assign, delete several rows) turn on showBulkSelector: the table draws a checkbox column with a select-all box in the header (the UI 2.0 checkbox in that look). Read components.<table>.selectedRows (the row objects) and selectedRowsId; put the bulk action in a ShadButton above the table whose text counts them ('Approve 3') and whose disabledState is {{!(components.<table>.selectedRows || []).length}}; onSelectionChanged fires on each change. Keep allowSelection on. After the action runs, refresh the data query (the selection clears with new data). A checkbox column is for acting on several rows; for opening one record, use onRowClicked.",
    serverSideDataFlow: {
      exposedVariables: {
        pageIndex: '1-based number',
        searchText: 'string',
        sortApplied: '[{column,columnKey,direction:"asc"|"desc"}]',
        filters: '[{column,condition,value}]',
      },
      reactiveReadRule: 'When page/count options reference Table or external-filter exposed state, prefer runOnDependencyChange=true so reads occur after the new state is published. Keep onPageLoad for initial hydration and onRefresh for explicit refresh.',
      initialPageGuard: 'pageIndex can be undefined when a page-load query first evaluates. For offset pagination use ((components.<table>.pageIndex || 1) - 1) * pageSize, or an equivalent nullish guard; the unguarded subtraction produces NaN and an empty table.',
      eventRule: 'With reactive reads, onPageChanged/onSearch/onSort/onFilterChanged and external-filter events should not also run those queries. Use them only for non-query effects such as resetting pageIndex to 1; duplicate wiring causes redundant or stale reads.',
    },
    runtimeCompatibility: {
      autogenerateColumns: true,
      useDynamicColumn: '{{false}}',
      rule: 'For explicit static columns, keep table-level autogenerateColumns=true and useDynamicColumn=false. MCP normalizes these defaults because some ToolJet versions crash while generating column transformations when autogenerateColumns is false.',
    },
    dataProjection: {
      rule: 'With explicit columns and autogenerateColumns=true, bind data to a new object containing only visible and behavior-needed keys. A .map(r => r) identity map or {...r} spread is not a projection and can leak undeclared datasource fields.',
      safeExample: '{{queries.listRows.data.map(r => ({id:r.id,name:r.name,status:r.status}))}}',
      unsafeExamples: ['{{queries.listRows.data.map(r => r)}}', '{{queries.listRows.data.map(r => ({...r,name:r.name}))}}'],
    },
    hiddenDataColumns: {
      rule: 'When a field is needed by row actions or selectedRow but must not display, keep it in Table data and declare it in columns with columnVisibility=false. This preserves the key while preventing autogenerateColumns from leaking it as a visible column.',
      columnExample: {
        id: 'record-id',
        name: 'ID',
        key: 'id',
        columnType: 'string',
        columnVisibility: false,
        autogenerated: false,
      },
    },
    inlineEditing: {
      selection: 'selectedRow and rowData contain the original source row, not the pending inline edits. selectRowOnCellEdit does not change this contract.',
      pendingRows: 'Read pending full rows with Object.values(components.<table>.dataUpdates || {}). dataUpdates and changeSet are objects keyed by row indexes, not database primary keys; updatedData contains all rows with edits merged.',
      saveEvent: 'The native Save changes footer fires onBulkUpdate. Wire a supported mutation to that event before exposing the footer; an editable cell or visible Save control alone does not persist anything.',
      perRowSave: 'For a per-row Save action, find the pending row by its stable primary key, not its filtered/sorted position. Use selectedRow only for identity; do not save selectedRow field values as if they were edited values. Hide the bulk footer when it has no separate working handler.',
      validation: 'Validate edited numbers for finite, nonnegative values before writing; reject negative values, recompute derived status fields from the edited values, and refresh/reset edits only after confirmed success. Verify the saved value after reload.',
    },
    rowActionButtons: {
      recommendedApproach: 'Add a column with columnType="button"; legacy properties.actions.value is deprecated.',
      catalogActionsMeaning: 'Top-level schema.actions are control-component runtime methods, not row-action buttons.',
      propertyPath: 'properties.columns.value[]',
      updateRule: 'Append this column to the complete current columns array; ToolJet replaces arrays wholesale.',
      columnExample: {
        id: 'actions-column',
        name: 'Actions',
        key: 'actions',
        columnType: 'button',
        columnVisibility: true,
        horizontalAlignment: 'left',
        pinPosition: 'right',
        autogenerated: false,
        buttons: [{ id: 'view-action', ...TABLE_BUTTON_DEFAULTS, buttonLabel: 'View' }],
      },
      expressionContext: {
        available: ['rowData', 'cellValue'],
        example: 'Set buttonVisibility to {{rowData.status !== "archived"}} for per-row behavior.',
      },
      cellExpressionContext: {
        rowData: 'The source row object.',
        cellValue: 'The displayed/transformed cell value. For color/visibility rules that need the original field, read rowData.<field> instead.',
      },
      clickBehavior: 'Clicking sets the Table selectedRow and selectedRowId before event handlers run.',
      eventExample: {
        source_id: '<table component id>',
        source_type: 'table_column',
        ref: 'actions::view-action',
        trigger: 'onClick',
        action: { actionId: 'run-query', queryId: '<query id>', queryName: '<query name>' },
      },
      eventRule: 'ref is <column key or name>::<button id>; use components.<table>.selectedRow for source-row identity, not pending inline edits. See inlineEditing before wiring editable-cell saves.',
    },
  },
};
for (const [type, hints] of Object.entries(AUTHORING_HINTS)) {
  if (schemas[type]) schemas[type].authoringHints = hints;
}

// 2026-10-10: every shadcn/ui widget has a style set (Kanban's hint above lists its own), each falling back to the
// app theme, so a design can blend the widgets into its theme or brand.
const SHAD_STYLE_HINT =
  'Every style falls back to the app theme, so set only what the design needs to blend in (its accent, surfaces, borders and text colours), taking colours from the app theme or brand, never the defaults of another product. Radii and sizes are px. Styles are the way to restyle a pack widget: a cssClass only takes effect with workspace Custom styles, and Tailwind class names the pack does not already use are not compiled, so do not rely on either; for a one-off visual a style cannot express, use an Html component. Bind loadingState to the query\'s isLoading (each widget draws a skeleton or spinner in its own shape); tooltip shows on hover.';
const SHAD_STYLE_EXTRAS = {
  ShadButton: 'Each variant keeps its own colours unless set: a set backgroundColor darkens slightly on hover unless hoverBackgroundColor is set; set textColor with it.',
  ShadBadge: 'Each variant keeps its own colours unless set; a tinted chip is a light backgroundColor with a strong textColor of the same hue.',
  ShadTable: 'properties.badgeColors maps badge-column values to colours, e.g. { Paid: "#16a34a", Overdue: "#dc2626" } (tinted chip, coloured text); unnamed values keep the built-in colours.',
  ShadStat: 'positiveColor and negativeColor colour the change badge (text on a light tint) for trend "up" and "down"; unset keeps a neutral outline badge.',
  ShadAreaChart: 'properties.seriesLabels names each series in the legend and tooltip ({ revenue: "Revenue" }); without it the field name is shown made readable. chartColor alone gives an on-brand palette (lighter tints and a deeper shade of it for later series); properties.colors lists explicit series colours in order.',
  ShadBarChart: 'properties.seriesLabels names each series in the legend and tooltip ({ food_cost_pct: "Food cost" }); without it the field name is shown made readable. chartColor alone gives an on-brand palette (lighter tints and a deeper shade of it for later series); properties.colors lists explicit series colours in order.',
  ShadPieChart: 'chartColor alone gives an on-brand palette (lighter tints and a deeper shade of it for later slices); properties.colors lists explicit slice colours in order.',
  ShadInput: 'accentColor colours the focus ring.',
  ShadTextarea: 'accentColor colours the focus ring.',
  ShadSelect: 'accentColor colours the focus ring.',
  ShadDatePicker: "accentColor colours the focus ring and the calendar's selected days.",
  ShadProgress: 'barColor colours the bar; the track is a tint of it unless trackColor is set.',
};
for (const [type, schema] of Object.entries(schemas)) {
  if (!type.startsWith('Shad') || type === 'ShadKanban') continue;
  schema.authoringHints = {
    ...schema.authoringHints,
    styles: [SHAD_STYLE_HINT, SHAD_STYLE_EXTRAS[type]].filter(Boolean).join(' '),
  };
}

// 2026-10-10: the pack's new widgets, one usage hint each (data shapes, sizing, binding patterns).
const SHAD_USAGE = {
  ShadNumberInput: 'value is a number or null. Put units in prefix/suffix, not the label; min/max are validation.minValue/maxValue. Height 64 with a label, 36 without, +24 with help text.',
  ShadPasswordInput: 'showStrength adds a weak/fair/strong meter (16px) for sign-up forms; exposes strength. Height 64 with a label.',
  ShadPhoneInput: 'Save value (E.164, e.g. +442071234567); isValid is false for an invalid number, so gate the submit button on it. defaultCountry is an ISO code. Height 64 with a label.',
  ShadCurrencyInput: 'value is a plain number; show formattedValue elsewhere. currency is an ISO code, locale formats it. Height 64 with a label.',
  ShadOtpInput: 'Run the verification query on onComplete; exposes value and isComplete. length 4 to 8. Height 64 with a label.',
  ShadTimePicker: "value is 'HH:mm' (24-hour); minTime/maxTime take '09:00' or '9:00 AM'. Height 64 with a label.",
  ShadDateTimePicker: "value is 'YYYY-MM-DDTHH:mm', also selectedDate, selectedTime and unixTimestamp (ms); defaultValue takes ISO text, 'YYYY-MM-DD HH:mm' or a timestamp. Height 64 with a label.",
  ShadCombobox: 'options [{ label, value, description?, icon?, group?, disabled? }]; read components.<name>.value or selectedOption. Server-side search: bind the query to searchText and turn serverSideSearch on. Height 64 with a label, 36 without.',
  ShadMultiselect: 'options as for ShadCombobox; read components.<name>.values (an array) or selectedOptions. Height 64 with a label.',
  ShadTagsInput: 'defaultValue is an array of text; exposes values (the array). Height 64 with a label; it grows as tags wrap.',
  ShadColorPicker: "value is '#rrggbb' ('#rrggbbaa' with allowAlpha); swatches is an array of hex values.",
  ShadRating: 'value is 0 when unrated; readOnly for display. About 24px tall, +22 with a label.',
  ShadFileUpload: 'file [{ name, type, size, content (text), base64Data, dataURL, parsedData? }]: upload base64Data. About 160px tall (180 with a label) plus about 66px per listed file.',
  ShadImage: "aspectRatio 'auto' fills the drawn box; a ratio such as '16/9' sizes it from the width. Fallback shows when the URL is empty or fails.",
  ShadIcon: "Any lucide icon name (kebab or Pascal case). { icon: 'users', tone: 'primary', chip: 'square' } is the tinted icon chip of a KPI card; 40px tall.",
  ShadLink: 'linkTarget opens in targetType new or same tab; with no target it acts as a button (onClick). 24px tall.',
  ShadTags: "Read-only chips from an array or comma text; tagColors { Paid: '#16a34a' } tints them. 24px per line.",
  ShadCircularProgress: 'value 0 to 100; centerText value, custom or none with a sub-label. Height equals the size.',
  ShadSpinner: 'For an inline busy state; most widgets have loadingState instead. 24px tall, 52 with the label below.',
  ShadKeyValue: "A record's details: an object or [{ label, value, type?, format? }], types text, number, currency, date, badge, link, boolean; 1 to 4 columns. About 41px per row inline.",
  ShadTimeline: 'items [{ title, description?, time, status or color, icon? }]; status words (done, active, pending, failed...) map to theme colours. About 66px per item with a description.',
  ShadSteps: 'steps [{ id, title, description? }], currentStep is an id; setStep, nextStep, previousStep; exposes currentStepIndex. 60px tall, 78 with descriptions.',
  ShadPagination: 'numberOfPages, or totalRecords with pageSize; onPageChange; offset = (components.<name>.currentPageIndex - 1) * pageSize. 36px tall.',
  ShadDropdownMenu: "triggerType 'icon' gives a row '⋯' menu; branch on components.<name>.lastClickedOption.value in onSelect. 36px tall.",
  ShadButtonGroup: "mode 'single' with defaultValue is a view switcher: bind components.<name>.value. 'actions' fires onClick with lastClicked. 36px tall, +22 with a label.",
  ShadNavigation: 'A vertical sidebar fills its height; a horizontal top bar is 40px. Wire onClick to switch-page on components.<name>.value (selectedItem is the clicked item); selectItem on page load does not fire onClick.',
  ShadCalendar: "An inline month (about 300x250 per month); markers [{ date: 'YYYY-MM-DD', label, color }]; query the visible month with visibleStart/visibleEnd.",
  ShadCarousel: "slides [{ image, title?, description?, link? }]; height follows width and aspectRatio (+28 for dots, +52 for captions below); aspectRatio 'fill' fills a fixed height.",
  ShadLineChart: "Rows [{ month, revenue, expenses }] with xField 'month' and yFields ['revenue', 'expenses']; referenceValue draws a target line; yAxisFormat percent expects values already in percent. 200 to 320px tall.",
  ShadComboChart: "Bars and lines over one x axis: barFields ['revenue'], lineFields ['margin']; rightAxisFields ['margin'] puts a different unit (a rate, a percent) on its own right axis with rightAxisFormat. 240 to 340px tall.",
  ShadScatterChart: "Two measures per row: xField and yField; sizeField makes bubbles, groupField colours and a legend per value, nameField titles the tooltip; referenceX/referenceY split it into quadrants. 260 to 360px tall.",
  ShadFunnelChart: "Ordered stages [{ stage: 'Visited', count: 12480 }] with stageField and valueField; each stage shows its value and conversion from the one before (conversionBase 'first' for overall). About 44px per stage.",
  ShadHero: "The top of a page that should read as a product (a personal or customer-facing app, a dashboard home, a front desk): one hero in place of a heading and subtitle. background 'tint' or 'gradient' for a staff tool; 'image' with imageUrl, or 'dark', for a premium or consumer page; meta for the 2 or 3 facts that matter today; actionLabel for the page's main action (onActionClicked). A greeting is the hero's own title ('Good morning, Ada') with one subtitle line of what needs attention; the one number that matters goes in the aside (asideValue '$12,480' or 12480, asideLabel 'Revenue today' above it), or up to four header facts as asideValue [{ label: 'Open', value: 14 }] with asideLabel as their heading. Never float a separate Text, Stat or status line beside or over the hero: put it in subtitle, meta or the aside. With an aside the actions sit under the text; a hero narrower than 560px stacks text, aside, actions. About 150px tall, 190 with actions.",
  ShadCardGrid: "Things with a face as cards instead of table rows: recipes, products, listings, rooms, people, tasks. imageField when rows have photos (without it the cards have no picture area; never draw an SVG or data: image as a picture), badgeField for a state, descriptionField for a line of detail, metaFields for 2 or 3 facts ('prep:{} min, serves:Serves'). More on a card: badgeFields for extra chips ('diet, spice', up to 4 with badgeField), eyebrowField for a small caps line above the title (a category, a city, a team, a code), avatarField for an owner or host (a photo URL, else initials), progressField for a percentage bar (a project, a goal, a course). layout 'row' puts the image left of the text: listings, people and a compact catalogue in two columns. onCardClicked with selectedItem opens details. About 300px per row with images, 150 without or in rows.",
  ShadSummaryStrip: "Three to six headline figures in one row with hairline separators, above or beside a table or a chart, in place of a row of separate stat cards: items [{ label, value, delta, caption }] with valueFormat 'currency' (an item's own format overrides it), numeric deltas signed as percents, lowerIsBetter for churn or refunds. One strip per data view; use ShadStat when a figure needs a trend line or a progress bar. About 90px tall, 110 with captions.",
  ShadRecordList: "A short list of records as two-line rows beside a chart or a table, the 'recent orders', 'today's bookings', 'who is on shift' or 'latest tickets' panel: titleField, metaFields for the second line ('contact, due|date:Due {}'), statusField for a toned chip, valueField with valueFormat for an amount or a date on the right, avatarField for a photo or a person's initials, progressField for a percentage bar under the meta line (onboarding, a project's completion). onItemClicked with selectedItem opens details. Use ShadTable for long, sortable or editable data. About 60px per row plus 2.",
  ShadProgressList: "Goals, budgets, quotas, capacity and onboarding steps as rows of label, 'value of target' and a bar, in place of a table of percentages or a stack of ShadProgress widgets: data rows with labelField, valueField and targetField (or percentField 0 to 100 when the data already has a percentage; a value with no target is read as the percentage), valueFormat 'currency' (with currency) for budgets and 'number' for counts. statusField chips tone the bar by their words (On track green, At risk amber, Over budget or Behind red; a bare tone name success, warning, danger or info colours the bar with no chip); without a status, autoTone 'limit' turns budgets and quotas amber from 80% and red over 100%, 'goal' turns a target green at 100%. captionField is a short line under the bar ('12 days left', 'Renewals due in November'). listStyle 'plain' inside a card, 'card' on its own; barSize 'thin' for a dense side panel. onItemClicked with selectedItem opens details. About 64px per row, 76 with captions.",
  ShadSchedule: "Rooms, desks, shifts, on-call rotas, vehicles, equipment and appointments: resources down the side, time across, bookings as blocks, in place of a table of start and end times or a Calendar when the question is who or what is free when. scale 'hours' is one day (date, empty for today; dayStart and dayEnd in hours; slotMinutes for empty slots), scale 'days' is a run of days (days 7 for a week, 14 for a rota). resources [{ id, name, caption }] (caption: seats, role, plate); bookings rows mapped through resourceField (a resource id or name), startField and endField (ISO date-times, 'YYYY-MM-DD HH:mm', 'HH:mm' on the shown day, or 'YYYY-MM-DD' for whole days), titleField, subtitleField (who), statusField (Confirmed green, Tentative or Pending amber, Cancelled red and struck through). Wire onSlotClicked to open a booking form prefilled from components.<name>.selectedSlot { resourceId, resource, start, end, date, startTime, endTime }, and onBookingClicked to a details sheet from selectedBooking; after saving, refresh the bookings query. resourceTitle names the column ('Room', 'Engineer'). Full width; about 40px plus 56px per resource.",
  ShadChat: "A conversation: an assistant, a support thread, a team or customer chat, a care team, in place of a Table of messages or Html bubbles. initialChat is the history: an array of { message, type, name, avatar, timestamp, messageId } with type 'message' for this app's user (right) and 'response' for the other side (left). Bound to a messages query, map its rows: {{(queries.getMessages.data || []).filter(m => m.thread_id === variables.threadId).map(m => ({ message: m.body, type: m.sender === 'agent' ? 'message' : 'response', name: m.author, timestamp: m.sent_at, messageId: 'msg-' + m.id }))}}; a new value (another thread picked, the query refreshed) replaces the history. userName and userAvatar, respondentName and respondentAvatar name the two sides when a message has no name. Sending fires onMessageSent with the text in components.<chat>.lastMessage.message (lastMessage is the whole message object, so save .message, not lastMessage, in a text column). Wire onMessageSent to the save or AI query; on that query's success run the appendHistory action ({{ { message: <reply text>, type: 'response', name: <sender> } }}) or refresh the history query, with setResponseLoading true before and false after (a typing indicator), and setError on failure. A RunJS query can drive it in one place: await components.<chat>.setResponseLoading(true); await queries.save.run(); await components.<chat>.appendHistory({ message, type: 'response' }); await components.<chat>.setResponseLoading(false). loadingHistory shows the history loading, disableInput blocks sending (with emptyText and placeholder saying why, such as before a check-in is done). Replies render markdown (lists, bold, tables); the user's own turns are plain text. Set chatTitle '' and both header buttons off (enableClearHistoryButton, enableDownloadHistoryButton) when a card title already names it, or the header is an empty band. Fixed height (the messages scroll inside): 420 to 640px, a card, a page column or a side sheet; never fake chat bubbles with Text or Html.",
  ShadQuestionnaire: "A step-by-step questionnaire: intake, onboarding, a survey, a triage or an assessment, one question at a time with progress, Previous, Skip (optional questions, not the last) and Next, in place of a long Form or a Tabs wizard. items is the question list: [{ name, prompt, description, required, type 'single' | 'multiple' | 'text', choices: ['Label'] or [{ label, value, description }], other: true or { label, placeholder } for a typed 'Other' answer, placeholder, multiline: false for a one-line text answer (a name, an email) }]. A required question blocks Next until answered (an Other picked but left empty does too). components.<q>.answers is keyed by item name: single gives the choice's value (or the typed Other text), multiple an array (Other text last: join it, [].concat(a.equipment || []).join(', '), for a text column), text a string. Run the save query on onSubmit, reading the answers there; the widget then shows completeTitle and completeText (completeTitle can bind to an answer: 'You are all set, ' + components.<q>.answers.preferred_name), with an 'Edit answers' link back. onStepChanged with currentIndex and currentItem.name can drive a side panel ('Why we ask'); the reset action starts a new response (a 'Start another' button shown while isComplete), goTo jumps. defaultAnswers restores saved answers. Write prompts as questions and choices as short labels with a one-line description. It draws its own card (surface 'card'; 'plain' inside a card or a dialog) and fits each question's height (dynamicHeight, on by default): give it the height of a typical question (about 160px plus 58px per choice) and nothing pinned right under it that would be pushed down.",
  ShadMap: "Places on a map, key-free (open tiles that follow the light or dark theme): delivery stops and routes, field jobs and service zones, stores, sites, technicians, listings, incidents, in place of a table of addresses when where matters. data rows with latField and lngField (numbers or numeric text; rows without valid coordinates are skipped and counted in a footnote, so geocode addresses in the query first), titleField, subtitleField (the address), statusField and idField. Pin colours: statusField's words (Delivered or Done green, Delayed, Pending or Under offer amber, Failed, Overdue or Overloaded red, Open, Scheduled or In transit blue, Sold grey); when two states would share a colour (Open and Scheduled are both blue), set statusColors { Open: 'warning', Scheduled: 'info', Reserved: '#7c3aed' }; showLegend (on) explains the colours with counts. labelField: a stop number inside the pin (dispatch) or a price pill ('€450k'; map the rows to a formatted label first) for listings; iconField: a lucide icon per row ('snowflake', 'droplets', 'zap', 'wrench'). Routes: connectMarkers true with routeField (the driver or van: one line each, its own colour, in the legend), routeOrderField (the stop number) and routeStart (the depot { lat, lng }); or routes, a second dataset of lines { name, path: [[lat, lng], ...] or a GeoJSON LineString, status or color }; routeColors names a colour per line. Areas (service zones, territories, geofences, delivery radius): areas rows with an outline ([[lat, lng], ...], a GeoJSON Polygon or JSON text in areaShapeField) or a circle (lat, lng and a radius in metres), named by areaTitleField and filled by areaStatusField's tone (Busy amber, Overloaded red) or the row's color. popupFields lists what the popup shows under the title ('eta:ETA {}, driver, total|currency'). Wire onMarkerClick to a details sheet or a side panel from components.<map>.selectedMarker (the row) and selectedMarkerId; a list beside the map calls selectMarker(id) on its row click to bring the pin into view and open its popup. onShapeClicked with selectedShape (the route or area row) and selectedShapeType. To choose a place in a form (a new job, a new site), a ShadMap with pickLocation true and showSearch true (data '{{[]}}', defaultCenter and defaultZoom 11 on the city, fitToMarkers false, about 260px tall): the user searches an address or clicks; save components.<map>.pickedLocation.lat / .lng and .address, and react in onLocationPicked; defaultPickedLocation shows the saved spot when editing. display 'heat' (or 'both') shows density, weighted by heatField. fitToMarkers (on) opens on everything drawn and refits when data changes; off, defaultCenter at defaultZoom (12 a city, 15 a street). clusterMarkers (on) keeps thousands of rows smooth; set it off for under about 50 pins that should all show, and with numbered stops. Page scroll is never taken by the map (scrollWheelZoom off; Ctrl or Cmd with the wheel zooms); showFullscreen (on) adds a button; mapStyle 'satellite' or showStyleSwitch for site work. onBoundsChange with components.<map>.bounds { northEast, southWest } can drive a 'what is in view' query; onMapClicked exposes clickedLocation. Never put coordinates in an Html widget or an iframe map. Fixed height: 320 to 640px, a page column beside a ShadRecordList or ShadCardGrid of the same rows; not in a fit-to-content container.",
  ShadHeatmapChart: "Two categories against each other shaded by a value: rows [{ day: 'Mon', hour: '09:00', tickets: 12 }] with yField (rows), xField (columns), valueField; yOrder/xOrder fix the order (weekdays, hours). About 32px per row plus 40.",
  ShadRadarChart: "Rows [{ skill: 'Speed', alex: 86 }] with categoryField 'skill'; set maxValue 100 for scores. Keep it square, 240 to 320px.",
  ShadRadialChart: "mode 'progress' (value against maxValue, centre value and label) or 'categories'. Angles 90/-270 a full ring, 180/0 a semicircle gauge (about twice as wide as tall).",
  ShadSparkline: 'data [12, 18, ...] or [{ x, y }]; 24 to 64px tall under a ShadStat; exposes trend (up, down, flat) to bind to the Stat trend.',
};
for (const [type, usage] of Object.entries(SHAD_USAGE)) {
  if (schemas[type]) schemas[type].authoringHints = { ...schemas[type].authoringHints, usage };
}

// 2026-10-10: the shadcn Dialog is ModalV2 in the pack's look: the same slots, close lifecycle and coordinate space.
if (schemas.ShadDialog && schemas.ModalV2) {
  schemas.ShadDialog.renderingHints = schemas.ModalV2.renderingHints;
  schemas.ShadDialog.authoringHints = {
    ...schemas.ModalV2.authoringHints,
    ...schemas.ShadDialog.authoringHints,
    composition:
      'Header: a ShadHeading (level "h4") with a muted ShadText description under it; body: the content or form; footer: ShadButtons, an outline Cancel then the primary action, right-aligned. Set useDefaultButton false and open it with show-modal from a ShadButton or a table row event. variant "sheet" (side "right") is a full-height side panel for record details and edit forms; "dialog" is centred for confirmations and short forms. Body of a record-details sheet: one FlexContainer column holding, top to bottom, the headline figure or status (a ShadStat or a ShadBadge), one ShadKeyValue for the fields (data an array of { label, value, type } from the selected record, columns 2, layout "stacked"), then longer notes in a ShadText; never label and value ShadTexts placed by hand on a grid. Footer: every button inside one FlexContainer row (justifyContent "flex-end", gap 8), the outline or ghost action first, the primary last. Read the record as components.<table>?.selectedRow?.<field> ?? \'-\', or guard on components.<table>?.selectedRow?.id: a selection is {} when nothing is selected, which is truthy.',
  };
}

// 2026-10-10: the pack's inputs validate like the native ones (RenderWidget runs the definition's validation section).
const SHAD_VALIDATION_RULE =
  'customRule fails when it resolves to a non-empty string, which becomes the message: {{components.<name>.value.includes("@") ? "" : "Enter an email"}}. The message shows under the control after the user leaves it or a surrounding Form tries to submit; components.<name>.isValid and isMandatory are exposed, so gate a submit button with disabledState on them.';
const SHAD_VALIDATION = {
  text: `Top-level validation (not properties), each key as {value}: mandatory ("{{true}}"), regex, minLength, maxLength, customRule. ${SHAD_VALIDATION_RULE}`,
  choice: `Top-level validation (not properties), each key as {value}: mandatory ("{{true}}": a value must be picked, or the checkbox checked) and customRule. ${SHAD_VALIDATION_RULE}`,
};
for (const [type, kind] of Object.entries({
  ShadInput: 'text',
  ShadTextarea: 'text',
  ShadSelect: 'choice',
  ShadDatePicker: 'choice',
  ShadCheckbox: 'choice',
  ShadRadioGroup: 'choice',
})) {
  if (schemas[type]) schemas[type].authoringHints = { ...schemas[type].authoringHints, validation: SHAD_VALIDATION[kind] };
}

// Also deliver these contracts in selective authoringHints reads, which intentionally omit
// overview and exposedVariables. Do not expand every compact property response globally.
if (schemas.Calendar) {
  schemas.Calendar.authoringHints = {
    ...schemas.Calendar.authoringHints,
    selection: {
      rule: 'selectedEvent is the projected event, not automatically the source row. Preserve a stable record id and either retain every editor field in the event projection or resolve the original record by that id before prefilling. start/end are converted to JavaScript Date objects; do not confuse them with raw database fields.',
      timing: 'selectedEvent is published before onCalendarEventSelect actions run. Guard empty selection and a missing source row.',
    },
    dateParsing: {
      rule: 'Calendar parses event start/end, defaultDate, startTime and endTime with the same dateFormat. Format every bound string consistently; raw ISO timestamps do not match the default MM-DD-YYYY HH:mm:ss A Z pattern.',
      slots: 'selectedSlots.start/end are formatted strings using dateFormat, not necessarily ISO timestamps.',
    },
  };
}

mkdirSync(resolve(root, 'data'), { recursive: true });
writeCatalog(resolve(root, 'data/component-schemas.json'), schemas);
const total = Object.keys(schemas).length;
const withProps = Object.values(schemas).filter((s) => s.properties.length).length;
console.log(`Harvested ${total} components (${withProps} with property schemas). Skipped: ${skipped.length ? skipped.join(', ') : 'none'}`);
