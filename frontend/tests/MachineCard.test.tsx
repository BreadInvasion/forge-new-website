// What the card renders and what clicking it does.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import MachineCard, { formatEndTime, type MachineProps } from '../src/components/Status/MachineCard';

const clear = vi.fn();
const alertMock = vi.fn();

vi.mock('src/components/shared/SiteDialogs', () => ({
    showAlert: (...args: unknown[]) => alertMock(...args),
}));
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

const statusValue = () => {
    const label = screen.getByText('Status');
    const row = label.closest('.machine-card__row')!;
    return row.querySelector('.machine-card__value')?.textContent ?? null;
};

beforeEach(() => {
    clear.mockReset();
    window.localStorage.clear();
    alertMock.mockReset();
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

    it('shows only status details once a machine is cleared', () => {
        const start = new Date();
        const active = machine({ in_use: true, user: 'member', usage_start: start, usage_duration: 3600 });
        const { rerender } = render(<MachineCard machine={active} showProgress />);
        expect(screen.getByText('member')).toBeTruthy();
        expect(screen.getByText(formatEndTime(start, 3600))).toBeTruthy();

        rerender(<MachineCard machine={machine()} showProgress />);
        expect(statusValue()).toBe('Available');
        expect(screen.queryByText('User')).toBeNull();
        expect(screen.queryByText('Est. Completion')).toBeNull();
        expect(screen.queryByText('Progress')).toBeNull();
    });

    it('shows the user for an open session with no estimated completion', () => {
        render(<MachineCard machine={machine({ in_use: true, user: 'member', hourly_session_id: 'session' })} showProgress />);
        expect(screen.getByText('member')).toBeTruthy();
        expect(statusValue()).toBe('In Use');
        expect(screen.queryByText('Est. Completion')).toBeNull();
        expect(screen.queryByText('Progress')).toBeNull();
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
        expect(screen.queryByText('Progress')).toBeNull();
    });
});

describe('the progress bar', () => {
    const running = machine({
        in_use: true,
        usage_start: new Date(Date.now() - 30 * 60_000),
        usage_duration: 60 * 60,
    });

    it('reports the proportion for a running print', () => {
        render(<MachineCard machine={running} />);
        const now = Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));
        expect(now).toBeGreaterThanOrEqual(49);
        expect(now).toBeLessThanOrEqual(51);
    });

    it('claims no proportion for a state that has none', () => {
        // A full bar here is a state marker, not progress.
        for (const over of [{ failed: true }, { maintenance_mode: true }, { disabled: true }]) {
            const { unmount } = render(<MachineCard machine={machine(over)} />);
            expect(screen.queryByRole('progressbar')).toBeNull();
            unmount();
        }
    });

    it('still draws the bar full, in the colour of its own mode', () => {
        const { container } = render(<MachineCard machine={machine({ failed: true })} />);
        const fill = container.querySelector<HTMLElement>('.machine-card__progress-fill')!;
        expect(fill.getAttribute('data-mode')).toBe('failed');
        expect(fill.style.width).toBe('100%');
    });
});

