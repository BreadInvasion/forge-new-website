import React, { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { OmniAPI } from 'src/apis/OmniAPI';
import { errorMessage } from '../../Admin/AdminForm';

interface HourlyMachineFormProps {
    machineId: string;
    name: string;
    hourlyRate: string | number;
    occupied: boolean;
    ownSessionId: string | null;
    backLabel: string;
    onBack: () => void;
    onSaved: () => void;
}

export default function HourlyMachineForm({
    machineId, name, hourlyRate, occupied, ownSessionId, backLabel, onBack, onSaved,
}: HourlyMachineFormProps) {
    const [sessionId, setSessionId] = useState(ownSessionId);
    const [rate, setRate] = useState(hourlyRate);
    const [isOccupied, setIsOccupied] = useState(occupied);
    const [hours, setHours] = useState('');
    const [minutes, setMinutes] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [savedCost, setSavedCost] = useState<number | null>(null);
    const [logId, setLogId] = useState<string | null>(null);
    const duration = (Number(hours) * 60 + Number(minutes)) * 60;
    const money = (value: string | number) => `$${Number(value).toFixed(2)}`;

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
        if (duration <= 0 || duration > 604_800 || !Number.isInteger(duration)) {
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
                duration_seconds: duration,
            });
            setSavedCost(Number(result.cost));
            onSaved();
        } catch (err) {
            setError(errorMessage(err, 'Could not save the time. You can retry.'));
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
                    <p className="hourly-form__rate">{money(rate)} per hour</p>
                    {sessionId ? (
                        <p role="status">Your session is in progress. Enter the actual time when you finish.</p>
                    ) : (
                        <section className="hourly-form__start" aria-label="Live availability">
                            <p>{isOccupied ? 'The machine is currently in use.' : 'Starting a session marks the machine In Use on Status.'}</p>
                            {isOccupied
                                ? <button type="button" className="hourly-form__button hourly-form__button--outline" onClick={refreshAvailability} disabled={busy}>Refresh availability</button>
                                : <button type="button" className="hourly-form__button" onClick={start} disabled={busy}>Start session</button>}
                        </section>
                    )}
                    <h2>{sessionId ? 'Finish session' : 'Log completed use'}</h2>
                    <p>{sessionId ? 'Saving the actual time makes the machine available.' : 'Saving past time adds a charge to your history and leaves the current machine status alone.'}</p>
                    <div className="hourly-form__time">
                        <label>Hours<input type="number" inputMode="numeric" min="0" max="168" step="1" value={hours} disabled={busy} onChange={(event) => setHours(event.target.value)} /></label>
                        <label>Minutes<input type="number" inputMode="numeric" min="0" max="59" step="1" value={minutes} disabled={busy} onChange={(event) => setMinutes(event.target.value)} /></label>
                    </div>
                    <p>Estimated charge <strong>{money(Math.max(0, duration) * Number(rate) / 3600)}</strong></p>
                    {error && <p className="usage-card__status usage-card__status--error" role="alert">{error}</p>}
                    <div className="hourly-form__actions">
                        <button type="button" className="hourly-form__button hourly-form__button--outline" disabled={busy} onClick={onBack}>{backLabel}</button>
                        <button type="submit" className="hourly-form__button" disabled={busy}>{sessionId ? 'Finish and save time' : 'Save completed use'}</button>
                    </div>
                </>}
            </form>
        </div>
    );
}
