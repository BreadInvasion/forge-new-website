import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { showAlert, showConfirm } from 'src/components/shared/SiteDialogs';

import '../styles/Table.scss';
import { CaretSortIcon, ChevronDownIcon, ChevronUpIcon, Cross2Icon, MagnifyingGlassIcon } from '@radix-ui/react-icons';
import editIcon from '../../../assets/img/icon-edit.svg?url';
import deleteIcon from '../../../assets/img/icon-delete.svg?url';
import { OmniAPI } from 'src/apis/OmniAPI';

// A cell's value for searching and sorting. Columns that render plain text get
// this for free; ones that render markup supply `text` or `sortValue`.
type CellValue = string | number | boolean | null | undefined;

export interface ColumnDef<T> {
    key: string;
    label: string;
    render: (row: T) => ReactNode;
    // Plain text used for the hover tooltip, and as the fallback search/sort value
    text?: (row: T) => string;
    // Sorts on this instead of the cell's text, e.g. a raw number behind "$12.50"
    sortValue?: (row: T) => CellValue;
    // Force a column sortable or not. Default: sortable when a plain value exists.
    sortable?: boolean;
    // Extra text the search should match but the cell doesn't show, e.g. an RIN
    searchValue?: (row: T) => string;
    // Leave a column out of the search
    searchable?: boolean;
}

type SortDirection = 'asc' | 'desc';

interface TableProps<T> {
    columns?: (keyof T)[];
    // Use instead of columns to show combined / formatted cells
    columnDefs?: ColumnDef<T>[];
    // The whole list. Table searches, sorts and paginates it in the browser.
    data: T[];
    loading?: boolean;
    // True while later chunks of a long list are still arriving
    loadingMore?: boolean;
    error?: string;
    // Set when the rows on screen are only part of the list: a chunk failed,
    // or the row cap was hit. The table shows a notice and stops calling the
    // row count a total.
    truncated?: boolean;
    emptyMessage?: string;
    // Smaller headers, and switches to stacked rows sooner, for tables with many columns
    compact?: boolean;
    // Makes each row clickable, e.g. to open a details view
    onRowClick?: (row: T) => void;
    rowLabel?: (row: T) => string;
    canEdit?: boolean;
    canDelete?: boolean;
    onEdit?: (activeItem: T) => void;
    onDelete?: (row: T) => void;
    // Search box. On by default whenever a column has text to match.
    search?: boolean;
    searchPlaceholder?: string;
    // Describes the input to screen readers, e.g. "Search machines"
    searchLabel?: string;
    // Plural noun for the row counter, e.g. "users" in "1-25 of 312 users"
    itemNoun?: string;
    // Gives rows a stable key instead of their position, so React reuses the DOM
    // across sorts and searches
    rowKey?: (row: T) => string;
}

// How many rows to look at when deciding whether a column can be sorted. A
// column's first rows can all be empty, so one row is not enough to go on.
const SORTABILITY_SAMPLE = 60;

// Height assumed for a row that has not been measured yet. Only affects the
// scrollbar's guess about rows nobody has scrolled to; measured rows replace it.
const ESTIMATED_ROW_HEIGHT = 56;

// Rows kept rendered above and below the visible slice, so a flick of the wheel
// doesn't show a gap before React catches up.
const OVERSCAN = 8;

// Under this many rows, windowing costs more than it saves and the spacers only
// add ways to be wrong, so every row is rendered.
const VIRTUALISE_FROM = 80;

