import { describe, expect, test } from 'bun:test';

import { cleanup, fireEvent, render } from '@testing-library/react';
import { RateInput } from '../../src/components/RateInput';

describe('a clock field that commits when left', () => {
  test('left untouched it sends nothing, so the machine count does not step', () => {
    const seen: number[] = [];
    const view = render(<RateInput value={83.13} label="Clock" deferred onChange={(n) => seen.push(n)} />);
    const field = view.getByLabelText('Clock') as HTMLInputElement;
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect(seen).toEqual([]);

    fireEvent.change(field, { target: { value: '75' } });
    expect(seen).toEqual([]);
    fireEvent.blur(field);
    expect(seen).toEqual([75]);
    cleanup();
  });
});

describe('a number too long for its field', () => {
  test('gets smaller type that no stylesheet rule can override', () => {
    const proto = HTMLInputElement.prototype;
    const context = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => 100 });
    HTMLCanvasElement.prototype.getContext = (() => ({ measureText: () => ({ width: 125 }) })) as unknown as typeof context;
    const view = render(<RateInput value={116.25} label="Iron Ore" onChange={() => {}} />);
    const field = view.getByLabelText('Iron Ore') as HTMLInputElement;
    expect(field.style.getPropertyPriority('font-size')).toBe('important');
    Reflect.deleteProperty(proto, 'clientWidth');
    HTMLCanvasElement.prototype.getContext = context;
    cleanup();
  });
});

describe('a worked-out amount', () => {
  test('a disabled field takes no typing and its step buttons are off too', () => {
    const view = render(<RateInput value={6.3} label="Motor" step disabled onChange={() => {}} />);
    expect((view.getByLabelText('Motor') as HTMLInputElement).disabled).toBe(true);
    expect((view.getByLabelText('Up one: Motor') as HTMLButtonElement).disabled).toBe(true);
    expect((view.getByLabelText('Down one: Motor') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
  });
});