describe('selecting a card', () => {
    const selectButton = (c: HTMLElement) => c.querySelector('button.machine-card__select');

    it('keeps the heading and the rows out of the button', () => {
        // A button may only contain phrasing content.
        const { container } = render(<MachineCard machine={machine()} onSelect={() => {}} />);
        expect(container.querySelector('button.machine-card')).toBeNull();
        expect(container.querySelector('button h3')).toBeNull();
        expect(container.querySelector('button dl')).toBeNull();
        expect(container.querySelector('.machine-card > h3')).not.toBeNull();
        expect(container.querySelector('.machine-card > dl')).not.toBeNull();
    });

    it('overlays a click target on the grid and none in the sidebar', () => {
        const { container, unmount } = render(
            <MachineCard machine={machine()} onSelect={() => {}} />,
        );
        expect(selectButton(container)).not.toBeNull();
        expect(container.querySelector('.machine-card--selectable')).not.toBeNull();
        unmount();

        const inert = render(<MachineCard machine={machine()} />);
        expect(selectButton(inert.container)).toBeNull();
        expect(inert.container.querySelector('.machine-card--selectable')).toBeNull();
    });

    it('names the control after the machine it selects', () => {
        render(<MachineCard machine={machine()} onSelect={() => {}} />);
        expect(screen.getByRole('button', { name: 'Select Prusa MK4' })).toBeTruthy();
    });

    it('reports the machine that was clicked', () => {
        const onSelect = vi.fn();
        const m = machine();
        const { container } = render(<MachineCard machine={m} onSelect={onSelect} />);
        fireEvent.click(selectButton(container)!);
        expect(onSelect).toHaveBeenCalledWith(m);
    });

    it('announces the selection, and marks the card so it can draw the ring', () => {
        const { container, rerender } = render(
            <MachineCard machine={machine()} onSelect={() => {}} />,
        );
        const card = () => container.querySelector('.machine-card')!;
        expect(selectButton(container)!.getAttribute('aria-pressed')).toBe('false');
        expect(card().getAttribute('data-selected')).toBe('false');

        rerender(<MachineCard machine={machine()} onSelect={() => {}} selected />);
        expect(selectButton(container)!.getAttribute('aria-pressed')).toBe('true');
        expect(card().getAttribute('data-selected')).toBe('true');
    });
});

describe('clearing a machine', () => {
    const failed = machine({ failed: true });

    it('offers Clear only when the viewer may clear', () => {
        const { unmount } = render(<MachineCard machine={failed} />);
        expect(screen.queryByRole('button', { name: 'Clear Prusa MK4' })).toBeNull();
        unmount();

        render(<MachineCard machine={failed} clearable />);
        expect(screen.getByRole('button', { name: 'Clear Prusa MK4' })).toBeTruthy();
    });

    it('refuses to call the API when nobody is signed in', () => {
        render(<MachineCard machine={failed} clearable />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear Prusa MK4' }));
        expect(clear).not.toHaveBeenCalled();
        expect(alertMock).toHaveBeenCalled();
    });

    it('clears the machine and tells the page to refetch', async () => {
        window.localStorage.setItem('authToken', 'token');
        clear.mockResolvedValue({});
        const onCleared = vi.fn();

        render(<MachineCard machine={failed} clearable onCleared={onCleared} />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear Prusa MK4' }));

        await waitFor(() => expect(clear).toHaveBeenCalledWith('m1'));
        await waitFor(() => expect(onCleared).toHaveBeenCalledWith(failed));
    });

    it('does not tell the page to refetch when the clear failed', async () => {
        window.localStorage.setItem('authToken', 'token');
        clear.mockRejectedValue(new Error('boom'));
        const onCleared = vi.fn();
        vi.spyOn(console, 'error').mockImplementation(() => {});

        render(<MachineCard machine={failed} clearable onCleared={onCleared} />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear Prusa MK4' }));

        await waitFor(() => expect(alertMock).toHaveBeenCalled());
        expect(onCleared).not.toHaveBeenCalled();
    });

    it('does not select the card when Clear is pressed', () => {
        window.localStorage.setItem('authToken', 'token');
        clear.mockResolvedValue({});
        const onSelect = vi.fn();

        render(<MachineCard machine={failed} clearable onSelect={onSelect} />);
        fireEvent.click(screen.getByRole('button', { name: 'Clear Prusa MK4' }));
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('leaves Clear reachable rather than buried under the overlay', () => {
        // Clear is a sibling of the card, so the overlay cannot bury it.
        const { container } = render(
            <MachineCard machine={failed} clearable onSelect={() => {}} />,
        );
        const clearButton = screen.getByRole('button', { name: 'Clear Prusa MK4' });
        expect(container.querySelector('.machine-card')!.contains(clearButton)).toBe(false);
        expect(clearButton.parentElement?.classList.contains('machine-card-wrap')).toBe(true);
    });

    it('dims the card only while it is clearable', () => {
        const { container, rerender } = render(<MachineCard machine={failed} />);
        const wrap = () => container.querySelector('.machine-card-wrap')!;
        expect(wrap().classList.contains('machine-card-wrap--clearing')).toBe(false);

        rerender(<MachineCard machine={failed} clearable />);
        expect(wrap().classList.contains('machine-card-wrap--clearing')).toBe(true);
    });
});
