import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import {
  cloudCombine,
  cloudConnect,
  cloudLoad,
  cloudProbe,
  cloudPull,
  cloudSend,
  cloudSendNow,
  cloudSendOver,
  cloudSetAuto,
  cloudSetManual,
  cloudSettle,
  cloudState,
  cloudView,
  derive,
  dropBases,
  open,
  resetCloud,
  seal,
  startCloudSync,
  storeOf,
} from '../src/lib/cloud';
import { newPlan, newPowerPlan, useStore, worldOf } from '../src/store';
import { fakeSupabase, realFetch, SUPA } from './helpers/cloud-fakes';

const worked = (name: string) => ({ ...newPlan(name), targets: [{ item: 'Desc_IronPlate_C', rate: 10 }] });
const at = (hour: number) => new Date(`2026-12-05T${String(hour).padStart(2, '0')}:00:00Z`);
let stop: (() => void) | undefined;

beforeEach(() => {
  useStore.setState({ world: { id: 'w1', name: 'Main' }, worlds: [], plans: [worked('A')], power: [newPowerPlan('Plant 1')] });
  useStore.setState({ active: useStore.getState().plans[0].id, activePower: useStore.getState().power[0].id });
});
afterEach(() => {
  stop?.();
  stop = undefined;
  resetCloud();
  setSystemTime();
  globalThis.fetch = realFetch;
});

const rev = (id = 'w1') => cloudState()!.worlds[id].rev;

