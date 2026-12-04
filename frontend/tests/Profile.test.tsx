import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { UserPermission } from 'src/enums';
import Profile from '../src/components/MyForge/tabs/Profile';
import useAuth from '../src/components/Auth/useAuth';

vi.mock('../src/components/Auth/useAuth');
const { edit } = vi.hoisted(() => ({ edit: vi.fn() }));
vi.mock('src/apis/OmniAPI', () => ({ OmniAPI: { edit } }));

function renderProfile(permissions: UserPermission[]) {
    vi.mocked(useAuth).mockReturnValue({
        user: {
            id: 'test-user', RCSID: 'testmember', RIN: '900000009', first_name: 'Test',
            last_name: 'Member', major: 'Computer Science', gender_identity: 'notdisclosed',
            pronouns: 'not_shown',
        },
        hasPermission: (permission: UserPermission) => permissions.includes(permission),
        setUser: vi.fn(),
    } as ReturnType<typeof useAuth>);
    render(<MemoryRouter><Profile /></MemoryRouter>);
}

afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.resetAllMocks();
});

it('hides Account IDs from members', () => {
    renderProfile([]);
    expect(screen.queryByRole('region', { name: 'Account IDs' })).toBeNull();
    expect(screen.queryByLabelText('RIN')).toBeNull();
    expect(screen.getByLabelText('First name')).toBeTruthy();
});

it('keeps Account IDs off Edit Profile even for authorized users and saves personal details', async () => {
    edit.mockResolvedValue(undefined);
    renderProfile([
        UserPermission.CAN_EDIT_USERS,
        UserPermission.CAN_EDIT_USER_CORE_INFO,
        UserPermission.CAN_SEE_TABLES,
        UserPermission.CAN_SEE_USERS,
    ]);
    expect(screen.queryByRole('region', { name: 'Account IDs' })).toBeNull();
    expect(screen.queryByLabelText('RCS ID')).toBeNull();
    expect(screen.queryByLabelText('RIN')).toBeNull();

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(edit).toHaveBeenCalledWith('users', 'edit', {
        first_name: 'Updated', last_name: 'Member', major: 'Computer Science',
        gender_identity: 'notdisclosed', pronouns: 'not_shown',
    }));
    await screen.findByText('Profile saved.');
});
