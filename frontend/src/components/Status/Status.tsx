import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OmniAPI } from 'src/apis/OmniAPI';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import type { AllMachinesStatusResponse, MachineStatus } from 'src/interfaces';
import PageRuler from '../shared/PageRuler';
import MachineCard, { getMode, getProgress, type MachineProps } from './MachineCard';
import { SelectedMachineProvider, useSelectedMachine } from './SelectedMachineContext';
import Highlight from './components/Highlight';
import Toolbar from './components/Toolbar';
import UpNext from './components/UpNext';
import type { FilterGroupDef } from './components/Filter';

import './styles/Status.scss';

export const STATUS_FILTERS = [
    'In Use',
    'Completed',
    'Available',
    'Failed',
    'Under Maintenance',
    'Disabled',
];

const toMachines = (data: AllMachinesStatusResponse): MachineProps[] => {
    const fromGroup = (machine: MachineStatus, group?: string): MachineProps => ({
        id: machine.id,
        name: machine.name,
        in_use: machine.in_use,
        hourly_session_id: machine.hourly_session_id ?? undefined,
        usage_start: machine.usage_start ? new Date(machine.usage_start) : undefined,
        usage_duration: machine.usage_duration ?? undefined,
        user: machine.user_name ?? undefined,
        maintenance_mode: machine.maintenance_mode,
        disabled: machine.disabled,
        failed: machine.failed,
        failed_at: machine.failed_at ? new Date(machine.failed_at) : undefined,
        group,
    });

    return [
        ...(data.loners ?? []).map((m) => fromGroup(m)),
        ...(data.groups ?? []).flatMap((group) =>
            group.machines.map((m) => fromGroup(m, group.name)),
        ),
    ];
};

// Every case asks getMode, deliberately: the raw flags are not mutually
// exclusive, so filtering on them contradicts the label on the card.
export const matchesStatusFilter = (machine: MachineProps, filter: string) => {
    const mode = getMode(machine);
    const progress = getProgress(machine.usage_start, machine.usage_duration);
    switch (filter) {
        case 'In Use':
            return mode === 'in_use' && progress < 100;
        case 'Completed':
            return mode === 'in_use' && progress === 100;
        case 'Available':
            return mode === 'available';
        case 'Failed':
            return mode === 'failed';
        case 'Under Maintenance':
            return mode === 'maintenance';
        case 'Disabled':
            return mode === 'disabled';
        default:
            return true;
    }
};

// Only the cleared machine's own panel has gone stale.
export const selectionAfterClear = (
    prev: MachineProps | null,
    cleared: MachineProps,
): MachineProps | null => (prev && prev.id === cleared.id ? null : prev);