describe('copies of the worlds in the player’s own place', () => {
  test('connecting, sending, skipping what did not change and sending what did', async () => {
    const rows = fakeSupabase();
    expect(await cloudConnect(SUPA)).toEqual({ ok: true });
    expect(cloudState()!.worlds.w1).toMatchObject({ auto: true, rev: 0 });
    await cloudSend('w1');
    expect(rev()).toBe(1);
    // The copy and the list of copies.
    expect(rows.size).toBe(2);
    await cloudSend('w1');
    expect(rev()).toBe(1);
    useStore.setState({ plans: [worked('B')] });
    await cloudSend('w1');
    expect(rev()).toBe(2);
    expect(cloudView().remote.w1).toMatchObject({ name: 'Main' });
  });

  test('Send now sends the ticked worlds at once, and leaves an unchanged one alone', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    await cloudSendNow();
    expect(rev()).toBe(1);
    await cloudSendNow();
    expect(rev()).toBe(1);
    useStore.setState({ plans: [worked('B')] });
    await cloudSendNow();
    expect(rev()).toBe(2);
  });

  test('the switch for sending by itself is kept, and Send now still works with it off', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    cloudSetManual(true);
    expect(cloudState()!.manual).toBe(true);
    await cloudSendNow();
    expect(rev()).toBe(1);
    cloudSetManual(false);
    expect(cloudState()!.manual).toBeUndefined();
  });

  test('a device that never saw the copy does not write over it unless told to', async () => {
    const rows = fakeSupabase();
    await cloudConnect(SUPA);
    await cloudSend('w1');
    const code = cloudState()!.code;
    const copies = () =>
      JSON.stringify(
        [...rows.values()]
          .filter((r) => r.rev === 1)
          .map((r) => r.data)
          .sort(),
      );
    const before = copies();
    // Another device (or this one after Disconnect): same first world id, other work in it.
    resetCloud();
    useStore.setState({ plans: [worked('Other')] });
    expect(await cloudConnect(SUPA, code)).toEqual({ ok: true });
    await cloudSendNow();
    expect(cloudView().fail.w1).toBe('exists');
    expect(rev()).toBe(0);
    expect(copies()).toBe(before);
    await cloudSendOver('w1');
    expect(rev()).toBe(2);
    expect(cloudView().fail.w1).toBeUndefined();
  });

  test('reconnecting to a copy that is the same as the world here just takes it up again', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    await cloudSend('w1');
    const code = cloudState()!.code;
    resetCloud();
    await cloudConnect(SUPA, code);
    await cloudSendNow();
    expect(rev()).toBe(1);
    expect(cloudView().fail.w1).toBeUndefined();
  });

  test('the tab in front is not a change', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    await cloudSend('w1');
    const other = worked('Second');
    useStore.setState({ plans: [...useStore.getState().plans, other] });
    await cloudSend('w1');
    expect(rev()).toBe(2);
    useStore.setState({ active: other.id });
    await cloudSend('w1');
    expect(rev()).toBe(2);
  });

  test('an unticked world is noted but not sent; ticking it sends it', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    stop = startCloudSync();
    cloudSetAuto('w1', false);
    useStore.setState({ plans: [worked('B')] });
    await cloudSettle();
    expect(rev()).toBe(0);
    expect(cloudState()!.worlds.w1.changed).toBeGreaterThan(0);
    cloudSetAuto('w1', true);
    await cloudSettle();
    expect(rev()).toBe(1);
  });

  test('a copy older than the world here asks first; loading it anyway puts it in place and keeps the followed save', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    const first = useStore.getState().plans[0].name;
    stop = startCloudSync();
    cloudSetAuto('w1', false);
    setSystemTime(at(11));
    useStore.setState({ plans: [worked('Newer')] });
    await cloudSettle();
    const save = {} as never;
    useStore.setState({ save });
    const asked = await cloudLoad('w1');
    expect(asked).toEqual({ ok: false, why: 'ask', kind: 'older', cloud: at(10).getTime(), mine: at(11).getTime() });
    expect(useStore.getState().plans[0].name).toBe('Newer');
    expect(await cloudLoad('w1', true)).toEqual({ ok: true });
    expect(useStore.getState().plans[0].name).toBe(first);
    expect(useStore.getState().save).toBe(save);
    // What was just loaded is the copy: nothing to send.
    cloudSetAuto('w1', true);
    await cloudSettle();
    expect(rev()).toBe(1);
  });

  test('a world only the cloud has comes in as a world of its own', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    await cloudSend('w1');
    const code = cloudState()!.code;
    // A second device with a world of its own.
    resetCloud();
    useStore.setState({ world: { id: 'mine', name: 'Mine' }, worlds: [], plans: [worked('Other')] });
    expect(await cloudConnect(SUPA, code.toLowerCase())).toEqual({ ok: true });
    expect(Object.keys(cloudView().remote)).toEqual(['w1']);
    expect(await cloudLoad('w1')).toEqual({ ok: true });
    expect(useStore.getState().worlds.map((w) => w.name)).toEqual(['Main']);
    expect(useStore.getState().worlds[0].data.plans[0].name).toBe('A');
    expect(rev()).toBe(1);
  });

  test('a world here that the cloud never saw, with work in it, asks first', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    await cloudSend('w1');
    const code = cloudState()!.code;
    resetCloud();
    useStore.setState({ plans: [worked('Different')] });
    await cloudConnect(SUPA, code);
    expect(await cloudLoad('w1')).toMatchObject({ ok: false, why: 'ask', kind: 'differs' });
    expect(useStore.getState().plans[0].name).toBe('Different');
    expect(await cloudLoad('w1', true)).toEqual({ ok: true });
    expect(useStore.getState().plans[0].name).toBe('A');
  });

  test('work done a moment ago, not yet noted, still counts as newer than the copy', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    stop = startCloudSync();
    setSystemTime(at(11));
    useStore.setState({ plans: [worked('Fresh')] });
    expect(await cloudLoad('w1')).toMatchObject({ ok: false, why: 'ask', kind: 'older' });
  });

  test('a code that opens nothing, and one that is not a code, are told apart', async () => {
    fakeSupabase();
    expect(await cloudConnect(SUPA, 'not a code')).toEqual({ ok: false, why: 'wrong' });
    expect(await cloudConnect(SUPA, '0000-0000-0000-0000-0000-0000')).toEqual({ ok: false, why: 'none' });
    expect(cloudState()).toBeUndefined();
  });

  test('a page without the browser crypto (plain http) says so instead of failing quietly', async () => {
    fakeSupabase();
    const real = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    try {
      expect(await cloudConnect(SUPA)).toEqual({ ok: false, why: 'insecure' });
      expect(await cloudProbe(SUPA)).toEqual({ ok: false, why: 'insecure' });
    } finally {
      if (real) Object.defineProperty(globalThis, 'crypto', real);
    }
    expect(cloudState()).toBeUndefined();
  });

  // What another device would have sent: this world's data changed by `edit`, saved on top of `base`.
  const fromOther = async (edit: (d: Record<string, any>) => Record<string, any>, base: number, hour = 12) => {
    const { id, key } = await derive(cloudState()!.code, 'w1');
    const { save: _, ...data } = worldOf(useStore.getState());
    const r = await storeOf(SUPA).put(
      id,
      base,
      await seal({ kind: 'ficsit-planner-world', version: 3, id: 'w1', name: 'Main', at: at(hour).getTime(), data: edit(data) }, key),
    );
    expect(r.status).toBe(200);
    // What the other device would also have done: noted the save in the list.
    const list = await derive(cloudState()!.code);
    const row = (await storeOf(SUPA).get(list.id)).row!;
    const doc = (await open(row, list.key)) as { worlds: Record<string, { at: number }> };
    doc.worlds.w1.at = at(hour).getTime();
    await storeOf(SUPA).put(list.id, row.rev, await seal(doc, list.key));
  };
  const settled = async () => {
    // A send that follows a merge is queued behind the first one.
    await cloudSend('w1');
    await cloudSend('w1');
  };
  const names = () =>
    useStore
      .getState()
      .plans.map((p) => p.name)
      .sort();

  test('two devices that each added a factory since they last agreed end up with both', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    await fromOther((d) => ({ ...d, plans: [...d.plans, worked('Theirs')] }), 1);
    useStore.setState({ plans: [...useStore.getState().plans, worked('Mine')] });
    setSystemTime(at(13));
    await settled();
    expect(names()).toEqual(['A', 'Mine', 'Theirs']);
    expect(cloudView().fail.w1).toBeUndefined();
    expect(cloudView().notes.w1).toMatchObject({ kind: 'merged', clashes: 0 });
    // The merged world went up on top of theirs.
    expect(rev()).toBe(3);
  });

  test('a change on the other device only, with nothing new here, is simply taken', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    await fromOther((d) => ({ ...d, plans: [...d.plans, worked('Theirs')] }), 1);
    await cloudPull();
    expect(names()).toEqual(['A', 'Theirs']);
    expect(cloudView().notes.w1.kind).toBe('updated');
    expect(rev()).toBe(2);
    // Nothing is sent back for it.
    await settled();
    expect(rev()).toBe(2);
  });

  test('both changed the same value: this device’s stands and the clash is counted', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    await fromOther((d) => ({ ...d, tier: 3 }), 1);
    useStore.setState({ tier: 5 });
    await settled();
    expect(useStore.getState().tier).toBe(5);
    expect(cloudView().notes.w1).toMatchObject({ kind: 'merged', clashes: 1 });
    expect(rev()).toBe(3);
  });

  test('with no record of what was last agreed, a newer copy from another device still stands first', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    dropBases();
    await fromOther((d) => d, 1);
    stop = startCloudSync();
    setSystemTime(at(11));
    useStore.setState({ plans: [worked('B')] });
    await cloudSettle();
    expect(cloudView().fail.w1).toBe('behind');
    expect(rev()).toBe(1);
    // A change made after that copy goes over it.
    setSystemTime(at(13));
    useStore.setState({ plans: [worked('C')] });
    await cloudSettle();
    expect(cloudView().fail.w1).toBeUndefined();
    expect(rev()).toBe(3);
  });

  test('Combine both puts a copy this device never saw together with the world here', async () => {
    fakeSupabase();
    setSystemTime(at(10));
    await cloudConnect(SUPA);
    await cloudSend('w1');
    // A second device with its own work under the same code.
    const code = cloudState()!.code;
    await fromOther((d) => ({ ...d, plans: [...d.plans, worked('Theirs')] }), 1);
    resetCloud();
    useStore.setState({ plans: [worked('Mine')] });
    await cloudConnect(SUPA, code);
    await cloudSend('w1');
    expect(cloudView().fail.w1).toBe('exists');
    await cloudCombine('w1');
    await settled();
    expect(names()).toContain('Mine');
    expect(names()).toContain('Theirs');
    expect(cloudView().fail.w1).toBeUndefined();
    expect(rev()).toBe(3);
  });

  test('a place that can’t be reached is reported, and nothing is marked sent', async () => {
    fakeSupabase();
    await cloudConnect(SUPA);
    globalThis.fetch = (async () => {
      throw new TypeError('blocked');
    }) as unknown as typeof fetch;
    await cloudSend('w1');
    expect(cloudView().fail.w1).toBe('offline');
    expect(rev()).toBe(0);
  });
});
