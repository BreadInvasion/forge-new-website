import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import GettingStarted from '../src/components/GettingStarted/GettingStarted';
import useAuth from '../src/components/Auth/useAuth';

vi.mock('../src/components/Auth/useAuth', () => ({ default: vi.fn() }));
vi.mock('../src/components/shared/PageRuler', async (importOriginal) => ({
    ...await importOriginal<typeof import('../src/components/shared/PageRuler')>(),
    default: () => null,
}));

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

function LoginDestination() {
    const { state } = useLocation();
    return <div>Sign-in destination {state?.from?.pathname}</div>;
}

it.each([
    [true, 'Machine form'],
    [false, 'Sign-in destination /myforge/create'],
])('routes the machine shortcut with isAuthenticated=%s', (isAuthenticated, destination) => {
    vi.mocked(useAuth).mockReturnValue({ isAuthenticated } as ReturnType<typeof useAuth>);
    vi.stubGlobal('ResizeObserver', class {
        observe() {}
        disconnect() {}
    });

    render(
        <MemoryRouter initialEntries={['/getting-started']}>
            <Routes>
                <Route path="/getting-started" element={<GettingStarted />} />
                <Route path="/myforge/create" element={<div>Machine form</div>} />
                <Route path="/login" element={<LoginDestination />} />
            </Routes>
        </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Use a Machine' }));
    expect(screen.getByText(destination)).toBeTruthy();
});
