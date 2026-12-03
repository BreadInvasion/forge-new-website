/**
 * What the card actually renders and what clicking it does.
 *
 * These cover behaviour, not usability: that a disabled machine says so, that
 * selecting one reports the selection, that the Clear button only acts when
 * the viewer is signed in. Whether the page is pleasant to use is not
 * something a test can answer.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import MachineCard, { type MachineProps } from '../src/components/Status/MachineCard';

const clear = vi.fn();
vi.mock('src/apis/OmniAPI', () => ({
    OmniAPI: {
        clear: (...args: unknown[]) => clear(...args),
    },
}));

const machine = (over: Partial<MachineProps> = {}): MachineProps => ({
    id: 'm1',
    name: 'Prusa MK4',
    ...over,
});

/** The "Status : X" row, read off the card. */
const statusValue = () => {
    const label = screen.getByText('Status');
    const row = label.closest('.machine-card__row')!;
    return row.querySelector('.machine-card__value')?.textContent ?? null;
};

beforeEach(() => {
    clear.mockReset();
    window.localStorage.clear();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('what the card shows', () => {
    it('names the machine', () => {
        render(<MachineCard machine={machine()} />);
        expect(screen.getByText('Prusa MK4')).toBeTruthy();
    });

    it('states the machine is available when nothing is wrong', () => {
        render(<MachineCard machine={machine()} />);
        expect(statusValue()).toBe('Available');
    });

    it('says a machine out of service is disabled, not available', () => {
        render(<MachineCard machine={machine({ disabled: true })} />);
        expect(statusValue()).toBe('Disabled');
    });

    it('carries the state on data-mode, which is what the styling hangs off', () => {
        const { container } = render(<MachineCard machine={machine({ failed: true })} />);
        expect(container.querySelector('.machine-card')?.getAttribute('data-mode')).toBe('failed');
    });

    it('gives a disabled machine its own mode rather than falling back to available', () => {
        const { container } = render(<MachineCard machine={machine({ disabled: true })} />);
        expect(container.querySelector('.machine-card')?.getAttribute('data-mode')).toBe(
            'disabled',
        );
    });

    it('leaves a missing value as the design\'s blank rule rather than empty text', () => {
        const { container } = render(<MachineCard machine={machine()} />);
        // No user and no usage, so User and Est. Completion are both blank.
        expect(container.querySelectorAll('.machine-card__value--blank').length).toBe(2);
    });
});

describe('the progress row', () => {
    const running = machine({
        in_use: true,
        usage_start: new Date(Date.now() - 30 * 60_000),
        usage_duration: 60 * 60,
    });

    it('is absent unless asked for, as on the grid cards', () => {
        render(<MachineCard machine={running} />);
        expect(screen.queryByText('Progress')).toBeNull();
    });

    it('reports a percentage for a running print', () => {
        render(<MachineCard machine={running} showProgress />);
        const row = screen.getByText('Progress').closest('.machine-card__row')!;
        expect(row.querySelector('.machine-card__value')?.textContent).toMatch(/^(49|50|51)%$/);
    });

    it('reports no percentage for a machine that is not running', () => {
        render(<MachineCard machine={machine({ disabled: true })} showProgress />);
        const row = screen.getByText('Progress').closest('.machine-card__row')!;
        expect(row.querySelector('.machine-card__value--blank')).not.toBeNull();
    });
});

describe('selecting a card', () => {
    it('is a button on the grid and inert in the sidebar', () => {
        const { container, unmount } = render(
            <MachineCard machine={machine()} onSelect={() => {}} />,
        );
        expect(container.querySelector('button.machine-card')).not.toBeNull();
        unmount();

        const inert = render(<MachineCard machine={machine()} />);
        expect(inert.container.querySelector('button.machine-card')).toBeNull();
        expect(inert.container.querySelector('div.machine-card')).not.toBeNull();
    });

    it('reports the machine that was clicked', () => {
        const onSelect = vi.fn();
        const m = machine();
        const { container } = render(<MachineCard machine={m} onSelect={onSelect} />);
        fireEvent.click(container.querySelector('button.machine-card')!);
        expect(onSelect).toHaveBeenCalledWith(m);
    });

    it('announces the selection through aria-pressed', () => {
        const { container, rerender } = render(
            <MachineCard machine={machine()} onSelect={() => {}} />,
        );
        const card = () => container.querySelector('button.machine-card')!;
        expect(card().getAttribute('aria-pressed')).toBe('false');

        rerender(<MachineCard machine={machine()} onSelect={() => {}} selected />);
        expect(card().getAttribute('aria-pressed')).toBe('true');
    });
});

describe('clearing a machine', () => {
    const failed = machine({ failed: true });

    it('offers Clear only when the viewer may clear', () => {
        const { unmount } = render(<MachineCard machine={failed} />);
        expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
        unmount();

        render(<MachineCard machine={failed} clearable />);
        expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
    });

    it('refuses to call the API when nobody is signed in', () => {
        render(<MachineCard machine={failed} clearable />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
        expect(clear).not.toHaveBeenCalled();
        expect(window.alert).toHaveBeenCalled();
    });

    it('clears the machine and tells the page to refetch', async () => {
        window.localStorage.setItem('authToken', 'token');
        clear.mockResolvedValue({});
        const onCleared = vi.fn();

        render(<MachineCard machine={failed} clearable onCleared={onCleared} />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

        await waitFor(() => expect(clear).toHaveBeenCalledWith('m1'));
        await waitFor(() => expect(onCleared).toHaveBeenCalled());
    });

    it('does not tell the page to refetch when the clear failed', async () => {
        window.localStorage.setItem('authToken', 'token');
        clear.mockRejectedValue(new Error('boom'));
        const onCleared = vi.fn();
        vi.spyOn(console, 'error').mockImplementation(() => {});

        render(<MachineCard machine={failed} clearable onCleared={onCleared} />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

        await waitFor(() => expect(window.alert).toHaveBeenCalled());
        expect(onCleared).not.toHaveBeenCalled();
    });

    it('does not select the card when Clear is pressed', () => {
        window.localStorage.setItem('authToken', 'token');
        clear.mockResolvedValue({});
        const onSelect = vi.fn();

        render(<MachineCard machine={failed} clearable onSelect={onSelect} />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
        expect(onSelect).not.toHaveBeenCalled();
    });
});
