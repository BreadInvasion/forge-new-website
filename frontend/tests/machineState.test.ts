/**
 * The Status page's state logic.
 *
 * The thing worth guarding here is not any single function but the agreement
 * between two of them: getMode decides what a card says, matchesStatusFilter
 * decides which filter selects it. Those were written separately, drifted
 * apart, and shipped a grid of cards reading "Disabled" under the "In
 * Progress" filter. The invariant test at the bottom is what would have
 * caught that.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
    getEndTime,
    getMode,
    getProgress,
    getStatusText,
    formatEndTime,
    type MachineProps,
} from '../src/components/Status/MachineCard';
import { getUpNext, UP_NEXT_WINDOW_MS } from '../src/components/Status/components/UpNext';
import {
    matchesStatusFilter,
    selectionAfterClear,
    STATUS_FILTERS,
} from '../src/components/Status/Status';

const machine = (over: Partial<MachineProps> = {}): MachineProps => ({
    id: over.name ?? 'id',
    name: 'Prusa',
    ...over,
});

/** A usage that started `minutesAgo` ago and runs for `minutesLong`. */
const usage = (minutesAgo: number, minutesLong: number): Partial<MachineProps> => ({
    in_use: true,
    usage_start: new Date(Date.now() - minutesAgo * 60_000),
    // seconds, not minutes - the backend reads MachineUsage.duration_seconds
    usage_duration: minutesLong * 60,
});

afterEach(() => {
    vi.useRealTimers();
});

describe('getMode', () => {
    it('reports available when no flag is set', () => {
        expect(getMode(machine())).toBe('available');
    });

    it('reports each state on its own', () => {
        expect(getMode(machine({ failed: true }))).toBe('failed');
        expect(getMode(machine({ disabled: true }))).toBe('disabled');
        expect(getMode(machine({ in_use: true }))).toBe('in_use');
        expect(getMode(machine({ maintenance_mode: true }))).toBe('maintenance');
    });

    it('puts a failure above everything else', () => {
        expect(
            getMode(machine({ failed: true, disabled: true, in_use: true, maintenance_mode: true })),
        ).toBe('failed');
    });

    it('puts disabled above a running usage', () => {
        // The machine is out of service by decision; an open usage record
        // against it does not make it usable.
        expect(getMode(machine({ disabled: true, in_use: true }))).toBe('disabled');
    });

    it('leaves a machine running mid-maintenance reading as in use', () => {
        expect(getMode(machine({ maintenance_mode: true, in_use: true }))).toBe('in_use');
    });
});

describe('getStatusText', () => {
    it('labels each mode', () => {
        expect(getStatusText(machine())).toBe('Available');
        expect(getStatusText(machine({ failed: true }))).toBe('Failed');
        expect(getStatusText(machine({ disabled: true }))).toBe('Disabled');
        expect(getStatusText(machine({ maintenance_mode: true }))).toBe('Under Maintenance');
    });

    it('says In Use while a print is running', () => {
        expect(getStatusText(machine(usage(10, 60)))).toBe('In Use');
    });

    it('says Completed once the clock runs out, but never for a failure', () => {
        expect(getStatusText(machine(usage(90, 60)))).toBe('Completed');
        expect(getStatusText(machine({ ...usage(90, 60), failed: true }))).toBe('Failed');
    });
});

describe('getEndTime and getProgress', () => {
    it('treats usage_duration as seconds', () => {
        const start = new Date('2026-01-01T10:00:00Z');
        // 3600 is an hour, not sixty hours
        expect(getEndTime(start, 3600).toISOString()).toBe('2026-01-01T11:00:00.000Z');
    });

    it('measures progress between start and end', () => {
        expect(getProgress(new Date(Date.now() - 30 * 60_000), 60 * 60)).toBeCloseTo(50, 0);
    });

    it('clamps to 0 and 100 rather than running past either end', () => {
        expect(getProgress(new Date(Date.now() + 10 * 60_000), 60 * 60)).toBe(0);
        expect(getProgress(new Date(Date.now() - 10 * 60 * 60_000), 60 * 60)).toBe(100);
    });

    it('returns 0 when there is no usage to measure', () => {
        expect(getProgress(undefined, undefined)).toBe(0);
        expect(getProgress(new Date(), 0)).toBe(0);
    });

    it('reports a zero-length usage as finished rather than dividing by zero', () => {
        expect(getProgress(new Date(), 0)).toBe(0);
        expect(Number.isFinite(getProgress(new Date(Date.now() - 1000), 0))).toBe(true);
    });
});

describe('formatEndTime', () => {
    it('gives just a time for a print finishing today', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-01T12:00:00'));
        // finishes 13:00 the same day
        expect(formatEndTime(new Date('2026-06-01T12:00:00'), 3600)).toBe('1:00 PM');
    });

    it('adds the date when it spills past today', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-01T23:00:00'));
        // finishes 00:30 the next day
        expect(formatEndTime(new Date('2026-06-01T23:00:00'), 90 * 60)).toBe('Jun 2, 12:30 AM');
    });
});

