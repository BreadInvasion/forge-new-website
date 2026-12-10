import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Status from '../src/components/Status/Status';

const { getPublic } = vi.hoisted(() => ({ getPublic: vi.fn() }));
vi.mock('src/apis/OmniAPI', () => ({ OmniAPI: { getPublic } }));
vi.mock('src/components/Auth/useAuth', () => ({ default: () => ({ hasPermission: () => false }) }));
vi.mock('src/components/shared/PageRuler', () => ({ default: () => null }));

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    getPublic.mockReset();
});

it('refreshes while visible, keeps the last result on error, and resumes on return', async () => {
    vi.useFakeTimers();
    let hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    getPublic
        .mockResolvedValueOnce({ loners: [{ id: 'a', name: 'Printer A' }], groups: [] })
        .mockRejectedValueOnce(new Error('Offline'))
        .mockResolvedValueOnce({ loners: [{ id: 'b', name: 'Printer B' }], groups: [] });

    await act(async () => { render(<MemoryRouter><Status /></MemoryRouter>); });
    expect(screen.getByText('Printer A')).toBeTruthy();

    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(screen.getByText(/Showing the last result/)).toBeTruthy();
    expect(screen.getByText('Printer A')).toBeTruthy();

    hidden = true;
    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(getPublic).toHaveBeenCalledTimes(2);

    hidden = false;
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(screen.getByText('Printer B')).toBeTruthy();
    expect(screen.queryByText('Printer A')).toBeNull();
});

it('shows selected group filters in menu order and includes machines from both groups', async () => {
    vi.stubGlobal('ResizeObserver', class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
    getPublic.mockResolvedValue({
        loners: [{ id: 'c', name: 'Ungrouped Printer' }],
        groups: [
            { name: 'Wall', machines: [{ id: 'a', name: 'Wall Printer' }] },
            { name: 'Shelf', machines: [{ id: 'b', name: 'Shelf Printer' }] },
        ],
    });
    render(<MemoryRouter><Status /></MemoryRouter>);
    await screen.findByText('Wall Printer');
    fireEvent.click(screen.getByRole('button', { name: 'Filter machines' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wall' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shelf' }));

    expect(screen.getAllByRole('button', { name: /^Remove filter/ }).map((chip) => chip.getAttribute('aria-label')))
        .toEqual(['Remove filter Shelf', 'Remove filter Wall']);
    expect(screen.getByText('Shelf Printer')).toBeTruthy();
    expect(screen.getByText('Wall Printer')).toBeTruthy();
    expect(screen.queryByText('Ungrouped Printer')).toBeNull();
});