// Renders only the rows in view. Row heights vary -- admin cells wrap, and the
// Users table stacks a name over an RCS ID -- so heights are measured as rows
// come into view and the estimate is only used for rows nobody has reached yet.
// `resetKey` changes whenever the rows themselves change -- a search, a sort --
// at which point measured heights belong to rows that are no longer there.
function useRowWindow(count: number, resetKey: unknown) {
    // The scroll box is held in state, not a ref, so the effect below re-runs
    // when React attaches the node. With a ref it runs once, before the node
    // exists, and then never again -- which silently leaves the list frozen on
    // the first rows however far you scroll.
    const [box, setBox] = useState<HTMLDivElement | null>(null);
    const [scrollTop, setScrollTop] = useState(0);
    const [viewport, setViewport] = useState(0);
    const heights = useRef<number[]>([]);
    // Bumped when a measurement changes, to recompute offsets and re-render
    const [measured, setMeasured] = useState(0);
    const lastReset = useRef(resetKey);

    if (lastReset.current !== resetKey || heights.current.length !== count) {
        const keep = lastReset.current === resetKey;
        const next = new Array<number>(count);
        for (let i = 0; i < count; i++) next[i] = (keep ? heights.current[i] : undefined) ?? ESTIMATED_ROW_HEIGHT;
        heights.current = next;
        lastReset.current = resetKey;
    }

    // Running total of row heights, so a scroll position maps to a row index
    const offsets = useMemo(() => {
        const sums = new Array<number>(count + 1);
        sums[0] = 0;
        for (let i = 0; i < count; i++) sums[i + 1] = sums[i] + heights.current[i];
        return sums;
    }, [count, measured, resetKey]);

    useEffect(() => {
        if (!box) return;
        setViewport(box.clientHeight);
        const observer = new ResizeObserver(() => setViewport(box.clientHeight));
        observer.observe(box);
        return () => observer.disconnect();
    }, [box]);

    const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
        setScrollTop(e.currentTarget.scrollTop);
    }, []);

    const scrollToTop = useCallback(() => {
        if (box) box.scrollTop = 0;
        setScrollTop(0);
    }, [box]);

    const total = offsets[count] ?? 0;
    const active = count >= VIRTUALISE_FROM;

    // First row whose bottom edge is past the top of the viewport
    const find = (y: number) => {
        let low = 0;
        let high = count;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (offsets[mid + 1] <= y) low = mid + 1; else high = mid;
        }
        return Math.min(low, Math.max(0, count - 1));
    };

    const start = active ? Math.max(0, find(scrollTop) - OVERSCAN) : 0;
    const end = active ? Math.min(count, find(scrollTop + (viewport || 600)) + 1 + OVERSCAN) : count;

    // Called with each rendered row so its real height replaces the estimate
    const measure = useCallback((index: number, element: HTMLTableRowElement | null) => {
        if (!element) return;
        const height = element.offsetHeight;
        if (height > 0 && Math.abs(heights.current[index] - height) > 0.5) {
            heights.current[index] = height;
            setMeasured((n) => n + 1);
        }
    }, []);

    return {
        start,
        end,
        padTop: offsets[start] ?? 0,
        padBottom: Math.max(0, total - (offsets[end] ?? 0)),
        measure,
        setBox,
        onScroll,
        scrollToTop,
    };
}

export const formatCell = (value: unknown): string => {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
    return String(value);
};

interface FullListOptions<T> {
    params?: Record<string, any>;
    // Reshape each chunk after it loads (e.g. to add names looked up elsewhere)
    transform?: (rows: any[]) => Promise<T[]> | T[];
    enabled?: boolean;
    // Rows per request
    chunkSize?: number;
}

// A page size every list endpoint accepts, large enough that a few thousand rows
// arrive in a handful of requests.
const LOAD_CHUNK = 200;

// Stops a paging bug or a runaway table from fetching forever.
const MAX_CHUNKS = 100;

