import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { OmniAPI } from 'src/apis/OmniAPI';

/**
 * `usage_duration` is seconds. The backend reads it straight off
 * `MachineUsage.duration_seconds`, so anything that treats it as minutes is
 * wrong by a factor of sixty.
 */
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
    // Disabled outranks in_use: the machine is out of service by decision, so
    // that is what someone deciding whether to walk over needs to see, even if
    // a usage record is still open against it.
    //
    // The rest of the app does not agree with itself on where this sits -
    // Machines.tsx ranks disabled above maintenance, UseAMachine.tsx ranks
    // maintenance above disabled. This follows the admin table.
    if (m.disabled) return 'disabled';
    if (m.in_use) return 'in_use';
    if (m.maintenance_mode) return 'maintenance';
    return 'available';
};

export const getStatusText = (m: MachineProps): string => {
    const mode = getMode(m);
    // A print that ran its course reads "Completed"; a failed one never does.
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

/** How often the progress bars and "Est. Completion" re-read the clock. */
export const PROGRESS_TICK_MS = 5000;

interface MachineCardProps {
    machine: MachineProps;
    /** Supplied only by the grid. Without it the card renders inert, as in the sidebar. */
    onSelect?: (machine: MachineProps) => void;
    selected?: boolean;
    /** "Clear machine" mode is on and the viewer may clear this one. */
    clearable?: boolean;
    /** Passes the cleared machine, so a caller can tell whose panel went stale. */
    onCleared?: (machine: MachineProps) => void;
    /**
     * Adds a "Progress" row reading the percentage off the same figure the bar
     * draws. The grid cards leave it out, as the Figma does; the sidebar turns
     * it on, so clicking a card tells you how far along it actually is.
     */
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
            // The design draws an empty rule rather than leaving the row blank.
            <dd className="machine-card__value machine-card__value--blank" aria-label="not set" />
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

    // Re-render on a timer so the bar creeps and the status flips to
    // "Completed" without needing a refetch.
    const [, setTick] = useState(0);
    useEffect(() => {
        if (!in_use || failed) return;
        const timer = setInterval(() => setTick((t) => t + 1), PROGRESS_TICK_MS);
        return () => clearInterval(timer);
    }, [in_use, failed]);

    const mode = getMode(machine);
    const progress = mode === 'available' ? 0 : getProgress(usage_start, usage_duration);
    // A machine that is failed, in maintenance or disabled shows a full bar in
    // its own colour, since there is no meaningful proportion to report.
    const fill =
        mode === 'failed' || mode === 'maintenance' || mode === 'disabled' ? 100 : progress;

    const handleClear = async (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (!localStorage.getItem('authToken')) {
            alert('Error, not authenticated. Must be logged in to clear machines.');
            return;
        }
        try {
            await OmniAPI.clear(machine.id);
            onCleared?.(machine);
        } catch (error) {
            console.error('Error clearing machine:', error);
            if (axios.isAxiosError(error)) {
                if (error.response?.status === 404) {
                    alert('Machine not found. Please check the machine ID.');
                    return;
                }
                if (error.response?.status === 403) {
                    alert('Error, not authenticated. Must be logged in to clear machines.');
                    return;
                }
            }
            alert('Failed to clear the machine. Please try again.');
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
                <Row
                    label="Est. Completion"
                    value={
                        usage_start && usage_duration && !failed
                            ? formatEndTime(usage_start, usage_duration)
                            : undefined
                    }
                />
                <Row label="Status" value={getStatusText(machine)} />
                {showProgress && (
                    <Row
                        label="Progress"
                        // Only a running job has a percentage worth reporting;
                        // the rest get the design's empty rule.
                        value={
                            mode === 'in_use' ? `${Math.round(progress)}%` : undefined
                        }
                    />
                )}
            </dl>
            {/*
             * Only a running machine has a proportion to report. Failed,
             * maintenance and disabled draw a full bar as a state marker, so
             * a progressbar announcing 100% there would tell a screen-reader
             * user the print had finished. In those modes the bar is
             * decoration and carries no semantics at all.
             */}
            {mode === 'in_use' ? (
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
        <div className="machine-card-wrap">
            <div
                className={onSelect ? 'machine-card machine-card--selectable' : 'machine-card'}
                data-mode={mode}
                data-selected={selected}
            >
                {body}
                {/*
                 * The click target is an overlay covering the card, not the
                 * card itself. A <button> may only contain phrasing content,
                 * so wrapping the <h3> and the <dl> in one was invalid markup
                 * and flattened the whole card into a single run-on button
                 * name. This keeps the heading and the list as structure a
                 * screen reader can walk, and gives the control a name of its
                 * own. Hover and selection moved to classes on the card for
                 * the same reason: they can no longer hang off the button.
                 */}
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
                <button type="button" className="machine-card__clear" onClick={handleClear}>
                    Clear
                </button>
            )}
        </div>
    );
};

export default MachineCard;
