import React, { useEffect, useState } from 'react';
import { showAlert, showConfirm } from 'src/components/shared/SiteDialogs';
import axios from 'axios';
import { OmniAPI } from 'src/apis/OmniAPI';

// `usage_duration` is seconds, off MachineUsage.duration_seconds.
export const getEndTime = (usage_start: Date, usage_duration: number) =>
    new Date(usage_start.getTime() + usage_duration * 1000);


export const formatEndTime = (usage_start: Date, usage_duration: number) => {
    const end = getEndTime(usage_start, usage_duration);
    const today = new Date();
    const sameDay =
        end.getFullYear() === today.getFullYear() &&
        end.getMonth() === today.getMonth() &&
        end.getDate() === today.getDate();

    return end.toLocaleString('en-US', {
        ...(sameDay ? {} : { month: 'short', day: 'numeric' }),
        hour: 'numeric',
        minute: 'numeric',
        hour12: true,
    });
};

export const getProgress = (usage_start?: Date, usage_duration?: number) => {
    if (!usage_start || !usage_duration) return 0;
    const start = usage_start.getTime();
    const end = getEndTime(usage_start, usage_duration).getTime();
    if (end <= start) return 100;
    return Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
};

export interface MachineProps {
    id: string;
    name: string;
    in_use?: boolean;
    usage_start?: Date;
    usage_duration?: number;
    hourly_session_id?: string;
    user?: string;
    maintenance_mode?: boolean;
    disabled?: boolean;
    failed?: boolean;
    failed_at?: Date;
    group?: string;
    type?: string;
}

export type MachineMode = 'in_use' | 'failed' | 'maintenance' | 'disabled' | 'available';

export const getMode = (m: MachineProps): MachineMode => {
    if (m.failed) return 'failed';
    // Disabled outranks in_use. Machines.tsx and UseAMachine.tsx disagree on
    // where this sits; this follows the admin table.
    if (m.disabled) return 'disabled';
    if (m.in_use) return 'in_use';
    if (m.maintenance_mode) return 'maintenance';
    return 'available';
};

export const getStatusText = (m: MachineProps): string => {
    const mode = getMode(m);
    if (mode === 'in_use' && getProgress(m.usage_start, m.usage_duration) === 100) {
        return 'Completed';
    }
    switch (mode) {
        case 'failed':
            return 'Failed';
        case 'in_use':
            return 'In Use';
        case 'maintenance':
            return 'Under Maintenance';
        case 'disabled':
            return 'Disabled';
        default:
            return 'Available';
    }
};

export const PROGRESS_TICK_MS = 5000;

interface MachineCardProps {
    machine: MachineProps;
    onSelect?: (machine: MachineProps) => void;
    selected?: boolean;
    clearable?: boolean;
    onCleared?: (machine: MachineProps) => void;
    showProgress?: boolean;
}

const Row: React.FC<{ label: string; value?: string }> = ({ label, value }) => (
    <div className="machine-card__row">
        <dt className="machine-card__label">{label}</dt>
        <span className="machine-card__colon" aria-hidden="true">
            :
        </span>
        {value ? (
            <dd className="machine-card__value" title={value}>
                {value}
            </dd>
        ) : (
            <dd className="machine-card__value machine-card__value--blank">
                <span aria-hidden="true">&mdash;</span>
                <span className="machine-card__sr-only">Not set</span>
            </dd>
        )}
    </div>
);

const MachineCard: React.FC<MachineCardProps> = ({
    machine,
    onSelect,
    selected = false,
    clearable = false,
    onCleared,
    showProgress = false,
}) => {
    const { name, in_use, usage_start, usage_duration, user, failed } = machine;

    const [, setTick] = useState(0);
    useEffect(() => {
        if (!in_use || failed) return;
        const timer = setInterval(() => setTick((t) => t + 1), PROGRESS_TICK_MS);
        return () => clearInterval(timer);
    }, [in_use, failed]);

    const mode = getMode(machine);
    const progress = mode === 'available' ? 0 : getProgress(usage_start, usage_duration);
    const fill =
        machine.hourly_session_id || mode === 'failed' || mode === 'maintenance' || mode === 'disabled' ? 100 : progress;

    const handleClear = async (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (!localStorage.getItem('authToken')) {
            showAlert('Error, not authenticated. Must be logged in to clear machines.');
            return;
        }
        try {
            if (machine.hourly_session_id) {
                if (!await showConfirm('This makes the machine available without recording a charge. The member can log completed use afterward.', 'Clear open session?', 'Clear session')) return;
                await OmniAPI.clear(machine.id, machine.hourly_session_id);
            } else {
                await OmniAPI.clear(machine.id);
            }
            onCleared?.(machine);
        } catch (error) {
            console.error('Error clearing machine:', error);
            if (axios.isAxiosError(error)) {
                if (error.response?.status === 404) {
                    showAlert('Machine not found. Please check the machine ID.');
                    return;
                }
                if (error.response?.status === 403) {
                    showAlert('Error, not authenticated. Must be logged in to clear machines.');
                    return;
                }
            }
            showAlert('Failed to clear the machine. Please try again.');
        }
    };

    const barFill = (
        <div className="machine-card__progress-fill" data-mode={mode} style={{ width: `${fill}%` }} />
    );

    const body = (
        <>
            <h3 className="machine-card__name">{name}</h3>
            <dl className="machine-card__rows">
                <Row label="User" value={user} />
                {!machine.hourly_session_id && <Row
                    label="Est. Completion"
                    value={
                        usage_start && usage_duration && !failed
                            ? formatEndTime(usage_start, usage_duration)
                            : undefined
                    }
                />}
                <Row label="Status" value={getStatusText(machine)} />
                {showProgress && !machine.hourly_session_id && (
                    <Row
                        label="Progress"
                        value={
                            mode === 'in_use' ? `${Math.round(progress)}%` : undefined
                        }
                    />
                )}
            </dl>
            {/* Only a running machine has a proportion; elsewhere the full bar
                is a state marker, so it carries no progressbar semantics. */}
            {mode === 'in_use' && !machine.hourly_session_id ? (
                <div
                    className="machine-card__progress"
                    role="progressbar"
                    aria-valuenow={Math.round(fill)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${name} progress`}
                >
                    {barFill}
                </div>
            ) : (
                <div className="machine-card__progress" aria-hidden="true">
                    {barFill}
                </div>
            )}
        </>
    );

    return (
        <div
            className={
                clearable ? 'machine-card-wrap machine-card-wrap--clearing' : 'machine-card-wrap'
            }
        >
            <div
                className={onSelect ? 'machine-card machine-card--selectable' : 'machine-card'}
                data-mode={mode}
                data-selected={selected}
            >
                {body}
                {/* An overlay, not the card itself: a <button> may only hold
                    phrasing content, so it cannot wrap the <h3> and the <dl>. */}
                {onSelect && (
                    <button
                        type="button"
                        className="machine-card__select"
                        aria-pressed={selected}
                        aria-label={`Select ${name}`}
                        onClick={() => onSelect(machine)}
                    />
                )}
            </div>
            {clearable && (
                <button
                    type="button"
                    className="machine-card__clear"
                    aria-label={`Clear ${name}`}
                    onClick={handleClear}
                >
                    Clear
                </button>
            )}
        </div>
    );
};

export default MachineCard;
