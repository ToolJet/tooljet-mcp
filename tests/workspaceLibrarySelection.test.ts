import { describe, expect, it } from 'vitest';
import { inPackSet, newPackSet } from '../src/packScope.js';
import { loadInstalledPacks } from '../src/packCatalog.js';
import { checkedLibrarySelection, componentLibraryChoices, resolveComponentLibrary, verifyLibrarySelection } from '../src/componentLibrary.js';
import { serverLibraryPacks, toLibraryComponent, missingLibraryPins } from '../src/libraryPack.js';

describe('workspace library selection', () => {
  it('keeps published SDK libraries alongside shipped packs and preserves their picker identity', async () => {
    await inPackSet(newPackSet(), async () => {
      const manifest = { components: { Gauge: { props: [] } } };
      const published = { id: 'orchard-id', correlationId: 'abcd-1234', name: 'Orchard Kit', revisions: [{ version: '1.7.0' }], manifest };
      await loadInstalledPacks(async () => [published, { ...published, id: 'draft', revisions: [] }, { ...published, id: 'internal', name: 'Internal', codeMode: true }], async () => [
        { info: { pack: 'polar', displayName: 'Polar Design', version: '2', hash: 'p' }, manifest },
      ]);
      expect(serverLibraryPacks().map(p => p.libraryName)).toEqual(['Polar Design', 'Orchard Kit']);
      const pick = resolveComponentLibrary({ componentLibrary: 'lib:orchard-id' }, []);
      expect(pick).toMatchObject({ library: 'ui2', selection: 'lib:orchard-id', source: 'saved' });
      const pack = serverLibraryPacks().find(p => p.libraryId === published.id)!;
      const value = 'lib:orchard-id';
      expect(checkedLibrarySelection(value)).toBe(value);
      expect(() => checkedLibrarySelection('lib:draft')).toThrow(/unavailable/);
      expect(() => checkedLibrarySelection(value, 'ui1')).toThrow(/only one/);
      // What names the same library is left to the selection: every selection is UI 2.0, and a pack ID that is its own.
      expect(checkedLibrarySelection(value, 'ui2')).toBe(value);
      expect(checkedLibrarySelection('pack:polar', 'ui2', 'polar')).toBe('pack:polar');
      expect(checkedLibrarySelection('pack:polar', undefined, ' POLAR ')).toBe('pack:polar');
      expect(checkedLibrarySelection(value, 'ui2', pack.prefix.slice(4, -1))).toBe(value);
      expect(() => checkedLibrarySelection(value, 'ui2', 'polar')).toThrow(/only one/);
      expect(() => checkedLibrarySelection('pack:polar', 'ui1', 'polar')).toThrow(/only one/);
      // The refusal names the field that names another library, and only that one.
      expect(() => checkedLibrarySelection('pack:polar', 'ui2', 'tundra')).toThrow(/\(component_pack names a different library\)/);
      expect(() => checkedLibrarySelection('pack:polar', 'ui1', 'polar')).toThrow(/\(component_library names a different library\)/);
      expect(() => checkedLibrarySelection('pack:polar', 'ui1', 'tundra')).toThrow(/\(component_library and component_pack name a different library\)/);
      // An unavailable selection says so first: sending it alone would not help.
      expect(() => checkedLibrarySelection('pack:missing', 'ui2')).toThrow(/unavailable/);
      expect(() => checkedLibrarySelection('pack:missing')).toThrow(/unavailable/);
      const native = { id: 'old', type: 'Button' };
      const gauge = { id: 'new', type: pack.prefix + 'Gauge' };
      expect(verifyLibrarySelection(pick, [{ components: [native, gauge] }], value, ['old'])).toEqual([]);
      expect(verifyLibrarySelection(pick, [{ components: [native] }], value, [])).toHaveLength(1);
      expect(verifyLibrarySelection(pick, [{ components: [{ ...gauge, type: 'Lib_polar_Gauge' }] }], value, [])).toHaveLength(1);
      expect(verifyLibrarySelection(pick, [{ components: [gauge] }], 'pack:polar', [])).toHaveLength(1);
      const stored = toLibraryComponent({ type: pack.prefix + 'Gauge', properties: {} });
      expect(stored).toMatchObject({ type: 'LibraryComponent', properties: { libraryId: { value: published.id }, componentName: { value: 'Gauge' } } });
      expect(missingLibraryPins([stored], {})).toEqual({ abcd1234: '1.7.0' });
    });
  });

  it("refuses a pack ID that is another shipped pack's own, though it is also the selection's catalog ID", async () => {
    await inPackSet(newPackSet(), async () => {
      const manifest = { components: { Button: { props: [] } } };
      await loadInstalledPacks(async () => [], async () => [
        { info: { pack: 'polar-kit', displayName: 'Polar Kit', version: '2', hash: 'a' }, manifest },
        { info: { pack: 'polarkit', displayName: 'Polarkit', version: '2', hash: 'b' }, manifest },
      ]);
      expect(componentLibraryChoices().map(c => [c.value, c.pack])).toEqual([['pack:polar-kit', 'polarkit'], ['pack:polarkit', 'polarkit']]);
      expect(() => checkedLibrarySelection('pack:polar-kit', 'ui2', 'polarkit')).toThrow(/component_pack names a different library/);
      expect(checkedLibrarySelection('pack:polarkit', 'ui2', 'polarkit')).toBe('pack:polarkit');
    });
  });

  it('offers the picker name and server alias for Rocket and distinguishes a workspace library with the same name', async () => {
    await inPackSet(newPackSet(), async () => {
      const manifest = { components: { Gauge: { props: [] } } };
      await loadInstalledPacks(async () => [
        { id: 'orchard-id', name: 'Rocket 2.0', correlationId: 'orchard-ref', revisions: [{ version: '1' }], manifest },
      ], async () => [{ info: { pack: 'shadcn', displayName: 'shadcn UI', version: '2', hash: 's' }, manifest }]);
      expect(componentLibraryChoices()).toEqual([
        { value: 'pack:shadcn', pack: 'shadcn', name: 'Rocket 2.0', aliases: ['shadcn UI'] },
        { value: 'lib:orchard-id', pack: 'liborchardid', name: 'Rocket 2.0' },
      ]);
    });
  });
});
