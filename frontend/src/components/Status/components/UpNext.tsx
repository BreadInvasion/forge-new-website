import React, { useEffect, useState } from 'react';
import MachineCard, { PROGRESS_TICK_MS, getEndTime, type MachineProps } from '../MachineCard';
import StatusPanel from './StatusPanel';

/** How far ahead a machine counts as "up next". */
export const UP_NEXT_WINDOW_MS = 30 * 60 * 1000;

/** Machines still running that finish within the window, soonest first. */
export const getUpNext = (machines: MachineProps[], now: number): MachineProps[] =>
    machines
        .filter((m) => m.in_use && !m.failed && m.usage_start && m.usage_duration)
        .map((m) => ({ machine: m, end: getEndTime(m.usage_start!, m.usage_duration!).getTime() }))
        .filter(({ end }) => end > now && end - now <= UP_NEXT_WINDOW_MS)
        .sort((a, b) => a.end - b.end)
        .map(({ machine }) => machine);

const UpNext: React.FC<{ machines: MachineProps[] }> = ({ machines }) => {
    // The window is relative to now, so a machine joins the list as its finish
    // time comes within half an hour, without a refetch.
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), PROGRESS_TICK_MS);
        return () => clearInterval(timer);
    }, []);

    const upNext = getUpNext(machines, now);

    return (
        <StatusPanel title="Machines Up Next">
            {upNext.length === 0 ? (
                <p className="status-panel__empty">
                    No machines finishing in the next 30 minutes.
                </p>
            ) : (
                upNext.map((machine) => <MachineCard key={machine.id} machine={machine} />)
            )}
        </StatusPanel>
    );
};

export default UpNext;
