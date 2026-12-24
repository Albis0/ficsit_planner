import { cleanup, fireEvent, render } from '@testing-library/react';
import { describe, expect, test } from 'bun:test';
import { FloorBar } from '../../src/components/floor/FloorBar';
import { useStore } from '../../src/store';

describe('the floor’s bottom bar', () => {
  test('folds away everything but the view switch, and remembers it', () => {
    useStore.setState({ floorFolded: false, view: 'graph', mode: 'factory' });
    const view = render(
      <FloorBar>
        <button type="button">Fit</button>
      </FloorBar>,
    );
    expect(view.getByText('Fit')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Hide the floor’s buttons' }));
    expect(view.queryByText('Fit')).toBeNull();
    expect(view.container.querySelector('.view-menu')).toBeTruthy();
    expect(useStore.getState().floorFolded).toBe(true);
    fireEvent.click(view.getByRole('button', { name: 'Show the floor’s buttons' }));
    expect(view.getByText('Fit')).toBeTruthy();
    cleanup();
  });
});
