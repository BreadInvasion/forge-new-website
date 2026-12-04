import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RecoilRoot } from 'recoil';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, storeSessionToken } from '../src/components/Auth/AuthContext';
import useAuth from '../src/components/Auth/useAuth';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('src/apis/AuthAPI', () => ({ AuthAPI: { refresh } }));

function SessionControls() {
    const { logout, isAuthenticated } = useAuth();
    return <button onClick={logout}>{isAuthenticated ? 'Sign out' : 'Signed out'}</button>;
}

function renderSession() {
    localStorage.setItem('authToken', 'sample-session');
    localStorage.setItem('token_expiration', String(Math.floor(Date.now() / 1000) + 180));
    render(<RecoilRoot><AuthProvider><SessionControls /></AuthProvider></RecoilRoot>);
}

beforeEach(() => { refresh.mockReset(); });
afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
});

describe('session refresh', () => {
    it('does not refresh a newly issued session on activity', () => {
        renderSession();
        storeSessionToken('new-session', Math.floor(Date.now() / 1000) + 180);

        fireEvent.mouseMove(window);
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(refresh).not.toHaveBeenCalled();
    });

    it('uses one request for overlapping activity', async () => {
        let resolve!: (response: unknown) => void;
        refresh.mockImplementation(() => new Promise((done) => { resolve = done; }));
        renderSession();

        fireEvent.mouseMove(window);
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(refresh).toHaveBeenCalledTimes(1);

        await act(async () => resolve({ status: 200, data: { access_token: 'renewed-session' } }));
        expect(localStorage.getItem('authToken')).toBe('renewed-session');
    });

    it('keeps the user signed out if a pending refresh finishes after sign-out', async () => {
        let resolve!: (response: unknown) => void;
        refresh.mockImplementation(() => new Promise((done) => { resolve = done; }));
        renderSession();

        fireEvent.mouseMove(window);
        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
        await act(async () => resolve({ status: 200, data: { access_token: 'renewed-session' } }));

        expect(localStorage.getItem('authToken')).toBeNull();
        expect(screen.getByRole('button', { name: 'Signed out' })).toBeTruthy();
    });

    it('keeps a valid session through a network failure and retries after the cooldown', async () => {
        vi.useFakeTimers();
        refresh.mockRejectedValueOnce(new Error('Offline'))
            .mockResolvedValueOnce({ status: 200, data: { access_token: 'recovered-session' } });
        renderSession();
        await act(async () => { fireEvent.mouseMove(window); });
        expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
        expect(localStorage.getItem('authToken')).toBe('sample-session');

        fireEvent.mouseMove(window);
        expect(refresh).toHaveBeenCalledTimes(1);
        await act(async () => {
            vi.advanceTimersByTime(5000);
            fireEvent.mouseMove(window);
        });
        expect(localStorage.getItem('authToken')).toBe('recovered-session');
    });
});
