import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SiteDialogs, { showAlert, showConfirm } from '../src/components/shared/SiteDialogs';

afterEach(cleanup);

describe('SiteDialogs', () => {
    it('shows alerts in order and restores focus after the last alert', async () => {
        render(<><button>Open alert</button><SiteDialogs /></>);
        const trigger = screen.getByRole('button', { name: 'Open alert' });
        trigger.focus();

        act(() => {
            showAlert('Try again.', 'Request failed');
            showAlert('Your changes were saved.', 'Saved');
        });
        expect(screen.getByRole('alertdialog', { name: 'Request failed' }).textContent).toContain('Try again.');
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(screen.getByRole('alertdialog', { name: 'Saved' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));

        expect(screen.queryByRole('alertdialog')).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });

    it('focuses Cancel and only confirms when the action is pressed', async () => {
        render(<SiteDialogs />);
        let canceled!: Promise<boolean>;
        let confirmed!: Promise<boolean>;
        act(() => {
            canceled = showConfirm('This removes the item.', 'Delete item?', 'Delete');
            confirmed = showConfirm('This removes the record.', 'Delete record?', 'Delete');
        });
        const cancel = screen.getByRole('button', { name: 'Cancel' });
        expect(document.activeElement).toBe(cancel);
        fireEvent.keyDown(cancel, { key: 'Escape' });
        await expect(canceled).resolves.toBe(false);
        expect(screen.getByRole('alertdialog', { name: 'Delete record?' })).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
        await expect(confirmed).resolves.toBe(true);
        expect(screen.queryByRole('alertdialog')).toBeNull();
    });
});
