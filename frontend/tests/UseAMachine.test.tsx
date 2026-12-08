import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DynamicMachineForm } from '../src/components/MyForge/tabs/UseAMachine';

const { getEvery, get } = vi.hoisted(() => ({ getEvery: vi.fn(), get: vi.fn() }));
vi.mock('src/apis/OmniAPI', () => ({ OmniAPI: { getEvery, get } }));
vi.mock('src/components/Auth/useAuth', () => ({ default: () => ({ hasPermission: () => false }) }));

const machines = [{ id: 'a', name: 'Printer A' }, { id: 'b', name: 'Printer B' }];

beforeEach(() => {
    getEvery.mockReset().mockResolvedValue(machines);
    get.mockReset().mockResolvedValue({ resource_slots: [] });
});

afterEach(() => {
    cleanup();
    sessionStorage.clear();
});

function renderForm() {
    render(<MemoryRouter><DynamicMachineForm /></MemoryRouter>);
}

function selectMachine(id: string) {
    fireEvent.change(screen.getByLabelText('Choose a Machine'), { target: { value: id } });
}

it('allows retrying a failed machine list', async () => {
    getEvery.mockRejectedValueOnce(new Error('Offline'));
    renderForm();

    expect((await screen.findByRole('alert')).textContent).toBe('Could not load machines.');
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading machines' }));
    await screen.findByRole('option', { name: 'Printer A' });
    expect(getEvery).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
});

it('allows retrying materials and stops the user from advancing until they load', async () => {
    get.mockRejectedValueOnce(new Error('Offline'));
    renderForm();
    await screen.findByRole('option', { name: 'Printer A' });
    selectMachine('a');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Could not load materials for this machine.');
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading materials' }));
    await screen.findByText("This machine doesn't use any material.");
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
});

it('ignores an old materials response after a different machine is selected', async () => {
    let resolveOld!: (value: unknown) => void;
    get.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    renderForm();
    await screen.findByRole('option', { name: 'Printer A' });
    selectMachine('a');
    await waitFor(() => expect(get).toHaveBeenCalledWith('use', 'a/schema'));
    selectMachine('b');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText("This machine doesn't use any material.");

    await act(async () => resolveOld({ resource_slots: [{
        resource_slot_id: 'old-slot',
        display_name: 'Old machine material',
        valid_resources: [],
    }] }));
    expect(screen.queryByLabelText('Material Quantity')).toBeNull();
    expect(screen.getByText("This machine doesn't use any material.")).toBeTruthy();
});

it('asks for the material type before advancing and preserves the fields when going back', async () => {
    get.mockResolvedValue({ resource_slots: [{
        resource_slot_id: 'filament',
        display_name: 'Filament',
        valid_resources: [{ id: 'pla', name: 'PLA', cost: '0.06', units: 'g' }],
        allow_own_material: false,
        allow_empty: false,
    }] });
    renderForm();
    await screen.findByRole('option', { name: 'Printer A' });
    selectMachine('a');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(await screen.findByLabelText('Material Quantity'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Please select a material for Filament.')).toBeTruthy();
    expect(screen.queryByLabelText(/using your own material/)).toBeNull();

    fireEvent.change(screen.getByLabelText('Material'), { target: { value: 'PLA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('spinbutton', { name: 'Hours' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect((screen.getByLabelText('Material Quantity') as HTMLInputElement).value).toBe('10');
    expect((screen.getByLabelText('Material') as HTMLSelectElement).value).toBe('PLA');
});
