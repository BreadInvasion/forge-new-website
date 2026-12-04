import React, { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { OmniAPI } from 'src/apis/OmniAPI';
import { Resource } from 'src/interfaces';
import { errorMessage } from '../../Admin/AdminForm';

const unitPrice = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
});

interface HourlyMachineFormProps {
    machineId: string;
    name: string;
    hourlyRate: string | number;
    materialSlots?: {
        resource_slot_id: string;
        display_name: string;
        valid_resources: Resource[];
    }[];
    occupied: boolean;
    ownSessionId: string | null;
    backLabel: string;
    onBack: () => void;
    onSaved: () => void;
}

export default function HourlyMachineForm({
    machineId, name, hourlyRate, materialSlots, occupied, ownSessionId, backLabel, onBack, onSaved,
}: HourlyMachineFormProps) {
    const [sessionId, setSessionId] = useState(ownSessionId);
    const [rate, setRate] = useState(hourlyRate);
    const [isOccupied, setIsOccupied] = useState(occupied);
    const [hours, setHours] = useState('');
    const [minutes, setMinutes] = useState('');
    const [materials, setMaterials] = useState<Record<string, { resourceId?: string; amount?: string }>>({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [savedCost, setSavedCost] = useState<number | null>(null);
    const [logId, setLogId] = useState<string | null>(null);
    const duration = (Number(hours) * 60 + Number(minutes)) * 60;
    const money = (value: string | number) => `$${Number(value).toFixed(2)}`;
    const materialBilling = materialSlots !== undefined;
    const selections = (materialSlots ?? []).map((slot) => {
        const choice = materials[slot.resource_slot_id];
        const resourceId = choice?.resourceId ?? (slot.valid_resources.length === 1 ? slot.valid_resources[0].id : '');
        return {
            slot,
            resource: slot.valid_resources.find((item) => item.id === resourceId),
            amount: choice?.amount ?? '',
        };
    });
    const materialCost = selections.reduce((total, { resource, amount }) =>
        total + Number(resource?.cost ?? 0) * Number(amount), 0);

    const updateMaterial = (slotId: string, change: { resourceId?: string; amount?: string }) => {
        setMaterials((previous) => ({ ...previous, [slotId]: { ...previous[slotId], ...change } }));
    };

    const start = async () => {
        setBusy(true);
        setError('');
        try {
            const result = await OmniAPI.edit('use', `${machineId}/hourly/start`, {});
            setSessionId(result.session_id);
            setRate(result.rate);
        } catch (err) {
            setError(errorMessage(err, 'Could not start the session. Please try again.'));
        } finally {
            setBusy(false);
        }
    };

    const refreshAvailability = async () => {
        setBusy(true);
        setError('');
        try {
            const latest = await OmniAPI.get('use', `${machineId}/schema`);
            if (Boolean(latest.manual_materials) !== materialBilling) {
                setError('The billing setup changed. Reopen the form to use the current settings.');
                return;
            }
            setIsOccupied(latest.hourly_occupied);
            setSessionId(latest.hourly_session_id ?? null);
            setRate(latest.hourly_rate);
        } catch (err) {
            setError(errorMessage(err, 'Could not refresh availability. Please try again.'));
        } finally {
            setBusy(false);
        }
    };

    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (busy || savedCost !== null) return;
        const resourceUsages: Record<string, { resource_id: string; amount: string; is_own_material: false }> = {};
        if (materialBilling) {
            if (selections.length !== 2) {
                setError('This machine needs exactly two material slots configured by an admin.');
                return;
            }
            for (const { slot, resource, amount } of selections) {
                if (!resource || !(Number(amount) > 0)) {
                    setError(`Choose a material and enter a quantity greater than zero for ${slot.display_name}.`);
                    return;
                }
                resourceUsages[slot.resource_slot_id] = { resource_id: resource.id, amount, is_own_material: false };
            }
            if (new Set(Object.values(resourceUsages).map(({ resource_id }) => resource_id)).size !== 2) {
                setError('Choose two different materials.');
                return;
            }
        } else if (duration <= 0 || duration > 604_800 || !Number.isInteger(duration)) {
            setError('Enter the actual time used, from one minute to seven days.');
            return;
        }
        const usageId = sessionId ?? logId ?? crypto.randomUUID();
        if (!sessionId) setLogId(usageId);
        setBusy(true);
        setError('');
        try {
            const action = sessionId ? 'finish' : 'completed';
            const result = await OmniAPI.edit('use', `${machineId}/hourly/${action}`, {
                usage_id: usageId,
                ...(materialBilling ? { resource_usages: resourceUsages } : { duration_seconds: duration }),
            });
            setSavedCost(Number(result.cost));
            onSaved();
        } catch (err) {
            setError(errorMessage(err, 'Could not save the usage. You can retry.'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="usage-page">
            <form className="usage-card hourly-form" onSubmit={save}>
                <h1 className="admin-form__title">{name}</h1>
                {savedCost !== null ? <>
                    <p role="status">Usage saved. Charge: <strong>{money(savedCost)}</strong>.</p>
                    <div className="hourly-form__actions"><Link to="/status">View machine status</Link></div>
                </> : <>
                    <p className="hourly-form__rate">{materialBilling ? 'Charged by material quantity' : `${money(rate)} per hour`}</p>
                    {sessionId ? (
                        <p role="status">Your session is in progress. Enter {materialBilling ? 'the quantities used' : 'the actual time'} when you finish.</p>
                    ) : (
                        <section className="hourly-form__start" aria-label="Live availability">
                            <p>{isOccupied ? 'The machine is currently in use.' : 'Starting a session marks the machine In Use on Status.'}</p>
                            {isOccupied
                                ? <button type="button" className="hourly-form__button hourly-form__button--outline" onClick={refreshAvailability} disabled={busy}>Refresh availability</button>
                                : <button type="button" className="hourly-form__button" onClick={start} disabled={busy}>Start session</button>}
                        </section>
                    )}
                    <h2>{sessionId ? 'Finish session' : 'Log completed use'}</h2>
                    <p>{sessionId ? 'Saving this usage makes the machine available.' : 'Logging completed use adds a charge to your history and leaves the current machine status alone.'}</p>
                    {materialBilling && <p>Enter a quantity for both materials.</p>}
                    {materialBilling ? <div className="hourly-form__materials">
                        {selections.map(({ slot, resource, amount }) => (
                            <fieldset key={slot.resource_slot_id} className="hourly-form__material">
                                <legend>{slot.display_name}</legend>
                                {slot.valid_resources.length > 1 && <label>
                                    {slot.display_name} type
                                    <select value={resource?.id ?? ''} disabled={busy} required
                                        onChange={(event) => {
                                            const resourceId = event.target.value;
                                            const next = slot.valid_resources.find((item) => item.id === resourceId);
                                            updateMaterial(slot.resource_slot_id, {
                                                resourceId,
                                                amount: next?.units === resource?.units ? amount : '',
                                            });
                                        }}>
                                        <option value="">Select a material</option>
                                        {slot.valid_resources.map((item) => (
                                            <option value={item.id} key={item.id}>
                                                {item.name} · {unitPrice.format(Number(item.cost))} per {item.units || 'unit'}
                                            </option>
                                        ))}
                                    </select>
                                </label>}
                                <label>
                                    {slot.display_name} quantity{resource?.units ? ` (${resource.units})` : ''}
                                    <input type="number" min="0.00001" step="any" inputMode="decimal" value={amount} disabled={busy}
                                        required
                                        onChange={(event) => updateMaterial(slot.resource_slot_id, { amount: event.target.value })} />
                                </label>
                                {resource && <small>{unitPrice.format(Number(resource.cost))} per {resource.units || 'unit'}</small>}
                            </fieldset>
                        ))}
                    </div> : <div className="hourly-form__time">
                        <label>Hours<input type="number" inputMode="numeric" min="0" max="168" step="1" value={hours} disabled={busy} onChange={(event) => setHours(event.target.value)} /></label>
                        <label>Minutes<input type="number" inputMode="numeric" min="0" max="59" step="1" value={minutes} disabled={busy} onChange={(event) => setMinutes(event.target.value)} /></label>
                    </div>}
                    <p>Estimated charge <strong>{money(materialBilling ? materialCost : Math.max(0, duration) * Number(rate) / 3600)}</strong></p>
                    {error && <p className="usage-card__status usage-card__status--error" role="alert">{error}</p>}
                    <div className="hourly-form__actions">
                        <button type="button" className="hourly-form__button hourly-form__button--outline" disabled={busy} onClick={onBack}>{backLabel}</button>
                        <button type="submit" className="hourly-form__button" disabled={busy}>{sessionId ? materialBilling ? 'Finish and save materials' : 'Finish and save time' : 'Save completed use'}</button>
                    </div>
                </>}
            </form>
        </div>
    );
}
