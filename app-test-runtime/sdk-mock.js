/*
  Stands in for @tooljet/custom-component-sdk while an app's tests run. Queries never reach ToolJet: each one answers
  from what the test set with mockQuery, and every run is recorded for queryCalls. A query the test did not mock
  rejects, so a test cannot pass by accident on an unplanned data call.
*/
import React from 'react';

const state = {
  mocks: new Map(),
  calls: new Map(),
  listeners: new Map(),
  globals: undefined,
  path: '/',
  routes: [],
};

const defaultGlobals = () => ({
  currentUser: { id: 'test-user', email: 'test.user@example.com', firstName: 'Test', lastName: 'User', name: 'Test User', signedIn: true, groups: ['all_users', 'admin'] },
  environment: { id: 'test-env', name: 'development' },
  mode: 'view',
  theme: { mode: 'light' },
  app: { id: 'test-app', name: 'Test app', slug: 'test-app' },
});

const theme = {
  mode: 'light',
  colors: { brand: '#3e63dd', brandStrong: '#3451b2', onBrand: '#ffffff', page: '#f8f9fa', surface: '#ffffff', surfaceAlt: '#f1f3f5', surfaceMuted: '#e9ecef', text: '#11181c', textMuted: '#687076', border: '#dfe3e6', borderWeak: '#eceef0', danger: '#e5484d', success: '#30a46c', warning: '#f76808' },
  radius: { default: 6, small: 4, large: 8 },
  fontFamily: 'system-ui, sans-serif',
  antd: {},
  mui: { palette: { mode: 'light' }, shape: { borderRadius: 6 }, typography: { fontFamily: 'system-ui, sans-serif' } },
};

const queryError = (name, message, result) => Object.assign(new Error(message), { name: 'QueryError', query: name, result });

const notify = (name) => (state.listeners.get(name) ?? []).forEach((fn) => fn());

async function runMock(name, params) {
  const list = state.calls.get(name) ?? [];
  list.push(params ?? {});
  state.calls.set(name, list);
  const mock = state.mocks.get(name);
  if (!mock) throw queryError(name, `Query "${name}" ran, but the test did not mock it: call mockQuery('${name}', { data }) first`);
  if (typeof mock === 'function') return await mock(params ?? {});
  if (mock.error !== undefined) throw queryError(name, typeof mock.error === 'string' ? mock.error : mock.error?.message ?? 'Query failed', mock.error);
  return typeof mock.data === 'function' ? await mock.data(params ?? {}) : mock.data;
}

/** Test API: what a query returns. `answer` is { data }, { error }, or a function of the run's parameters. */
export function mockQuery(name, answer) {
  state.mocks.set(name, answer ?? { data: undefined });
}

/** Test API: the parameters of every run of a query, oldest first. */
export function queryCalls(name) {
  return [...(state.calls.get(name) ?? [])];
}

/** Test API: overrides for useGlobals (merged into the defaults). */
export function mockGlobals(overrides) {
  const base = defaultGlobals();
  state.globals = { ...base, ...overrides, currentUser: { ...base.currentUser, ...(overrides?.currentUser ?? {}) } };
}

/** Test API: the code page's starting path and its routes. */
export function mockNavigation({ path = '/', routes = [] } = {}) {
  state.path = path;
  state.routes = routes;
}

export function resetMocks() {
  state.mocks.clear();
  state.calls.clear();
  state.listeners.clear();
  state.globals = undefined;
  state.path = '/';
  state.routes = [];
}

function useQuery(name, options = {}) {
  const enabled = options.enabled !== false;
  const [snapshot, setSnapshot] = React.useState({ data: undefined, loading: false, error: null });
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    const mock = state.mocks.get(name);
    if (enabled && mock && typeof mock === 'object' && mock.runOnLoad) run().catch(() => {});
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, enabled]);
  const run = React.useCallback(
    async (params) => {
      if (!enabled) return snapshot.data;
      if (mounted.current) setSnapshot((s) => ({ ...s, loading: true }));
      try {
        const data = await runMock(name, params);
        if (mounted.current) setSnapshot({ data, loading: false, error: null });
        notify(name);
        return data;
      } catch (error) {
        if (mounted.current) setSnapshot((s) => ({ ...s, loading: false, error }));
        throw error;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, enabled]
  );
  return { ...snapshot, run };
}

function useNavigation() {
  const [path, setPath] = React.useState(state.path);
  const routes = state.routes.map((r) => ({ allowed: true, ...r }));
  const match = (p) => {
    for (const route of routes) {
      const names = [];
      const re = new RegExp('^' + route.path.replace(/:([A-Za-z0-9_]+)/g, (_, n) => (names.push(n), '([^/]+)')) + '/?$');
      const m = re.exec(p);
      if (m) return { ...route, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  };
  return {
    path,
    accessDenied: false,
    routes,
    match,
    navigate: (to) => {
      if (routes.length && !match(to)) return false;
      state.path = to;
      setPath(to);
      return true;
    },
    back: () => {},
    pages: [],
    goToPage: () => {},
    setLeaveWarning: () => {},
  };
}

const useStateOf = (options) => React.useState(options?.initialValue);
const initial = (options) => options?.initialValue;

export const ToolJet = {
  useQuery,
  useGlobals: () => state.globals ?? defaultGlobals(),
  useNavigation,
  useTheme: () => theme,
  useWorkspaceUsers: () => ({ data: [], isLoading: false, error: null, hasMore: false, refetch: async () => [] }),
  useStateString: useStateOf,
  useStateNumber: useStateOf,
  useStateBoolean: useStateOf,
  useStateObject: useStateOf,
  useStateArray: useStateOf,
  useStateEnumeration: useStateOf,
  useStyleString: initial,
  useStyleNumber: initial,
  useStyleBoolean: initial,
  useStyleEnumeration: initial,
  useEventCallback: () => () => {},
  useAction: () => {},
  Slot: () => null,
  useValidation: ({ value, present }) => {
    const [touched, setTouched] = React.useState(false);
    void touched;
    void value;
    void present;
    return { isValid: true, error: '', required: false, touch: () => setTouched(true) };
  },
  useControlState: () => ({ disabled: false, loading: false }),
  useFieldId: () => undefined,
  useFormClear: () => {},
  useRows: () => {},
  RowSlot: () => null,
  useRowResolver: () => (template) => template,
  PopupSlot: () => null,
  useComponentSettings: () => {},
};

export function useToolJetTheme() {
  return theme;
}
