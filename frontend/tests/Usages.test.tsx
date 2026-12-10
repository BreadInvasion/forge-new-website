import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Usages from '../src/components/MyForge/tabs/Usages';

const getAll = vi.fn();
vi.mock('src/apis/OmniAPI', () => ({
    OmniAPI: { getAll: (...args: unknown[]) => getAll(...args) },
}));

beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
        observe() {}
        disconnect() {}
    });
});

afterEach(() => {
    cleanup();
    getAll.mockReset();
    vi.unstubAllGlobals();
});

it('formats a 45-minute print and the failure time for the member', async () => {
    const failureTime = '2026-12-03T18:00:00Z';
    getAll.mockResolvedValue([{
        semester: 'Fall 2026',
        duration: 2700,
        machine_name: 'Alpha',
        cost: '12.00',
        failed: true,
        failed_at: failureTime,
    }]);

    render(<Usages />);
    const row = await screen.findByRole('row', { name: /Alpha/ });
    const expectedTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
        .format(new Date(failureTime));
    expect(within(row).getByText('0h 45m')).toBeTruthy();
    expect(within(row).getByText(expectedTime)).toBeTruthy();
    expect(within(row).queryByText(failureTime)).toBeNull();
});

it('sorts by numeric cost behind the formatted price', async () => {
    getAll.mockResolvedValue([
        { machine_name: 'Alpha', duration: 60, cost: '12.00' },
        { machine_name: 'Beta', duration: 60, cost: '2.00' },
    ]);

    render(<Usages />);
    await screen.findByRole('row', { name: /Alpha/ });
    fireEvent.click(screen.getByRole('button', { name: 'Cost' }));
    const [, first] = screen.getAllByRole('row');
    expect(within(first).getByText('Beta')).toBeTruthy();
});
