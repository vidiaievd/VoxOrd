jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async () => null,
    setItem: async () => undefined,
    clear: async () => undefined,
  }),
}));
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn() }));

import {
  ACCOUNT_STORAGES,
  AccountData,
  filesFor,
  LEGACY_FILES,
  type AccountDataDeps,
} from './accountData';
import type { DB } from '../db/types';

/** The phone as the module sees it: files, storages, the registry, and a log of what happened. */
function phone(registry: unknown = null) {
  const log: string[] = [];
  let stored: string | null = registry === null ? null : JSON.stringify(registry);
  let open: string | null = null;
  const deps: AccountDataDeps = {
    readRegistry: async () => stored,
    writeRegistry: async value => {
      stored = value;
    },
    openDatabase: name => {
      open = name;
      log.push(`open ${name}`);
      return { name } as unknown as DB;
    },
    closeDatabase: () => {
      log.push('close');
      open = null;
    },
    deleteDatabase: name => {
      if (open === name) open = null;
      log.push(`delete ${name}`);
    },
    prepare: async db => {
      log.push(`prepare ${(db as unknown as { name: string }).name}`);
    },
    setCacheStorage: name => {
      log.push(`cache ${name}`);
    },
    clearStorage: async name => {
      log.push(`clear ${name}`);
    },
    clearHttpCache: async () => {
      log.push('clear http cache');
    },
  };
  return {
    deps,
    log,
    registry: () => (stored === null ? null : JSON.parse(stored)),
    openName: () => open,
  };
}

// The HTTP cache goes first, with every erase (1.8-178).
const clearsOfAccountStorages = ['clear http cache', ...ACCOUNT_STORAGES.map(name => `clear ${name}`)];

describe('accountData (platform plan 91, 1.8-167)', () => {
  it('gives the learner of the stored session the files of the builds before', async () => {
    const p = phone();
    const data = new AccountData(p.deps);

    await data.activate('pia', 'stored');

    expect(p.log).toEqual([
      `open ${LEGACY_FILES.db}`,
      `prepare ${LEGACY_FILES.db}`,
      `cache ${LEGACY_FILES.cache}`,
    ]);
    expect(p.registry()).toEqual({ accounts: { pia: LEGACY_FILES }, legacySettled: true });
  });

  it('deletes the files of the builds before when someone signs in with a password', async () => {
    const p = phone();
    const data = new AccountData(p.deps);

    await data.activate('pia', 'signIn');

    const files = filesFor('pia');
    expect(p.log).toEqual([
      `delete ${LEGACY_FILES.db}`,
      `clear ${LEGACY_FILES.cache}`,
      ...clearsOfAccountStorages,
      `open ${files.db}`,
      `prepare ${files.db}`,
      `cache ${files.cache}`,
    ]);
    expect(p.registry()).toEqual({ accounts: { pia: files }, legacySettled: true });
  });

  it('opens an account of its own for a new learner and erases the one before', async () => {
    const p = phone({ accounts: { bartek: filesFor('bartek') }, legacySettled: true });
    const data = new AccountData(p.deps);

    await data.activate('pia', 'signIn');

    expect(p.log).toEqual([
      `delete ${filesFor('bartek').db}`,
      `clear ${filesFor('bartek').cache}`,
      ...clearsOfAccountStorages,
      `open ${filesFor('pia').db}`,
      `prepare ${filesFor('pia').db}`,
      `cache ${filesFor('pia').cache}`,
    ]);
    expect(p.registry().accounts).toEqual({ pia: filesFor('pia') });
  });

  it('keeps the files of the same learner signing back in after the server ended the session', async () => {
    const p = phone({ accounts: { pia: filesFor('pia') }, legacySettled: true });
    const data = new AccountData(p.deps);

    await data.activate('pia', 'signIn');

    expect(p.log.filter(line => line.startsWith('delete') || line.startsWith('clear'))).toEqual([]);
    expect(p.openName()).toBe(filesFor('pia').db);
  });

  it('does nothing for the account already open', async () => {
    const p = phone({ accounts: {}, legacySettled: true });
    const data = new AccountData(p.deps);
    await data.activate('pia', 'signIn');
    p.log.length = 0;

    await data.activate('pia', 'stored');

    expect(p.log).toEqual([]);
  });

  it('erases the account on sign-out: its file, its cache and the storages without a name', async () => {
    const p = phone({ accounts: {}, legacySettled: true });
    const data = new AccountData(p.deps);
    await data.activate('pia', 'signIn');
    p.log.length = 0;

    await data.erase('pia');

    expect(p.log).toEqual([
      'cache null',
      `delete ${filesFor('pia').db}`,
      `clear ${filesFor('pia').cache}`,
      ...clearsOfAccountStorages,
    ]);
    expect(p.registry().accounts).toEqual({});
    expect(data.activeUserId()).toBeNull();
    expect(p.openName()).toBeNull();
  });

  it('erases an account that adopted the files of the builds before', async () => {
    const p = phone();
    const data = new AccountData(p.deps);
    await data.activate('pia', 'stored');
    p.log.length = 0;

    await data.erase('pia');

    expect(p.log).toContain(`delete ${LEGACY_FILES.db}`);
    expect(p.log).toContain(`clear ${LEGACY_FILES.cache}`);
  });

  it('tells the modules keeping the learner in memory, on a change and on an erase', async () => {
    const p = phone({ accounts: {}, legacySettled: true });
    const data = new AccountData(p.deps);
    const reset = jest.fn();
    data.onReset(reset);

    await data.activate('pia', 'signIn');
    await data.activate('pia', 'stored');
    expect(reset).toHaveBeenCalledTimes(1);

    await data.erase('pia');
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it('runs a sign-out and the next sign-in one after the other', async () => {
    const p = phone({ accounts: {}, legacySettled: true });
    const data = new AccountData(p.deps);
    await data.activate('bartek', 'signIn');
    p.log.length = 0;

    await Promise.all([data.erase('bartek'), data.activate('pia', 'signIn')]);

    expect(p.log.indexOf(`delete ${filesFor('bartek').db}`)).toBeLessThan(
      p.log.indexOf(`open ${filesFor('pia').db}`),
    );
    expect(data.activeUserId()).toBe('pia');
    expect(p.registry().accounts).toEqual({ pia: filesFor('pia') });
  });

  it('starts a new registry over an unreadable one', async () => {
    const p = phone();
    p.deps.readRegistry = async () => '{not json';
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const data = new AccountData(p.deps);

    await data.activate('pia', 'stored');

    expect(p.openName()).toBe(LEGACY_FILES.db);
    warn.mockRestore();
  });

  it('carries on when a file cannot be deleted', async () => {
    const p = phone({ accounts: { bartek: filesFor('bartek') }, legacySettled: true });
    p.deps.deleteDatabase = () => {
      throw new Error('busy');
    };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const data = new AccountData(p.deps);

    await data.activate('pia', 'signIn');

    expect(p.openName()).toBe(filesFor('pia').db);
    warn.mockRestore();
  });
});
