import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  db: {
    networkNode: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    olt: { findUnique: vi.fn() },
    topologyMapping: { count: vi.fn() },
  },
}));
const db: any = mocked.db;

vi.mock('../repositories/base.repository.js', () => ({ db: mocked.db }));
vi.mock('./audit.service.js', () => ({ audit: vi.fn() }));

import { topology } from './topology.service.js';

const odcs = new Map([
  ['odc-dyg', { id: 'odc-dyg', type: 'ODC', code: 'DYG - 01/02/03', name: 'ODC DYG' }],
  ['odc-brn', { id: 'odc-brn', type: 'ODC', code: 'BRN - 05/07/02', name: 'ODC BRN' }],
]);
let odps: any[] = [];

const odpInput = (odcId: string, name = 'ODP') => ({
  odcId,
  name,
  address: 'Jl Fiber',
  latitude: -6.9,
  longitude: 107.6,
  capacityPorts: 8,
  status: 'UNKNOWN',
});

beforeEach(() => {
  vi.clearAllMocks();
  odps = [];
  db.networkNode.findFirst.mockImplementation(async ({ where }: any) => {
    if (where?.type === 'ODC') return odcs.get(where.id) || null;
    if (where?.type === 'ODP') return odps.find(node => node.id === where.id) || null;
    return null;
  });
  db.networkNode.findMany.mockImplementation(async ({ where }: any) =>
    odps.filter(node => node.type === where.type && node.odcId === where.odcId).map(node => ({ code: node.code })),
  );
  db.networkNode.create.mockImplementation(async ({ data }: any) => {
    if (odps.some(node => node.code === data.code)) {
      const error: any = new Error('Duplicate');
      error.code = 'P2002';
      throw error;
    }
    const node = { id: `odp-${odps.length + 1}`, ...data, latitude: null, longitude: null };
    odps.push(node);
    return node;
  });
  db.networkNode.update.mockImplementation(async ({ where, data }: any) => {
    const node = odps.find(item => item.id === where.id);
    return { ...node, ...data };
  });
});

describe('ODP auto code generation', () => {
  it('creates first, second, and third ODP codes from the parent ODC code', async () => {
    const first = await topology('odp').create(odpInput('odc-dyg', 'ODP 1'), {});
    const second = await topology('odp').create(odpInput('odc-dyg', 'ODP 2'), {});
    const third = await topology('odp').create(odpInput('odc-dyg', 'ODP 3'), {});

    expect([first.code, second.code, third.code]).toEqual([
      'DYG - 02/03/01',
      'DYG - 02/03/02',
      'DYG - 02/03/03',
    ]);
  });

  it('starts a separate sequence for a different ODC and inherits its area code', async () => {
    await topology('odp').create(odpInput('odc-dyg', 'ODP DYG'), {});
    const brn = await topology('odp').create(odpInput('odc-brn', 'ODP BRN'), {});

    expect(brn.code).toBe('BRN - 07/02/01');
  });

  it('persists the generated code returned by the database', async () => {
    const created = await topology('odp').create(odpInput('odc-dyg'), {});

    expect(odps.find(node => node.id === created.id)?.code).toBe('DYG - 02/03/01');
  });

  it('does not allow a duplicate ODP code to be created', async () => {
    await topology('odp').create(odpInput('odc-dyg'), {});
    db.networkNode.findMany.mockResolvedValueOnce([]);

    await expect(topology('odp').create(odpInput('odc-dyg'), {})).rejects.toMatchObject({ status: 409 });
  });

  it('does not change the existing ODC code while creating ODPs', async () => {
    const before = odcs.get('odc-dyg')?.code;

    await topology('odp').create(odpInput('odc-dyg'), {});

    expect(odcs.get('odc-dyg')?.code).toBe(before);
    expect(db.networkNode.update).not.toHaveBeenCalled();
  });
});
