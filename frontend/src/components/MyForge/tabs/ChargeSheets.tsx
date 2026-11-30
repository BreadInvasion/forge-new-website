import React, { useState, useEffect } from 'react';
import { AdminField, AdminFormDialog, errorMessage } from '../../Admin/AdminForm';
import { OmniAPI } from 'src/apis/OmniAPI';
import { UserPermission } from 'src/enums';
import Table, { TableHead, ColumnDef, formatCell, useFullList } from '../components/Table';
import useAuth from '../../Auth/useAuth';

import { UserCharge, Semester } from 'src/interfaces';
import { SEMESTER_TYPE_MAP } from './Semesters';

type ChargeSheetCsvRow = {
    rcsid: string;
    rin: string;
    firstName: string;
    lastName: string;
    graduating: string;
    totalCharge: string;
};

const ChargeSheets: React.FC = () => {
    const { hasPermission } = useAuth();
    const canGetCharges = hasPermission(UserPermission.CAN_GET_CHARGES);
    const canSeeTables = hasPermission(UserPermission.CAN_SEE_TABLES);

    const { data, loading, loadingMore, error } = useFullList<UserCharge>('users', {
        enabled: canSeeTables && canGetCharges,
        params: { order_by: 'RCSID' },
    });
    const columnDefs: ColumnDef<UserCharge>[] = [
        {
            key: 'name',
            label: 'Name',
            render: (u) => `${u.first_name} ${u.last_name}`,
        },
        { key: 'rcsid', label: 'RCS ID', render: (u) => u.RCSID },
        { key: 'rin', label: 'RIN', render: (u) => u.RIN },
        {
            key: 'balance',
            label: 'Usage Charges',
            render: (u) => `$${Number(u.semester_balance ?? 0).toFixed(2)}`,
            sortValue: (u) => Number(u.semester_balance ?? 0),
        },
        { key: 'graduating', label: 'Graduating', render: (u) => formatCell(Boolean(u.is_graduating)) },
    ];

    const [semesterId, setSemesterId] = useState<string | null>(null);
    const [semesters, setSemesters] = useState<Semester[]>([]);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [membershipCharge, setMembershipCharge] = useState<number | ''>('');
    const [busy, setBusy] = useState(false);
    const [formError, setFormError] = useState('');

    useEffect(() => {
        Promise.all([
            OmniAPI.getEvery('semesters'),
            OmniAPI.get('semesters', 'current'),
        ]).then(([all, current]) => {
            setSemesters(Array.isArray(all) ? all : []);
            setSemesterId(current?.id ?? null);
        }).catch(() => setSemesters([]));
    }, []);

    const handleSemesterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setSemesterId(e.target.value);
    };

    // CSV CREATION
    function getSemesterName(semester: Semester | undefined | null): string {
        if (!semester) return 'Semester';
        let semTypeStr = '';
        if (typeof semester.semester_type === 'number') {
            semTypeStr = SEMESTER_TYPE_MAP[semester.semester_type] ?? String(semester.semester_type);
        } else {
            semTypeStr = SEMESTER_TYPE_MAP[Number(semester.semester_type)] ?? String(semester.semester_type);
        }
        return `${semTypeStr}_${semester.calendar_year}`;
    }

    // One sheet for everyone. Graduating members sort first, then by name, so
    // the two groups still read as blocks now that they share a file.
    function getRows(charges: UserCharge[], membership: number): ChargeSheetCsvRow[] {
        return charges
            .map((row) => {
                const usages = Number(row.semester_balance ?? 0);
                const total = membership + usages;
                return {
                    rcsid: row.RCSID,
                    rin: row.RIN,
                    firstName: row.first_name,
                    lastName: row.last_name,
                    graduating: row.is_graduating ? 'Yes' : 'No',
                    totalCharge: total.toFixed(2)
                };
            })
            .sort((a, b) => (
                a.graduating !== b.graduating
                    ? (a.graduating === 'Yes' ? -1 : 1)
                    : `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
            ));
    }

    function downloadCSV(rows: ChargeSheetCsvRow[], semesterName: string) {
        const csvHeader = ['RCS ID', 'RIN', 'First Name', 'Last Name', 'Graduating', 'Total Charge'];
        const escapeCSV = (field: any) => {
            const str = String(field ?? '');
            if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
                return '"' + str.replace(/"/g, '""') + '"';
            }
            return str;
        };
        const csvRows = rows.map((row) => [
            row.rcsid,
            row.rin,
            row.firstName,
            row.lastName,
            row.graduating,
            row.totalCharge
        ]);
        const csvContent = [csvHeader, ...csvRows]
            .map(r => r.map(escapeCSV).join(','))
            .join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${semesterName}_Forge_Charges.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    const handleCreateChargeSheet = async () => {
        if (!semesterId || membershipCharge === '' || isNaN(Number(membershipCharge))) {
            setFormError('Please select a semester and enter a valid membership charge.');
            return;
        }
        setBusy(true);
        setFormError('');
        try {
            const chargesResponse = await OmniAPI.exec('get_charges', { semester_id: semesterId });
            const charges: UserCharge[] = Array.isArray(chargesResponse) ? chargesResponse : [];
            const membership = Number(membershipCharge);

            const rows = getRows(charges, membership);
            if (rows.length === 0) {
                setFormError('That semester has no machine usage to charge for.');
                return;
            }

            const selectedSemester = semesters.find(s => String(s.id) === String(semesterId));
            const semesterName = getSemesterName(selectedSemester);

            downloadCSV(rows, semesterName);
            setDialogOpen(false);
        } catch (err) {
            setFormError(errorMessage(err, 'Failed to create charge sheet.'));
        } finally {
            setBusy(false);
        }
    };

    if (!canSeeTables || !canGetCharges) return null;
    return (
        <div className='tab-column-cover align-center'>
            <TableHead
                heading="Charge Sheets"
                type="chargesheets"
                aemenu={
                    <AdminFormDialog
                        open={dialogOpen}
                        onOpenChange={(open) => { setFormError(''); setDialogOpen(open); }}
                        title="Create Charge Sheet"
                        submitLabel="Download"
                        onSubmit={handleCreateChargeSheet}
                        busy={busy}
                        error={formError}
                        trigger={
                            <button type="button" className="admin-btn" onClick={() => setDialogOpen(true)}>
                                Create Charge Sheet
                            </button>
                        }
                    >
                        <AdminField label="Select a Semester" htmlFor="semester-select">
                            <select id="semester-select" value={semesterId ?? ''} onChange={handleSemesterChange} disabled={semesters.length === 0} required>
                                <option value="" disabled>Select a semester</option>
                                {semesters.map((sem) => (
                                    <option key={sem.id} value={sem.id}>
                                        {getSemesterName(sem).replace('_', ' ')}
                                    </option>
                                ))}
                            </select>
                        </AdminField>
                        <AdminField label="Membership Charge" htmlFor="membership-charge-input">
                            <input
                                id="membership-charge-input"
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={membershipCharge}
                                onChange={e => setMembershipCharge(e.target.value === '' ? '' : Number(e.target.value))}
                                required
                            />
                        </AdminField>
                    </AdminFormDialog>
                }
            />

            <p className="admin-note">
                This is a view of the current semester. Export the CSV for the charge sheet itself.
            </p>
            <Table<UserCharge>
                columnDefs={columnDefs}
                loading={loading}
                loadingMore={loadingMore}
                error={error}
                data={data}
                rowKey={(u) => u.id}
                itemNoun="users"
                searchLabel="Search charge sheet"
                searchPlaceholder="Search name, RCS ID, RIN…"
            />
        </div>
    );
};

export default ChargeSheets;