describe('getUpNext', () => {
    const now = Date.now();

    it('lists running machines finishing inside the window, soonest first', () => {
        const soon = machine({ name: 'soon', ...usage(55, 60) }); // 5 min left
        const later = machine({ name: 'later', ...usage(40, 60) }); // 20 min left
        expect(getUpNext([later, soon], now).map((m) => m.name)).toEqual(['soon', 'later']);
    });

    it('ignores a machine finishing beyond the window', () => {
        const far = machine({ name: 'far', ...usage(5, 120) });
        expect(getUpNext([far], now)).toEqual([]);
        expect(UP_NEXT_WINDOW_MS).toBe(30 * 60 * 1000);
    });

    it('ignores one that has already finished', () => {
        expect(getUpNext([machine({ ...usage(90, 60) })], now)).toEqual([]);
    });

    it('ignores a failed print', () => {
        expect(getUpNext([machine({ ...usage(55, 60), failed: true })], now)).toEqual([]);
    });

    it('does not advertise an out-of-service machine as finishing soon', () => {
        // A disabled machine can still carry an open usage record; it must not
        // be offered to someone deciding what to wait for.
        expect(getUpNext([machine({ ...usage(55, 60), disabled: true })], now)).toEqual([]);
    });

    it('still lists a running machine that is flagged for maintenance', () => {
        const m = machine({ name: 'running', ...usage(55, 60), maintenance_mode: true });
        expect(getUpNext([m], now).map((x) => x.name)).toEqual(['running']);
    });
});

describe('matchesStatusFilter', () => {
    it('selects each state by its own filter', () => {
        expect(matchesStatusFilter(machine(), 'Available')).toBe(true);
        expect(matchesStatusFilter(machine({ failed: true }), 'Failed')).toBe(true);
        expect(matchesStatusFilter(machine({ disabled: true }), 'Disabled')).toBe(true);
        expect(matchesStatusFilter(machine({ maintenance_mode: true }), 'Under Maintenance')).toBe(true);
        expect(matchesStatusFilter(machine(usage(10, 60)), 'In Use')).toBe(true);
        expect(matchesStatusFilter(machine(usage(90, 60)), 'Completed')).toBe(true);
    });

    it('does not count a disabled machine as available', () => {
        expect(matchesStatusFilter(machine({ disabled: true }), 'Available')).toBe(false);
    });

    it('does not count a disabled machine with an open usage as in progress', () => {
        // The regression this suite exists for: the card read "Disabled"
        // while the In Use filter still selected it.
        const m = machine({ ...usage(10, 60), disabled: true });
        expect(getStatusText(m)).toBe('Disabled');
        expect(matchesStatusFilter(m, 'In Use')).toBe(false);
        expect(matchesStatusFilter(m, 'Disabled')).toBe(true);
    });

    it('does not count a running machine as under maintenance', () => {
        const m = machine({ ...usage(10, 60), maintenance_mode: true });
        expect(getStatusText(m)).toBe('In Use');
        expect(matchesStatusFilter(m, 'Under Maintenance')).toBe(false);
    });
});

describe('selectionAfterClear', () => {
    const a = machine({ name: 'a' });
    const b = machine({ name: 'b' });

    it('drops the selection when the cleared machine was the selected one', () => {
        expect(selectionAfterClear(a, a)).toBeNull();
    });

    it('keeps a different card selected', () => {
        // Clearing machine A used to blank the sidebar for machine B.
        expect(selectionAfterClear(b, a)).toBe(b);
    });

    it('copes with nothing selected', () => {
        expect(selectionAfterClear(null, a)).toBeNull();
    });

    it('matches on id rather than identity', () => {
        // The grid rebuilds its MachineProps on every refetch, so the
        // selected object is never the same reference as the card's.
        expect(selectionAfterClear({ ...a }, { ...a })).toBeNull();
    });
});

describe('the filters and the cards agree', () => {
    /** Every combination of the four flags, with and without a usage. */
    const everyShape = (): MachineProps[] => {
        const out: MachineProps[] = [];
        for (const failed of [false, true])
            for (const disabled of [false, true])
                for (const maintenance_mode of [false, true])
                    for (const running of ['none', 'part', 'done'] as const) {
                        out.push(
                            machine({
                                name: `${failed}-${disabled}-${maintenance_mode}-${running}`,
                                failed,
                                disabled,
                                maintenance_mode,
                                ...(running === 'none'
                                    ? {}
                                    : running === 'part'
                                      ? usage(10, 60)
                                      : usage(90, 60)),
                            }),
                        );
                    }
        return out;
    };

    it('selects every machine under exactly one status filter', () => {
        for (const m of everyShape()) {
            const hits = STATUS_FILTERS.filter((f) => matchesStatusFilter(m, f));
            expect({ machine: m.name, hits }).toEqual({ machine: m.name, hits: [hits[0]] });
        }
    });

    it('selects the filter that matches the label the card shows', () => {
        // In Use and Completed are the one mode split in two. Every filter is
        // named after the label the card shows, so the table is one to one.
        const labelFor: Record<string, string[]> = {
            'In Use': ['In Use'],
            Completed: ['Completed'],
            Available: ['Available'],
            Failed: ['Failed'],
            'Under Maintenance': ['Under Maintenance'],
            Disabled: ['Disabled'],
        };

        for (const m of everyShape()) {
            const hit = STATUS_FILTERS.find((f) => matchesStatusFilter(m, f))!;
            expect({ machine: m.name, label: getStatusText(m) }).toEqual({
                machine: m.name,
                label: labelFor[hit][0],
            });
        }
    });
});
