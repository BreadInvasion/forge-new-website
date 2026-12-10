import React from 'react';
import Table, { TableHead, useFullList, type ColumnDef } from '../components/Table';
import { MachineUsage } from 'src/interfaces';

import '../styles/TabStyles.scss';

const formatDuration = (seconds: number): string => {
    if (!seconds) return '—';
    const minutes = Math.floor(seconds / 60);
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const failureDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const failureTime = ({ failed_at }: MachineUsage) => {
    const timestamp = failed_at ? Date.parse(failed_at) : NaN;
    return Number.isFinite(timestamp) ? timestamp : null;
};

const columns: ColumnDef<MachineUsage>[] = [
    { key: 'semester', label: 'Semester', render: (u) => u.semester ?? '—' },
    { key: 'duration', label: 'Duration', render: (u) => formatDuration(u.duration), sortValue: (u) => u.duration },
    { key: 'machine_name', label: 'Machine Name', render: (u) => u.machine_name },
    { key: 'machine_type_name', label: 'Machine Type', render: (u) => u.machine_type_name ?? '—' },
    { key: 'cost', label: 'Cost', render: (u) => `$${Number(u.cost).toFixed(2)}`, sortValue: (u) => Number(u.cost) },
    { key: 'failed', label: 'Failed', render: (u) => u.failed ? 'Yes' : 'No' },
    {
        key: 'failed_at',
        label: 'Failure Date',
        render: (u) => {
            const time = failureTime(u);
            return time === null ? '—' : failureDate.format(time);
        },
        sortValue: failureTime,
    },
    { key: 'is_reprint', label: 'Reprint', render: (u) => u.is_reprint ? 'Yes' : 'No' },
];

const Usages: React.FC = () => {
    const { data, loading, loadingMore, error, truncated } = useFullList<MachineUsage>('usages/me');

    return (
        <div className='tab-column-cover align-center'>
            <TableHead heading="My Usages" headingAs="h1" />
            <Table<MachineUsage>
                columnDefs={columns}
                data={data}
                loading={loading}
                loadingMore={loadingMore}
                error={error}
                truncated={truncated}
                itemNoun="usages"
                searchLabel="Search my usages"
                searchPlaceholder="Search machine or semester…"
                emptyMessage="You have no usages yet."
            />
        </div>
    );
};

export default Usages;
