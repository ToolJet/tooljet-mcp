import { describe, expect, it, vi } from 'vitest';
import { validateTableBatch } from '../src/tableValidation.js';
import { createTablesTool } from '../src/tools/createTables.js';
import type { CreateTableParams, ToolJetClient } from '../src/tooljetClient.js';

function linkedTables(localType: string, remoteType?: string): CreateTableParams[] {
  return [{tableName:'equipment',columns: remoteType ? [{name:'id',type:remoteType,primaryKey:true}] : [{name:'label',type:'string'}]},
    {tableName:'service_log',columns:[{name:'equipment_id',type:localType}],foreignKeys:[{columns:['equipment_id'],referencedTable:'equipment',referencedColumns:['id']}]}];
}

describe('validateTableBatch', () => {
  it.each(['number','float','decimal',' DOUBLE PRECISION '])('rejects floating foreign keys to serial IDs before writes: %s', async type => {
    const tables=linkedTables(type,'serial'); const before=JSON.stringify(tables);
    expect(validateTableBatch(tables).join(' ')).toContain('number is not an integer ID');
    const client={listTables:vi.fn(),createTables:vi.fn()};
    const result=await createTablesTool(client as unknown as ToolJetClient).handler({tables:tables.map(t=>({table_name:t.tableName,columns:t.columns,foreign_keys:t.foreignKeys}))});
    expect(result.isError).toBe(true);
    expect(client.listTables).not.toHaveBeenCalled();
    expect(client.createTables).not.toHaveBeenCalled();
    expect(JSON.stringify(tables)).toBe(before);
  });
  it('handles implicit IDs and allows supported integer aliases without inferring external schemas', () => {
    expect(validateTableBatch(linkedTables('number')).join(' ')).toContain('equipment.id');
    for (const type of ['integer','INT','bigint']) expect(validateTableBatch(linkedTables(type,'serial'))).toEqual([]);
    expect(validateTableBatch(linkedTables('number','number'))).toEqual([]);
    expect(validateTableBatch(linkedTables('number').slice(1))).toEqual([]);
  });
  it('rejects the column names ToolJet DB treats as reserved, case-insensitively, with a rename', () => {
    const errors = validateTableBatch([{
      tableName: 'agendamentos',
      columns: [
        { name: 'id', type: 'serial', primaryKey: true },
        { name: 'data', type: 'timestamp' },
        { name: 'Date', type: 'string' },
        { name: 'nome_cliente', type: 'string' },
      ],
    }]);
    expect(errors.join(' ')).toMatch(/reserved column name "data".*payload or details/);
    expect(errors.join(' ')).toMatch(/reserved column name "Date".*event_date/);
    expect(errors.join(' ')).not.toMatch(/nome_cliente/);
  });

  it('refuses an id that is not serial on a table with no primary key, and names both fixes', async () => {
    for (const type of ['string', 'uuid', 'integer', 'bigint']) {
      const errors = validateTableBatch([{ tableName: 'tasks', columns: [{ name: 'id', type }, { name: 'title', type: 'string' }] }]);
      expect(errors.join(' ')).toMatch(/Table "tasks" declares column "id" as ".*" but marks no column primaryKey/);
      expect(errors.join(' ')).toMatch(/Drop the "id" column \(a serial id primary key is added automatically\), or mark it primaryKey: true/);
    }
    const client = { listTables: vi.fn(), createTables: vi.fn() };
    const result = await createTablesTool(client as unknown as ToolJetClient).handler({
      tables: [{ table_name: 'tasks', columns: [{ name: 'id', type: 'string' }, { name: 'title', type: 'string' }] }],
    });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/declares column "id".*Nothing was saved/);
    expect(client.listTables).not.toHaveBeenCalled();
    expect(client.createTables).not.toHaveBeenCalled();
  });

  it('accepts a serial id with no primary key, and any id once a primary key is declared', () => {
    expect(validateTableBatch([{ tableName: 'tasks', columns: [{ name: 'id', type: 'serial', unique: true }, { name: 'title', type: 'string' }] }])).toEqual([]);
    expect(validateTableBatch([{ tableName: 'tasks', columns: [{ name: 'id', type: 'string', primaryKey: true }] }])).toEqual([]);
    expect(validateTableBatch([{ tableName: 'tasks', columns: [{ name: 'code', type: 'string', primaryKey: true }, { name: 'id', type: 'string' }] }])).toEqual([]);
    // ToolJet DB quotes column names, so ID sits beside the added id without colliding.
    expect(validateTableBatch([{ tableName: 'tasks', columns: [{ name: 'ID', type: 'string' }] }])).toEqual([]);
  });

  it('rejects column types ToolJet DB does not accept and allows every alias the client normalises', () => {
    const errors = validateTableBatch([{
      tableName: 'crews',
      columns: [
        { name: 'id', type: 'serial', primaryKey: true },
        { name: 'hours', type: 'numeric(6,2)' },
        { name: 'shift_start', type: 'time' },
        { name: 'fee', type: 'decimal' },
        { name: 'active', type: 'bool' },
        { name: 'meta', type: 'json' },
        { name: 'seen_at', type: 'datetime' },
      ],
    }]);
    expect(errors.join(' ')).toMatch(/"hours" has type "numeric\(6,2\)", which ToolJet DB does not accept/);
    expect(errors.join(' ')).toMatch(/"shift_start" has type "time"/);
    expect(errors.join(' ')).not.toMatch(/fee|active|meta|seen_at/);
  });
});

// ho-restaurant rg1 (2026-09-26): a money column typed numeric was refused twice with only the list of types, and the
// build then went looking through the workspace's tables. The refusal says what to use for money.
describe('an exact-decimal type', () => {
  it('names what to use for money', () => {
    for (const type of ['numeric', 'numeric(10,2)', 'money']) {
      const errors = validateTableBatch([{ tableName: 't_orders', columns: [{ name: 'total', type }] } as never]);
      expect(errors.join(' ')).toMatch(/money[\s\S]*cents[\s\S]*number/);
    }
  });
});
