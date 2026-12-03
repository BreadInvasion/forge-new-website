import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
    'In Progress',
    'Completed',
    'Available',
    'Failed',
    'Maintenance',
    'Disabled',
];

/** Flatten the grouped response into cards, keeping each machine's group name. */
const toMachines = (data: AllMachinesStatusResponse): MachineProps[] => {
    const fromGroup = (machine: MachineStatus, group?: string): MachineProps => ({
        id: machine.id,
        name: machine.name,
        in_use: machine.in_use,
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

/**
 * Every case asks getMode, deliberately.
 *
 * These used to read the raw flags, which let a filter and the card it
 * selects disagree: the flags are not mutually exclusive, so a machine with
 * both `disabled` and an open usage matched "In Progress" while its card
 * read "Disabled", and one in maintenance mid-print matched "Maintenance"
 * while its card read "In Use". getMode is what decides the label, so it has
 * to be what decides the filter too, or the grid shows cards that contradict
 * the filter the viewer picked.
 *
 * In Progress and Completed split the one mode that has a proportion, on the
 * same figure and the same boundary getStatusText uses to choose between
 * "In Use" and "Completed".
 */
export const matchesStatusFilter = (machine: MachineProps, filter: string) => {
    const mode = getMode(machine);
    const progress = getProgress(machine.usage_start, machine.usage_duration);
    switch (filter) {
        case 'In Progress':
            return mode === 'in_use' && progress < 100;
        case 'Completed':
            return mode === 'in_use' && progress === 100;
        case 'Available':
            return mode === 'available';
        case 'Failed':
            return mode === 'failed';
        case 'Maintenance':
            return mode === 'maintenance';
        case 'Disabled':
            return mode === 'disabled';
        default:
            return true;
    }
};

/**
 * The selection that survives clearing `cleared`.
 *
 * Only the cleared machine's own panel has gone stale. This used to drop the
 * selection outright, so clearing one machine blanked the sidebar for a
 * different one the viewer was reading.
 */
export const selectionAfterClear = (
    prev: MachineProps | null,
    cleared: MachineProps,
): MachineProps | null => (prev && prev.id === cleared.id ? null : prev);

const StatusPage: React.FC = () => {
    const [machines, setMachines] = useState<MachineProps[]>([]);
    // Distinct from "no machines": until the first response lands, an empty
    // list means nothing, and saying "no machines" would be a lie.
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [highlightFailed, setHighlightFailed] = useState(false);
    const [activeFilters, setActiveFilters] = useState<string[]>([]);
    const { selectedMachine, setSelectedMachine } = useSelectedMachine();

    const load = useCallback(async () => {
        try {
            const response: AllMachinesStatusResponse = await OmniAPI.getPublic('machinestatus');
            setMachines(toMachines(response));
            setError(null);
        } catch (err) {
            console.error('Error fetching machines:', err);
            setError('Could not load machine status. Please try again later.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // One request feeds the grid, the sidebar and the filter list, so the three
    // can never disagree about what a machine is doing.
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
            // Within a kind, any match will do; across kinds, both must hold.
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

    // Clearing a machine changes what every panel should show, so refetch.
    const handleCleared = useCallback(
        (cleared: MachineProps) => {
            setSelectedMachine((prev) => selectionAfterClear(prev, cleared));
            load();
        },
        [load, setSelectedMachine],
    );

    return (
        <div className="status-page">
            <PageRuler src={rulerMask} color="var(--color-navy)" width={79} zIndex={2} />
            <div className="status-page__inner">
                <Toolbar
                    highlightFailed={highlightFailed}
                    setHighlightFailed={setHighlightFailed}
                    filters={filters}
                    activeFilters={activeFilters}
                    toggleFilter={toggleFilter}
                />

                <div className="status-main">
                    {activeFilters.length > 0 && (
                        <div className="status-filters">
                            Filters:
                            {activeFilters.map((filter) => (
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

                    {error && <p className="status-empty">{error}</p>}

                    {!loading && !error && filteredMachines.length === 0 && (
                        <p className="status-empty">
                            {machines.length === 0
                                ? 'No machines to show.'
                                : 'No machines match these filters.'}
                        </p>
                    )}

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

                <div className="status-sidebar">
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
