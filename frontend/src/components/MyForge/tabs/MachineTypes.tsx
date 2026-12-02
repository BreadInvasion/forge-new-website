import React, { ReactNode, useState } from 'react';
import Table, { DeleteItem, ITEMS_PER_PAGE } from '../components/Table';
import { TableHead } from '../components/Table';

import '../styles/TabStyles.scss';
import { emptyMachine, MachineType, ResourceSlot } from 'src/interfaces';

import { Cross2Icon, PlusIcon } from "@radix-ui/react-icons";
import * as Dialog from '@radix-ui/react-dialog';
import ResourceSlots from './ResourceSlots';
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
    let { isDialogOpen, setIsDialogOpen, machineType, setMachineType, refresh} = props;

    const { hasPermission } = useAuth();
    const canCreate = hasPermission(UserPermission.CAN_CREATE_MACHINE_TYPES);
    const canEdit = hasPermission(UserPermission.CAN_EDIT_MACHINE_TYPES);
    const canSeeTables = hasPermission(UserPermission.CAN_SEE_TABLES);
        
    const [name, setName] = useState("");
    const [resourceSlots, setResourceSlots] = useState<ResourceSlot[]>([]);

    React.useEffect(() => {
        OmniAPI.getAll("resourceslots").then(rs =>{
            setResourceSlots(rs);
        });
    }, []);

    const [resourceSlotIDS, setResourceSlotIDS] = useState<string[]>([]);
    const [cost, setCost] = useState<number>(0.0);

    // Kept as a string rather than a number so the field can be empty while
    // it is being typed in, instead of snapping to 0.
    const [offersFreeReprint, setOffersFreeReprint] = useState<boolean>(false);
    const [freeReprintLimit, setFreeReprintLimit] = useState<string>("");

    // The unit the limit will be read in, taken from the materials of the
    // slots currently ticked rather than from the saved type, so it is right
    // while a new type is still being filled in. Blank when no slot is
    // picked yet, or when the picked ones disagree, which leaves the limit a
    // bare number rather than a wrong unit.
    const freeReprintUnits = React.useMemo(() => {
        const units = new Set(
            resourceSlots
                .filter(slot => resourceSlotIDS.includes(slot.id))
                .flatMap(slot => slot.resource_units ?? [])
                .map(unit => unit.trim())
                .filter(unit => unit !== "")
        );
        return units.size === 1 ? [...units][0] : "";
    }, [resourceSlots, resourceSlotIDS]);
    const handleCheckboxChange = (value: string) => {
        setResourceSlotIDS(prev =>
            prev.includes(value)
            ? prev.filter(item => item !== value) // remove
            : [...prev, value] // add
        );
    };

    const handleOpenChange = (open: boolean) => {
        if (!open) setOpenExtra(false, null);
    };

    const setOpenExtra = (state: boolean, mach: MachineType | null) => {
        setMachineType(mach);
        if (mach != null) {
            setName(mach.name);
            setResourceSlotIDS(mach.resource_slot_ids);
            setCost(mach.cost_per_hour);
            setOffersFreeReprint(mach.free_reprint_limit != null);
            setFreeReprintLimit(mach.free_reprint_limit != null ? String(Number(mach.free_reprint_limit)) : "");
        } else {
            setName("");
            setResourceSlotIDS([]);
            setCost(0);
            setOffersFreeReprint(false);
            setFreeReprintLimit("");
        }
        if (isDialogOpen != state) setIsDialogOpen(state);
    };

    /**
     * The limit to send, or an error to show instead. A type that offers a
     * free reprint has to say how much it covers: saving the tick on its own
     * would record a type that offers a reprint of no size at all.
     */
    function freeReprintLimitToSend(): { limit: number | null } | { error: string } {
        if (!offersFreeReprint) return { limit: null };

        const limit = Number(freeReprintLimit);
        if (freeReprintLimit.trim() === "" || !Number.isFinite(limit) || limit <= 0) {
            return { error: "Enter how much material a free reprint covers, as a number greater than 0." };
        }
        return { limit };
    }

    function create() {
        if (!canCreate) {
            alert("You do not have the permissions to create machine types");
            return;
        }
        if (!name || cost == null) {
            alert("All fields must be populated!");
            return;
        }

        const freeReprint = freeReprintLimitToSend();
        if ("error" in freeReprint) {
            alert(freeReprint.error);
            return;
        }

        OmniAPI.create("machinetypes", {
            name,
            resource_slot_ids: resourceSlots
                .filter(r => resourceSlotIDS.includes(r.id))
                .map(r => r.id),
            cost_per_hour: cost.toString(),
            free_reprint_limit: freeReprint.limit,
        }).then(() => {
            refresh();
            setOpenExtra(false, null);
        });
    }

    function edit() {
        if (!machineType) return;
        if (!canEdit) {
            alert("You do not have the permissions to edit machine types");
            return;
        }
        if (!name || cost == null) {
            alert("All fields must be populated!");
            return;
        }

        const freeReprint = freeReprintLimitToSend();
        if ("error" in freeReprint) {
            alert(freeReprint.error);
            return;
        }

        OmniAPI.edit("machinetypes", machineType.id, {
            name,
            resource_slot_ids: resourceSlots
                .filter(r => resourceSlotIDS.includes(r.id))
                .map(r => r.id),
            cost_per_hour: cost.toString(),
            free_reprint_limit: freeReprint.limit,
        }).then(() => {
            refresh();
            setOpenExtra(false, null);
        });
    }

    if (!canSeeTables || (!canCreate && !canEdit)) return [<></>, () => {}]; 
    return [(
        <Dialog.Root open={isDialogOpen} onOpenChange={handleOpenChange}>
            {canCreate && (
                <button className="addbtn" onClick={() => { setOpenExtra(true, null); }}><PlusIcon /></button>
            )}
            {(canCreate || canEdit) && (
                <Dialog.Portal>
                    <div className='AEdiv'>
                        <Dialog.Overlay className="DialogOverlay" />
                        <Dialog.Content className="DialogContent">
                            <Dialog.Close asChild>
                                <button className="IconButton" aria-label="Close">
                                    <Cross2Icon />
                                </button>
                            </Dialog.Close>
                            <Dialog.Title className="DialogTitle">{machineType == null ? "Adding" : "Editing"}  Machine Type</Dialog.Title>
                            <fieldset className="Fieldset">
                                <label className="Label" htmlFor="name">Name</label>
                                <input className="Input" id="name" value={name} onChange={e => setName(e.target.value)} maxLength={100} />

                                <label className="Label" htmlFor="resourceSlots">Resource Slots</label>
                                {resourceSlots.map(resourceSlot => (
                                    <div className="checkbox-labels" key={resourceSlot.id}>
                                        <input
                                            className='styled-checkbox'
                                            type="checkbox"
                                            checked={resourceSlotIDS.includes(resourceSlot.id)}
                                            onChange={() => handleCheckboxChange(resourceSlot.id)}
                                        />
                                        <label htmlFor='checkbox-layer-shift' className='checkbox-label'>
                                            {resourceSlot.display_name}
                                        </label>
                                    </div>
                                ))}

                                <label className="Label" htmlFor="cost">Cost</label>
                                <input className="Input" placeholder={cost + ""} id="cost" type="number" value={cost} min={0} pattern="[0-9]*" onChange={e => setCost(Math.max(0, e.target.valueAsNumber))} />

                                <div className="checkbox-labels">
                                    <label className="Label" htmlFor="freeReprint">Offers a Free Reprint</label>
                                    <input
                                        className="Checkbox"
                                        type="checkbox"
                                        id="freeReprint"
                                        checked={offersFreeReprint}
                                        onChange={(e) => setOffersFreeReprint(e.target.checked)}
                                    />
                                </div>

                                {offersFreeReprint && <>
                                    <label className="Label" htmlFor="freeReprintLimit">
                                        {freeReprintUnits
                                            ? `Free Reprint Limit (${freeReprintUnits})`
                                            : "Free Reprint Limit (in this type's own units)"}
                                    </label>
                                    <input
                                        className="Input"
                                        id="freeReprintLimit"
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        step="any"
                                        placeholder={freeReprintUnits ? `e.g. 100${freeReprintUnits}` : "Amount"}
                                        value={freeReprintLimit}
                                        onChange={(e) => setFreeReprintLimit(e.target.value)}
                                    />
                                </>}
                            </fieldset>
                            <button className="Button SaveBtn" onClick={machineType == null ? create : edit}>Save</button>
                        </Dialog.Content>
                    </div>
                </Dialog.Portal>
            )}
        </Dialog.Root>
    ), setOpenExtra];
};

