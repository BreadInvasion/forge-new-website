import React from 'react';
import Table, { TableHead, useFullList } from '../components/Table';
import { MachineUsage } from 'src/interfaces';

import '../styles/TabStyles.scss';

const hmsify = (seconds: number): string => {
    const hours = Math.round(seconds / 3600);
    const minutes = Math.round((seconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
};

const Usages: React.FC = () => {
    // Durations and costs are formatted as the rows arrive, so the table's search
    // and sort see the same text the cells show
    const { data, loading, loadingMore, error, truncated } = useFullList<MachineUsage>('usages/me', {
        transform: (rows) => rows.map((u) => ({
            ...u,
            duration: hmsify(Number(u.duration)),
            cost: `$${(+u.cost).toFixed(2)}`,
            is_reprint: u.is_reprint ? 'Yes' : 'No',
        })),
    });

    const columns: (keyof MachineUsage)[] = data.length > 0
        ? (Object.keys(data[0]) as (keyof MachineUsage)[]).filter(key => !key.includes('_id') && key !== 'time_started')
        : [];

    return (
        <div className='tab-column-cover align-center'>
            <TableHead heading="My Usages" />
            <Table<MachineUsage>
                columns={columns}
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
