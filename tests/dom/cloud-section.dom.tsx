import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { CloudSection } from '../../src/components/CloudSection';
import { cloudState, resetCloud } from '../../src/lib/cloud';
import { newPlan, newPowerPlan, useStore } from '../../src/store';
import { fakeSupabase, realFetch } from '../helpers/cloud-fakes';

afterEach(() => {
  cleanup();
  resetCloud();
  globalThis.fetch = realFetch;
});

const setup = () => {
  const plan = { ...newPlan('A'), targets: [{ item: 'Desc_IronPlate_C', rate: 10 }] };
  useStore.setState({ world: { id: 'w1', name: 'Main world' }, worlds: [], plans: [plan], power: [newPowerPlan('Plant 1')], lang: 'en' });
};

describe('Settings › Cloud', () => {
  test('a place opens its form, an empty form is told so, and connecting lists the worlds with their own tick', async () => {
    setup();
    fakeSupabase();
    const view = render(<CloudSection />);
    for (const name of ['Supabase', 'Firebase', 'WebDAV', 'S3 storage']) view.getByText(name);
    // Drive and OneDrive need this site's ids with Google and Microsoft: a build without them doesn't offer them.
    for (const name of ['Google Drive', 'OneDrive']) expect(view.queryByText(name)).toBeNull();
    // The first place offered here is Supabase.
    fireEvent.click(view.getAllByRole('button', { name: 'Connect' })[0]);
    expect(view.getByText('Selected')).toBeTruthy();
    const go = () => view.container.querySelector<HTMLButtonElement>('.cloud-form .ghost-button.on')!;
    fireEvent.click(go());
    await waitFor(() => view.getByText('Fill in every field first.'));
    fireEvent.change(view.getByLabelText('Project URL'), { target: { value: 'https://abc.supabase.co' } });
    fireEvent.change(view.getByLabelText('Anon key'), { target: { value: 'anon' } });
    fireEvent.click(view.getByRole('button', { name: 'Test' }));
    await waitFor(() => view.getByText('It answers.'));
    fireEvent.click(go());
    await waitFor(() => view.getByText('Disconnect'));
    expect(cloudState()?.provider.kind).toBe('supabase');
    // The open world is listed, ticked, not sent yet.
    expect(view.getByText('Main world')).toBeTruthy();
    expect((view.getByRole('checkbox', { name: 'Main world' }) as HTMLInputElement).checked).toBe(true);
    expect(view.getByText('Not sent')).toBeTruthy();
    // Unticking is kept.
    fireEvent.click(view.getByRole('checkbox', { name: 'Main world' }));
    expect(cloudState()?.worlds.w1.auto).toBe(false);
    // The code is hidden until asked for.
    expect(view.queryByText(/^[0-9A-Z]{4}-/)).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Show' }));
    expect(view.getByText(cloudState()!.code)).toBeTruthy();
    // Disconnecting goes back to the list.
    fireEvent.click(view.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => view.getByText('Firebase'));
    expect(cloudState()).toBeUndefined();
  });

  test('an unreachable place says so and nothing is kept', async () => {
    setup();
    globalThis.fetch = (async () => {
      throw new TypeError('blocked');
    }) as unknown as typeof fetch;
    const view = render(<CloudSection />);
    fireEvent.click(view.getAllByRole('button', { name: 'Connect' })[0]);
    fireEvent.change(view.getByLabelText('Project URL'), { target: { value: 'https://abc.supabase.co' } });
    fireEvent.change(view.getByLabelText('Anon key'), { target: { value: 'anon' } });
    fireEvent.click(view.container.querySelector<HTMLButtonElement>('.cloud-form .ghost-button.on')!);
    await waitFor(() => view.getByText(/Can’t reach it/));
    expect(cloudState()).toBeUndefined();
  });
});