// Loads a whole list, a chunk at a time, handing rows over as they arrive so the
// first screenful renders while the rest is still in flight. The table needs
// every row because no list endpoint takes a search parameter -- see the note at
// the top of Table.scss.
export function useFullList<T>(type: string, options: FullListOptions<T> = {}) {
    const { params, transform, enabled = true, chunkSize = LOAD_CHUNK } = options;
    const [data, setData] = useState<T[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState('');
    // The MAX_CHUNKS cap below was hit, so the rows are the first few pages
    // rather than the whole list. The table says so rather than presenting a
    // partial list as the complete one.
    const [truncated, setTruncated] = useState(false);
    const requestId = useRef(0);
    const optionsRef = useRef({ params, transform, chunkSize });
    optionsRef.current = { params, transform, chunkSize };

    const load = useCallback(async () => {
        const id = ++requestId.current;
        const { params: reqParams, transform: reshape, chunkSize: limit } = optionsRef.current;
        setLoading(true);
        setLoadingMore(false);
        setError('');
        setTruncated(false);
        const all: T[] = [];
        try {
            for (let chunk = 0; chunk < MAX_CHUNKS; chunk++) {
                const res = await OmniAPI.getAll(type, { ...reqParams, limit, offset: chunk * limit });
                // A newer load started while this request was in flight
                if (id !== requestId.current) return;
                const rows = Array.isArray(res) ? res : [];
                const shaped = reshape ? await reshape(rows) : (rows as T[]);
                if (id !== requestId.current) return;
                all.push(...shaped);
                setData(all.slice());
                setLoading(false);
                if (rows.length < limit) return;
                // Another chunk is on its way; the table keeps the rows it has
                setLoadingMore(true);
                if (chunk === MAX_CHUNKS - 1) {
                    console.warn(`${type}: stopped at the ${MAX_CHUNKS * limit}-row cap; the list shown is incomplete.`);
                    setTruncated(true);
                }
            }
        } catch (err: any) {
            if (id !== requestId.current) return;
            const status = err?.response?.status;
            setError(status === 401 || status === 403
                ? "You don't have access to this list, or your session expired. Try signing in again."
                : 'Could not load this list. Please try again.');
        } finally {
            if (id === requestId.current) {
                setLoading(false);
                setLoadingMore(false);
            }
        }
    }, [type]);

    useEffect(() => {
        if (enabled) {
            void load();
        } else {
            // Without this the table sits on "Loading..." for ever, since
            // loading starts true and nothing ever clears it.
            setLoading(false);
        }
    }, [load, enabled]);

    return { data, loading, loadingMore, error, truncated, refresh: load };
}

function toTitle(snakeStr: string): string {
    return snakeStr
        .replace("_rpi", "_RPI") // Fixed like a true CS major 😎
        .replace("rpi_", "RPI") // Same here 💅💅
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1)) // Capitalize each word
        .join(' ');
}

interface TableHeadProps {
    heading: string;
    headingAs?: 'h1' | 'h2';
    type?: string;
    aemenu?: ReactNode;
}

// calls the api to delete an item from the database. type parameter is the backend type not frontend
export async function DeleteItem(type: string, obj: any, onSuccess: () => void) {
    const label = obj?.name ?? obj?.display_name ?? obj?.RCSID ?? 'this item';
    if (!(await showConfirm(`Delete ${label}?`, 'Delete item', 'Delete'))) return;
    OmniAPI.delete(type, obj.id)
        .then(() => {
            onSuccess();
        }).catch(e => showAlert("Failed to delete " + type + ": " + e.response?.data?.detail));
}

export function TableHead(props: TableHeadProps) {
    const { heading, headingAs: Heading = 'h2', type, aemenu } = props;
    return(
        <div className="table-head">
            <Heading>{heading}</Heading>
            { type == null ? "" : aemenu }
        </div>
    );
}

// The value a column sorts on. Columns rendering a plain string or number need
// nothing extra; ones rendering markup are skipped unless they declare a value.
function sortValueOf<T>(def: ColumnDef<T>, row: T): CellValue {
    if (def.sortValue) return def.sortValue(row);
    if (def.text) return def.text(row);
    const rendered = def.render(row);
    if (typeof rendered === 'string' || typeof rendered === 'number' || typeof rendered === 'boolean') {
        return rendered;
    }
    return null;
}

function searchTextOf<T>(def: ColumnDef<T>, row: T): string {
    if (def.searchable === false) return '';
    const extra = def.searchValue ? def.searchValue(row) : '';
    const shown = def.text ? def.text(row) : sortValueOf(def, row);
    const shownText = shown === null || shown === undefined ? '' : String(shown);
    return extra ? `${shownText} ${extra}` : shownText;
}

// formatCell's placeholder and an empty string both mean "nothing here", and
// nothing should sort above a real value.
function isBlank(value: CellValue): boolean {
    return value === null || value === undefined || value === '' || value === '—';
}

