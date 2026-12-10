import React, { useMemo, ReactNode, useState } from 'react';
import { showAlert } from 'src/components/shared/SiteDialogs';
import Table, { DeleteItem, ColumnDef, formatCell, useFullList } from '../components/Table';
import { TableHead } from '../components/Table';

import '../styles/TabStyles.scss';
import { emptyMachine, MachineType, ResourceSlot } from 'src/interfaces';

import { PlusIcon } from "@radix-ui/react-icons";
import { AdminCheck, AdminCheckList, AdminField, AdminFormDialog, AdminFormHeading, errorMessage } from '../../Admin/AdminForm';
import { OmniAPI } from 'src/apis/OmniAPI';
import { UserPermission } from 'src/enums';
import useAuth from '../../Auth/useAuth';

interface aemenuprops {
    isDialogOpen: boolean;
    setIsDialogOpen: (open: boolean) => void;
    machineType: MachineType | null;
    setMachineType: (machine: MachineType | null) => void;
    refresh: () => void;
}

const aemenu = (props: aemenuprops): [ReactNode, (state: boolean, mach: MachineType | null) => void] => {
    const { isDialogOpen, setIsDialogOpen, machineType, setMachineType, refresh } = props;

    const { hasPermission } = useAuth();
    const canCreate = hasPermission(UserPermission.CAN_CREATE_MACHINE_TYPES);
    const canEdit = hasPermission(UserPermission.CAN_EDIT_MACHINE_TYPES);
    const canSeeTables = hasPermission(UserPermission.CAN_SEE_TABLES);

    const [name, setName] = useState("");
    const [cost, setCost] = useState<number | "">(0);
    const [billingMode, setBillingMode] = useState<'scheduled' | 'hourly' | 'materials'>('scheduled');
    const manualHourly = billingMode === 'hourly';
    const manualMaterials = billingMode === 'materials';
    const [offersFreeReprint, setOffersFreeReprint] = useState(false);
    const [freeReprintLimit, setFreeReprintLimit] = useState("");
    const [resourceSlots, setResourceSlots] = useState<ResourceSlot[] | null>(null);
    const [resourceSlotIDS, setResourceSlotIDS] = useState<string[]>([]);
    const freeReprintUnits = useMemo(() => {
        const units = new Set((resourceSlots ?? [])
            .filter((slot) => resourceSlotIDS.includes(slot.id))
            .flatMap((slot) => slot.resource_units ?? [])
            .map((unit) => unit.trim())
            .filter(Boolean));
        return units.size === 1 ? [...units][0] : "";
    }, [resourceSlots, resourceSlotIDS]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    // Only load the resource slot list once the form is actually opened
    React.useEffect(() => {
        if (!isDialogOpen || resourceSlots !== null) return;
        OmniAPI.getEvery("resourceslots").then(setResourceSlots).catch(() => setResourceSlots([]));
    }, [isDialogOpen]);

    const toggleSlot = (id: string) => {
        setResourceSlotIDS(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
    };

    const setOpenExtra = (state: boolean, mach: MachineType | null) => {
        setError("");
        setMachineType(mach);
        setName(mach?.name ?? "");
        setResourceSlotIDS(mach?.resource_slot_ids ?? []);
        setCost(mach?.cost_per_hour != null ? Number(mach.cost_per_hour) : 0);
        setBillingMode(mach?.manual_materials ? 'materials' : mach?.manual_hourly ? 'hourly' : 'scheduled');
        setOffersFreeReprint(mach?.free_reprint_limit != null);
        setFreeReprintLimit(mach?.free_reprint_limit == null ? "" : String(Number(mach.free_reprint_limit)));
        if (isDialogOpen != state) setIsDialogOpen(state);
    };

    const save = async () => {
        if (machineType == null ? !canCreate : !canEdit) {
            setError("You do not have the permissions to do this.");
            return;
        }
        if (!name.trim() || cost === "") {
            setError("Name and hourly cost must be filled in.");
            return;
        }
        const limit = Number(freeReprintLimit);
        if (billingMode === 'scheduled' && offersFreeReprint && (!Number.isFinite(limit) || limit <= 0)) {
            setError("Enter a free reprint limit greater than zero.");
            return;
        }
        if (manualMaterials && resourceSlotIDS.length !== 2) {
            setError("Select exactly two material slots to charge for.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const body = {
                name: name.trim(),
                resource_slot_ids: resourceSlotIDS,
                cost_per_hour: String(cost),
                manual_hourly: manualHourly,
                manual_materials: manualMaterials,
                free_reprint_limit: billingMode === 'scheduled'
                    ? offersFreeReprint ? freeReprintLimit : null
                    : machineType?.free_reprint_limit ?? null,
            };
            if (machineType) await OmniAPI.edit("machinetypes", machineType.id, body);
            else await OmniAPI.create("machinetypes", body);
            refresh();
            setOpenExtra(false, null);
        } catch (err) {
            setError(errorMessage(err, "Could not save the machine type."));
        } finally {
            setBusy(false);
        }
    };

    if (!canSeeTables || (!canCreate && !canEdit)) return [<></>, () => {}];
    return [(
        <AdminFormDialog
            open={isDialogOpen}
            onOpenChange={(open) => { if (!open) setOpenExtra(false, null); }}
            title={machineType == null ? "Adding a Machine Type" : "Editing a Machine Type"}
            onSubmit={save}
            busy={busy}
            error={error}
            trigger={canCreate && (
                <button className="addbtn" aria-label="Add a machine type" onClick={() => setOpenExtra(true, null)}><PlusIcon /></button>
            )}
        >
            <AdminField label="Machine Type Name" htmlFor="type-name">
                <input id="type-name" value={name} onChange={e => setName(e.target.value)} maxLength={100} required />
            </AdminField>
            <AdminField label="Usage workflow" htmlFor="type-billing-mode">
                <select id="type-billing-mode" value={billingMode}
                    onChange={(event) => setBillingMode(event.target.value as typeof billingMode)}>
                    <option value="scheduled">Usage with an estimated duration</option>
                    <option value="hourly">Manual hourly sessions</option>
                    <option value="materials">Open sessions billed by material</option>
                </select>
            </AdminField>
            {!manualMaterials && <AdminField label="Hourly Usage Cost" htmlFor="type-cost">
                <input
                    id="type-cost"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={cost}
                    onChange={e => setCost(e.target.value === "" ? "" : Math.max(0, Number(e.target.value)))}
                    required
                />
            </AdminField>}
            {manualHourly ? (
                <p className="admin-form__text">Members enter actual time after use. Charges use the hourly rate only.</p>
            ) : <>
            <AdminFormHeading>{manualMaterials ? 'Materials to charge for' : 'Resources'}</AdminFormHeading>
            <AdminCheckList empty={resourceSlots === null ? "Loading…" : "No resource slots yet."}>
                {(resourceSlots ?? []).map((slot) => (
                    <AdminCheck
                        key={slot.id}
                        id={`type-slot-${slot.id}`}
                        label={slot.display_name}
                        checked={resourceSlotIDS.includes(slot.id)}
                        onChange={() => toggleSlot(slot.id)}
                    />
                ))}
            </AdminCheckList>
            {!manualMaterials && <AdminCheck
                id="type-free-reprint"
                label="Offers a Free Reprint"
                checked={offersFreeReprint}
                onChange={() => setOffersFreeReprint(!offersFreeReprint)}
            />}
            {!manualMaterials && offersFreeReprint && (
                <AdminField label={freeReprintUnits ? `Free Reprint Limit (${freeReprintUnits})` : "Free Reprint Limit"} htmlFor="type-reprint-limit">
                    <input id="type-reprint-limit" type="number" inputMode="decimal" min={0} step="any"
                        value={freeReprintLimit} onChange={(e) => setFreeReprintLimit(e.target.value)} required />
                </AdminField>
            )}
            </>}
        </AdminFormDialog>
    ), setOpenExtra];
};

const MachineTypes: React.FC = () => {
    const { hasPermission } = useAuth();
    const canDelete = hasPermission(UserPermission.CAN_DELETE_MACHINE_TYPES);
    const canEdit = hasPermission(UserPermission.CAN_EDIT_MACHINE_TYPES);

    const { data, loading, loadingMore, error, truncated, refresh: refreshPage } = useFullList<MachineType>("machinetypes");

    const columnDefs: ColumnDef<MachineType>[] = useMemo(() => [
        { key: 'name', label: 'Name', render: (t) => t.name },
        { key: 'machines', label: 'Machines', render: (t) => String(t.num_machines ?? 0), sortValue: (t) => Number(t.num_machines ?? 0) },
        { key: 'slots', label: 'Resource Slots', render: (t) => formatCell(t.resource_slot_names) },
        { key: 'cost', label: 'Cost / Hour', render: (t) => `$${Number(t.cost_per_hour).toFixed(2)}`, sortValue: (t) => Number(t.cost_per_hour) },
    ], []);

    const onDelete = (typeToDelete: MachineType) => {
        if (!canDelete) {
            showAlert("You do not have the permissions to delete machine types");
            return;
        }
        DeleteItem("machinetypes", typeToDelete, refreshPage);
    };

    const [machineType, setMachineType] = useState<MachineType | null>(null);
    let [isDialogOpen, setIsDialogOpen] = useState(false);
    let [ae, setOpen] = aemenu({isDialogOpen, setIsDialogOpen, machineType, setMachineType, refresh: refreshPage});

    return (
        <div className='tab-column-cover align-center'>
            <TableHead
                heading="Machine Types"
                type="machinetypes"
                aemenu={ae}
            />
            <Table<MachineType>
                columnDefs={columnDefs}
                loading={loading}
                loadingMore={loadingMore}
                error={error}
                truncated={truncated}
                data={data}
                rowKey={(t) => t.id}
                itemNoun="machine types"
                searchLabel="Search machine types"
                searchPlaceholder="Search name or resource slot…"
                onDelete={onDelete}
                onEdit={(e) => setOpen(true, e)}
                canEdit={canEdit}
                canDelete={canDelete}
            />
        </div>
    );
};

export default MachineTypes;