const MachineTypes: React.FC = () => {
    const { hasPermission } = useAuth();
    const canDelete = hasPermission(UserPermission.CAN_DELETE_MACHINE_TYPES);
    const canEdit = hasPermission(UserPermission.CAN_EDIT_MACHINE_TYPES);

    const [data, setData] = React.useState<MachineType[]>([]);
    const columns: (keyof MachineType)[] = data.length > 0 ? (Object.keys(data[0]) as (keyof MachineType)[]).filter( (key) => !key.includes('_id') && key !== 'id' ) : [];
    const [currentPage, setCurrentPage] = React.useState<number>(1);
    
    const fetchPage = (page: number) => {
        const offset = (page - 1) * ITEMS_PER_PAGE;
        OmniAPI.getAll("machinetypes", { limit: ITEMS_PER_PAGE, offset }).then( (mt) => {
            setData(mt);
            setCurrentPage(page);
        });
    };

    React.useEffect(() => {
        fetchPage(1);
    }, []);

    const refreshPage = () => fetchPage(currentPage);

    const onDelete = (index_local: number) => {
        if (!canDelete) {
            alert("You do not have the permissions to delete machine types");
            return;
        }
        DeleteItem("machinetypes", data[index_local], refreshPage);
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
                columns={columns}
                data={data}
                onDelete={onDelete}
                onEdit={(e) => setOpen(true, e)}
                canEdit={canEdit}
                canDelete={canDelete}
                currentPage={currentPage}
                onPageChange={(p) => fetchPage(p)}
                resourceType={"machinetypes"}
            />
        </div>
    );
};

export default MachineTypes;