// Pulls a number out of a formatted cell so money and counts sort numerically
// rather than as text, which would put "$9.00" after "$10.00".
function asNumber(value: string): number | null {
    const stripped = value.replace(/[$,\s%]/g, '');
    if (stripped === '' || !/^-?\d+(\.\d+)?$/.test(stripped)) return null;
    return Number(stripped);
}

function compareValues(a: CellValue, b: CellValue): number {
    const aBlank = isBlank(a);
    const bBlank = isBlank(b);
    // Defensive only: `sorted` orders blanks itself, ahead of the direction
    // flip, so they stay at the bottom whichever way the column is sorted.
    if (aBlank || bBlank) return aBlank && bBlank ? 0 : aBlank ? 1 : -1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
    const aText = String(a);
    const bText = String(b);
    const aNum = asNumber(aText);
    const bNum = asNumber(bText);
    if (aNum !== null && bNum !== null) return aNum - bNum;
    // numeric: true keeps "Printer 9" ahead of "Printer 10"
    return aText.localeCompare(bText, undefined, { numeric: true, sensitivity: 'base' });
}

function Table<T>(props: TableProps<T>) {
    const {
        columns = [],
        columnDefs,
        data,
        onDelete,
        onEdit,
        canEdit,
        canDelete,
        loading,
        loadingMore,
        error,
        truncated,
        emptyMessage,
        compact,
        onRowClick,
        rowLabel,
        rowKey,
        search,
        searchPlaceholder,
        searchLabel,
        itemNoun,
    } = props;

    const hasDelete = !!(canDelete && onDelete);
    const hasEditOrDelete = !!(canEdit || hasDelete);

    const columnKeys = columns.join('|');
    const defs: ColumnDef<T>[] = useMemo(() => (
        columnDefs ?? columns.map((column) => ({
            key: String(column),
            label: toTitle(String(column)),
            render: (row: T) => formatCell(row[column]),
            text: (row: T) => formatCell(row[column]),
        }))
    ), [columnDefs, columnKeys]);

    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(null);

    // One lower-cased haystack per row, rebuilt only when the rows change, so
    // cell renderers don't run on every keystroke.
    const haystacks = useMemo(() => data.map((row) => {
        let text = '';
        for (const def of defs) {
            const cell = searchTextOf(def, row);
            if (cell) text += ` ${cell}`;
        }
        return text.toLowerCase();
    }), [data, defs]);

    const searchable = useMemo(() => (
        (search ?? true) && haystacks.some((text) => text.trim() !== '')
    ), [search, haystacks]);

    // Every whitespace-separated word has to match somewhere in the row, so
    // "ann 3d" finds Ann's rows for the 3D printers.
    const terms = useMemo(() => (
        searchable ? query.toLowerCase().split(/\s+/).filter(Boolean) : []
    ), [query, searchable]);

    const filtered = useMemo(() => {
        if (terms.length === 0) return data;
        const rows: T[] = [];
        for (let i = 0; i < data.length; i++) {
            const text = haystacks[i] ?? '';
            if (terms.every((term) => text.includes(term))) rows.push(data[i]);
        }
        return rows;
    }, [data, haystacks, terms]);

    // Which columns offer a sort control. A column of markup with no `text` or
    // `sortValue` has nothing to compare, so its header stays plain.
    const sortableKeys = useMemo(() => {
        const sample = data.slice(0, SORTABILITY_SAMPLE);
        const keys = new Set<string>();
        for (const def of defs) {
            if (def.sortable === false) continue;
            if (def.sortable === true || def.sortValue) { keys.add(def.key); continue; }
            if (sample.some((row) => !isBlank(sortValueOf(def, row)))) keys.add(def.key);
        }
        return keys;
    }, [defs, data]);

    const sorted = useMemo(() => {
        if (!sort) return filtered;
        const def = defs.find((candidate) => candidate.key === sort.key);
        if (!def || !sortableKeys.has(def.key)) return filtered;
        // Sort precomputed keys so each cell is read once, and fall back to the
        // original order for ties to keep the sort stable.
        const keyed = filtered.map((row, index) => ({ row, index, value: sortValueOf(def, row) }));
        const flip = sort.direction === 'desc' ? -1 : 1;
        keyed.sort((a, b) => {
            // Blanks belong at the bottom in both directions, so they are
            // ordered here rather than through `flip`, which would invert them.
            const aBlank = isBlank(a.value);
            const bBlank = isBlank(b.value);
            if (aBlank !== bBlank) return aBlank ? 1 : -1;
            if (!aBlank) {
                const result = compareValues(a.value, b.value);
                if (result !== 0) return result * flip;
            }
            return a.index - b.index;
        });
        return keyed.map((entry) => entry.row);
    }, [filtered, sort, defs, sortableKeys]);

    // Identifies the row order, so the measured heights are discarded when the
    // rows at a given index change -- a search or a sort -- but kept when the
    // list has only grown, as it does while later chunks are still arriving.
    const windowKey = `${sort?.key ?? ''}:${sort?.direction ?? ''}:${terms.join(' ')}`;
    const { start, end, padTop, padBottom, measure, setBox, onScroll, scrollToTop } = useRowWindow(sorted.length, windowKey);
    const visibleRows = useMemo(() => sorted.slice(start, end), [sorted, start, end]);

    const toggleSort = (key: string) => {
        // A new result set is a new list to read, so start it from the top
        scrollToTop();
        setSort((previous) => {
            if (!previous || previous.key !== key) return { key, direction: 'asc' };
            if (previous.direction === 'asc') return { key, direction: 'desc' };
            // A third click clears the sort and restores the order rows arrived in
            return null;
        });
    };

    const onQueryChange = (value: string) => {
        setQuery(value);
        scrollToTop();
    };

    const noun = itemNoun ?? 'rows';
    const total = sorted.length;
    const count = (n: number) => n.toLocaleString();
    // Rows arrived, but not all of them. Saying "312 users" here would read as
    // the whole list, which is exactly the wrong thing to tell someone who is
    // about to search it.
    const partial = !!truncated || (!!error && data.length > 0);
    const countSuffix = partial ? ' loaded so far' : '';
    const counter = total === 0
        ? `No ${noun}`
        : terms.length > 0
            ? `${count(total)} of ${count(data.length)} ${noun}${countSuffix}`
            : `${count(total)} ${noun}${countSuffix}`;

    const searchField = searchable ? (
        <div className="table-search">
            <MagnifyingGlassIcon className="table-search__icon" aria-hidden="true" />
            <input
                type="search"
                className="table-search__input"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder={searchPlaceholder ?? 'Search…'}
                aria-label={searchLabel ?? 'Search this table'}
                autoComplete="off"
                spellCheck={false}
            />
            {query !== '' && (
                <button
                    type="button"
                    className="table-search__clear"
                    onClick={() => onQueryChange('')}
                    aria-label="Clear search"
                >
                    <Cross2Icon aria-hidden="true" />
                </button>
            )}
        </div>
    ) : null;

    if (error && data.length === 0) {
        return <p className="table-message table-message--error" role="alert">{error}</p>;
    }
    if (loading && data.length === 0) {
        return <p className="table-message" aria-busy="true">Loading…</p>;
    }
    if (data.length === 0) {
        return <p className="table-message">{emptyMessage ?? 'No items are present.'}</p>;
    }

    const columnCount = defs.length + (hasEditOrDelete ? 1 : 0);

    return (
        <div className="table-shell">
            <div className="table-toolbar">
                {searchField}
                <p className="table-toolbar__count" role="status" aria-live="polite">
                    {counter}{loadingMore ? ' · loading more…' : ''}
                </p>
            </div>

            {partial && (
                <p className="table-message table-message--partial" role="status">
                    {error
                        ? `${error} The ${count(data.length)} ${noun} that did load are shown below.`
                        : `This list is longer than the table can load at once. Only the first ${count(data.length)} ${noun} are shown, so a search here will not reach the rest.`}
                </p>
            )}

            {total === 0 ? (
                <p className="table-message">
                    Nothing matches “{query.trim()}”.{' '}
                    <button type="button" className="table-message__action" onClick={() => onQueryChange('')}>
                        Clear the search
                    </button>
                </p>
            ) : (
                <div className={compact ? 'table-container is-compact' : 'table-container'}>
                    {/* The scroll box is the only way through the rows, so it
                        takes focus and keyboard scrolling of its own. */}
                    <div
                        className="table-scroll"
                        ref={setBox}
                        onScroll={onScroll}
                        tabIndex={0}
                        role="region"
                        aria-label={itemNoun ? `Scrollable list of ${itemNoun}` : 'Scrollable table'}
                    >
                        <table
                            aria-rowcount={total}
                            className={[
                                hasEditOrDelete ? 'has-actions' : '',
                                loading || loadingMore ? 'is-loading' : '',
                            ].join(' ').trim()}
                        >
                            <thead>
                                <tr>
                                    {defs.map((def) => {
                                        const canSort = sortableKeys.has(def.key);
                                        const active = sort?.key === def.key;
                                        return (
                                            <th
                                                key={def.key}
                                                scope="col"
                                                aria-sort={!canSort ? undefined : active ? (sort!.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                                            >
                                                {canSort ? (
                                                    <button
                                                        type="button"
                                                        className={active ? 'th-sort is-active' : 'th-sort'}
                                                        onClick={() => toggleSort(def.key)}
                                                    >
                                                        <span className="th-sort__label">{def.label}</span>
                                                        <span className="th-sort__icon" aria-hidden="true">
                                                            {!active ? <CaretSortIcon /> : sort!.direction === 'asc' ? <ChevronUpIcon /> : <ChevronDownIcon />}
                                                        </span>
                                                    </button>
                                                ) : def.label}
                                            </th>
                                        );
                                    })}
                                    {hasEditOrDelete && <th id="edit-col" scope="col"><span className="table-sr-only">Actions</span></th>}
                                </tr>
                            </thead>
                            <tbody>
                                {padTop > 0 && (
                                    <tr aria-hidden="true" className="table-spacer">
                                        <td colSpan={columnCount} style={{ height: padTop }} />
                                    </tr>
                                )}
                                {visibleRows.map((row, offset) => {
                                    const rowIndex = start + offset;
                                    return (
                                    <tr
                                        key={rowKey ? rowKey(row) : rowIndex}
                                        ref={(el) => measure(rowIndex, el)}
                                        aria-rowindex={rowIndex + 2}
                                        className={onRowClick ? 'is-clickable' : undefined}
                                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                                        onKeyDown={onRowClick ? (e) => {
                                            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                                                e.preventDefault();
                                                onRowClick(row);
                                            }
                                        } : undefined}
                                        tabIndex={onRowClick ? 0 : undefined}
                                        aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                                    >
                                        {defs.map((def) => {
                                            const content = def.render(row);
                                            const title = def.text ? def.text(row) : (typeof content === 'string' ? content : undefined);
                                            return (
                                                <td key={def.key} data-label={def.label}>
                                                    <span className="cell-content" title={title}>{content}</span>
                                                </td>
                                            );
                                        })}
                                        {hasEditOrDelete && (
                                            <td className="icon">
                                                {canEdit && (
                                                    <button
                                                        type="button"
                                                        className="edit"
                                                        aria-label="Edit"
                                                        onClick={(e) => { e.stopPropagation(); onEdit?.(row); }}
                                                    >
                                                        <img src={editIcon} alt="" />
                                                    </button>
                                                )}
                                                {hasDelete && (
                                                    <button
                                                        type="button"
                                                        className="trash"
                                                        aria-label="Delete"
                                                        onClick={(e) => { e.stopPropagation(); onDelete?.(row); }}
                                                    >
                                                        <img src={deleteIcon} alt="" />
                                                    </button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                    );
                                })}
                                {padBottom > 0 && (
                                    <tr aria-hidden="true" className="table-spacer">
                                        <td colSpan={columnCount} style={{ height: padBottom }} />
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}

export default Table;
