/* Types for '@tooljet/app-test', the API this app's tests (*.test.tsx) import. Written by ToolJet; do not edit. */
declare module '@tooljet/app-test' {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  type Matchers = {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toMatchObject(expected: unknown): void;
    toBeTruthy(): void;
    toBeFalsy(): void;
    toBeNull(): void;
    toBeUndefined(): void;
    toBeDefined(): void;
    toBeGreaterThan(expected: number): void;
    toBeLessThan(expected: number): void;
    toContain(expected: unknown): void;
    toHaveLength(expected: number): void;
    toMatch(expected: string | RegExp): void;
    toBeInTheDocument(): void;
    toBeDisabled(): void;
    toBeEnabled(): void;
    toHaveTextContent(expected: string | RegExp): void;
    toHaveValue(expected: unknown): void;
    toBeChecked(): void;
    toThrow(expected?: string | RegExp): void;
  };
  export function expect(actual: unknown): Matchers & { not: Matchers };
  export function test(name: string, fn: () => unknown | Promise<unknown>): void;
  export namespace test {
    function skip(name: string, fn?: () => unknown): void;
  }
  export const it: typeof test;
  export function describe(name: string, body: () => void): void;
  export function beforeEach(fn: () => unknown | Promise<unknown>): void;
  export function afterEach(fn: () => unknown | Promise<unknown>): void;
  export type QueryAnswer =
    | { data?: unknown; error?: string | { message: string }; runOnLoad?: boolean }
    | ((params: Record<string, unknown>) => unknown);
  export function mockQuery(name: string, answer: QueryAnswer): void;
  export function queryCalls(name: string): Record<string, any>[];
  export function mockGlobals(overrides: Record<string, any>): void;
  export function mockNavigation(options?: { path?: string; routes?: { id: string; path: string; title?: string }[] }): void;
  export const render: (ui: any, options?: any) => any;
  export const screen: any;
  export const within: (element: HTMLElement) => any;
  export const waitFor: <T>(callback: () => T | Promise<T>, options?: { timeout?: number }) => Promise<T>;
  export const fireEvent: any;
  export const act: (callback: () => unknown) => Promise<void> | void;
  export const userEvent: { setup(options?: any): any } & Record<string, any>;
}