const StatusPage: React.FC = () => {
    const [machines, setMachines] = useState<MachineProps[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [highlightFailed, setHighlightFailed] = useState(false);
    const [activeFilters, setActiveFilters] = useState<string[]>([]);
    const [clearingFinished, setClearingFinished] = useState(false);
    const [clearNotice, setClearNotice] = useState('');
    const { selectedMachine, setSelectedMachine } = useSelectedMachine();
    const currentRequest = useRef(0);
    const loadingRequest = useRef(false);

    const load = useCallback(async () => {
        const request = ++currentRequest.current;
        loadingRequest.current = true;
        try {
            const response: AllMachinesStatusResponse = await OmniAPI.getPublic('machinestatus');
            if (request !== currentRequest.current) return;
            const updatedMachines = toMachines(response);
            setMachines(updatedMachines);
            setSelectedMachine((selected) => selected
                ? updatedMachines.find((machine) => machine.id === selected.id) ?? null
                : null);
            setError(null);
            return updatedMachines;
        } catch (err) {
            if (request === currentRequest.current) setError('Could not refresh machine status.');
        } finally {
            if (request === currentRequest.current) {
                loadingRequest.current = false;
                setLoading(false);
            }
        }
    }, [setSelectedMachine]);

    useEffect(() => {
        load();
        const refreshVisible = () => {
            if (!document.hidden && !loadingRequest.current) void load();
        };
        const timer = window.setInterval(refreshVisible, 30_000);
        document.addEventListener('visibilitychange', refreshVisible);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refreshVisible);
            currentRequest.current++;
        };
    }, [load]);

    const groupNames = useMemo(
        () => [...new Set(machines.map((m) => m.group).filter((g): g is string => !!g))].sort(),
        [machines],
    );

    const filters: FilterGroupDef[] = useMemo(
        () => [
            { name: 'Machine Group', value: groupNames },
            { name: 'Status', value: STATUS_FILTERS },
        ],
        [groupNames],
    );

    const menuOrder = [...new Set(filters.flatMap((group) => group.value))];
    const orderedActiveFilters = [
        ...menuOrder.filter((filter) => activeFilters.includes(filter)),
        ...activeFilters.filter((filter) => !menuOrder.includes(filter)),
    ];

    const toggleFilter = useCallback((value: string) => {
        setActiveFilters((prev) =>
            prev.includes(value) ? prev.filter((f) => f !== value) : [...prev, value],
        );
    }, []);

    const filteredMachines = useMemo(() => {
        if (activeFilters.length === 0) return machines;

        const statusFilters = activeFilters.filter((f) => STATUS_FILTERS.includes(f));
        const groupFilters = activeFilters.filter((f) => !STATUS_FILTERS.includes(f));

        return machines.filter((machine) => {
            const statusOk =
                statusFilters.length === 0 ||
                statusFilters.some((f) => matchesStatusFilter(machine, f));
            const groupOk = groupFilters.length === 0 || groupFilters.includes(machine.group ?? '');
            return statusOk && groupOk;
        });
    }, [machines, activeFilters]);

    const handleSelect = useCallback(
        (machine: MachineProps) => setSelectedMachine(machine),
        [setSelectedMachine],
    );

    const handleCleared = useCallback(
        (cleared: MachineProps) => {
            setSelectedMachine((prev) => selectionAfterClear(prev, cleared));
            load();
        },
        [load, setSelectedMachine],
    );

    const handleClearFinished = async () => {
        setClearingFinished(true);
        setClearNotice('');
        try {
            const cleared = await OmniAPI.clearFinished();
            setClearNotice(cleared.length ? `Cleared: ${cleared.join(', ')}.` : 'No finished prints to clear.');
            const updatedMachines = await load();
            if (updatedMachines) {
                setSelectedMachine((prev) => {
                    if (!prev || !cleared.includes(prev.name)) return prev;
                    const updated = updatedMachines.find((machine) => machine.id === prev.id);
                    return updated && !updated.in_use ? null : prev;
                });
            }
        } catch (err) {
            console.error('Error clearing finished machines:', err);
            setClearNotice('Could not clear finished machines. Please try again.');
        } finally {
            setClearingFinished(false);
        }
    };

    return (
        <div className="status-page">
            <h1 className="visually-hidden">Machine Status</h1>
            <PageRuler src={rulerMask} color="var(--color-navy)" width={79} zIndex={2} alignToTopRule />
            <div className="status-page__inner">
                <Toolbar
                    highlightFailed={highlightFailed}
                    setHighlightFailed={setHighlightFailed}
                    filters={filters}
                    activeFilters={activeFilters}
                    toggleFilter={toggleFilter}
                    onClearFinished={handleClearFinished}
                    clearingFinished={clearingFinished}
                />

                <div className="status-main">
                    {clearNotice && <p className="status-empty" role="status">{clearNotice}</p>}
                    {activeFilters.length > 0 && (
                        <div className="status-filters">
                            Filters:
                            {orderedActiveFilters.map((filter) => (
                                <button
                                    type="button"
                                    key={filter}
                                    className="status-filter-chip"
                                    onClick={() => toggleFilter(filter)}
                                    aria-label={`Remove filter ${filter}`}
                                >
                                    <span aria-hidden="true">×</span>
                                    {filter}
                                </button>
                            ))}
                        </div>
                    )}

                    {loading && <p className="status-empty">Loading machines…</p>}

                    {error && <p className="status-empty" role="status">
                        {error}{machines.length > 0 && ' Showing the last result.'}{' '}
                        <button type="button" className="status-filter-chip" onClick={() => load()}>Retry</button>
                    </p>}

                    {!loading && !error && filteredMachines.length === 0 && (
                        <p className="status-empty">
                            {machines.length === 0
                                ? 'No machines to show.'
                                : 'No machines match these filters.'}
                        </p>
                    )}

                    <h2 className="visually-hidden">Machines</h2>
                    <div className="status-grid">
                        {filteredMachines.map((machine) => (
                            <MachineCard
                                key={machine.id}
                                machine={machine}
                                onSelect={handleSelect}
                                selected={selectedMachine?.id === machine.id}
                                clearable={
                                    highlightFailed && (machine.failed === true || machine.in_use === true)
                                }
                                onCleared={handleCleared}
                            />
                        ))}
                    </div>
                </div>

                <div className="status-sidebar" data-loading={loading}>
                    <Highlight />
                    <UpNext machines={machines} />
                </div>
            </div>
        </div>
    );
};

export const Status: React.FC = () => (
    <SelectedMachineProvider>
        <StatusPage />
    </SelectedMachineProvider>
);

export default Status;
