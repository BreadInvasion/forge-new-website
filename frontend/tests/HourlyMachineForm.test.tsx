import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import HourlyMachineForm from '../src/components/MyForge/tabs/HourlyMachineForm';

const { edit } = vi.hoisted(() => ({ edit: vi.fn() }));
vi.mock('src/apis/OmniAPI', () => ({ OmniAPI: { edit } }));
afterEach(cleanup);

it('charges for the selected vinyl price and the separate ink quantity', async () => {
    edit.mockResolvedValue({ cost: '5.50' });
    render(<MemoryRouter><HourlyMachineForm
        machineId="sticker" name="Sticker Printer" hourlyRate={0} occupied ownSessionId="session"
        backLabel="Back" onBack={vi.fn()} onSaved={vi.fn()}
        materialSlots={[
            {
                resource_slot_id: 'vinyl', display_name: 'Vinyl',
                valid_resources: [
                    { id: 'matte', name: 'Matte vinyl', cost: 0.2, units: 'in' },
                    { id: 'gloss', name: 'Gloss vinyl', cost: 0.35, units: 'in' },
                ],
            },
            {
                resource_slot_id: 'ink', display_name: 'Ink',
                valid_resources: [{ id: 'ink', name: 'Ink', cost: 1, units: 'mL' }],
            },
        ]}
    /></MemoryRouter>);

    expect(screen.getByRole('option', { name: /Gloss vinyl.*0\.35 per in/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Vinyl type'), { target: { value: 'matte' } });
    fireEvent.change(screen.getByLabelText('Vinyl quantity (in)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Ink quantity (mL)'), { target: { value: '2' } });
    expect(screen.getByText('$4.00')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Vinyl type'), { target: { value: 'gloss' } });
    expect(screen.getByText('$5.50')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Finish and save materials' }));
    await screen.findByText(/Usage saved/);
    expect(edit).toHaveBeenCalledWith('use', 'sticker/hourly/finish', {
        usage_id: 'session',
        resource_usages: {
            vinyl: { resource_id: 'gloss', amount: '10', is_own_material: false },
            ink: { resource_id: 'ink', amount: '2', is_own_material: false },
        },
    });
});
