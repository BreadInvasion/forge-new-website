import React, { ReactNode, useEffect, useState } from 'react';
import Table, { DeleteItem, TableHead, ITEMS_PER_PAGE } from '../components/Table';
import { Machine, MachineGroup, MachineType } from 'src/interfaces';

import '../styles/TabStyles.scss';
import * as Dialog from '@radix-ui/react-dialog';
import { Cross2Icon, PlusIcon } from '@radix-ui/react-icons';
import { OmniAPI } from 'src/apis/OmniAPI';
import { UserPermission } from 'src/enums';
import useAuth from '../../Auth/useAuth';

interface aemenuprops {
    isDialogOpen: boolean;
    setIsDialogOpen: (open: boolean) => void;
    machine: Machine | null;
    setMachine: (machine: Machine | null) => void;
    refresh: () => void;
}

const AEMenu: React.FC<aemenuprops> = ({ isDialogOpen, setIsDialogOpen, machine, setMachine, refresh,}) => {
    const { hasPermission } = useAuth();
    const canCreate = hasPermission(UserPermission.CAN_CREATE_MACHINES);
    const canEdit = hasPermission(UserPermission.CAN_EDIT_MACHINES);
    const canSeeTables = hasPermission(UserPermission.CAN_SEE_TABLES);
    
    const [name, setName] = useState("");

    const [selectedMachineGroupId, setSelectedMachineGroupId] = useState<string>("_");
    const [machineGroups, setMachineGroups] = useState<MachineGroup[]>([]);
    React.useEffect(() => { OmniAPI.getAll("machinegroups").then(res => {setMachineGroups(res);} ); }, []);

    const [selectedMachineTypeId, setSelectedMachineTypeId] = useState<string>("_");
    const [machineTypes, setMachineTypes] = useState<MachineType[]>([]);
    React.useEffect(() => { OmniAPI.getAll("machinetypes").then(res => {setMachineTypes(res);} ); }, []);

    const [disabled, setDisabled] = useState<boolean>(false);
    const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);

    // Kept as a string rather than a number so the field can be empty while
    // it is being typed in, instead of snapping to 0.
    const [offersFreeReprint, setOffersFreeReprint] = useState<boolean>(false);
    const [freeReprintLimit, setFreeReprintLimit] = useState<string>("");

    // The unit the limit will be read in, taken from the selected machine
    // type's own materials. Blank when the type has none yet, or when its
    // materials disagree, which leaves the limit a bare number rather than a
    // wrong unit.
    const freeReprintUnits = React.useMemo(() => {
        const units = new Set(
            (machineTypes.find((type) => type.id === selectedMachineTypeId)?.resource_units ?? [])
                .map((unit) => unit.trim())
                .filter((unit) => unit !== "")
        );
        return units.size === 1 ? [...units][0] : "";
    }, [machineTypes, selectedMachineTypeId]);

    useEffect(() => {
        if (machine) {
            setName(machine.name);
            setSelectedMachineGroupId(machine.group_id);
            setSelectedMachineTypeId(machine.type_id);
            setDisabled(machine.disabled);
            setMaintenanceMode(machine.maintenance_mode);
            setOffersFreeReprint(machine.free_reprint_limit != null);
            setFreeReprintLimit(machine.free_reprint_limit != null ? String(Number(machine.free_reprint_limit)) : "");
        } else {
            setName("");
            setSelectedMachineGroupId("_");
            setSelectedMachineTypeId("_");
            setDisabled(false);
            setMaintenanceMode(false);
            setOffersFreeReprint(false);
            setFreeReprintLimit("");
        }
    }, [machine]);

    /**
     * The limit to send, or an error to show instead. A machine that offers a
     * free reprint has to say how much it covers: saving the tick on its own
     * would record a machine that offers a reprint of no size at all.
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
        if (name == "" || selectedMachineGroupId == "_" || selectedMachineTypeId == "_") {
            alert("All fields must be populated!");
            return;
        }
        const freeReprint = freeReprintLimitToSend();
        if ("error" in freeReprint) {
            alert(freeReprint.error);
            return;
        }
        OmniAPI.create("machines", {name: name, group_id: selectedMachineGroupId, type_id: selectedMachineTypeId, free_reprint_limit: freeReprint.limit,}).then( () => {
            refresh();
            setIsDialogOpen(false);
        });
    };

    function edit() {
        if (!machine || selectedMachineGroupId === "_" || selectedMachineTypeId === "_" ){
            alert("Invalid machine state");
            return;
        }
        const freeReprint = freeReprintLimitToSend();
        if ("error" in freeReprint) {
            alert(freeReprint.error);
            return;
        }
        OmniAPI.edit("machines", machine.id, {name: name, group_id: selectedMachineGroupId, type_id: selectedMachineTypeId, maintenance_mode: maintenanceMode, disabled: disabled, free_reprint_limit: freeReprint.limit,}).then( () => {
            refresh();
            setIsDialogOpen(false);
        });
    }
    
    const handleSelectMachineGroup = (id: string) => {
        if (id === "_") {
            return;
        }
        setSelectedMachineGroupId(id);
    };
    const handleSelectMachineType = (id: string) => {
        if (id === "_") {
            return;
        }
        setSelectedMachineTypeId(id);
    };

    if (!canSeeTables || (!canCreate && !canEdit)) return null;
    return (
        <Dialog.Root open={isDialogOpen} onOpenChange={(open) => { if (!open) setMachine(null); setIsDialogOpen(open); }}>
            {canCreate && (
                <button className="addbtn" onClick={() => { setMachine(null); setIsDialogOpen(true); }}>
                    <PlusIcon />
                </button>
            )}
            {(canCreate || canEdit) ? (
                <Dialog.Portal>
                    <div className='AEdiv'>
                        <Dialog.Overlay className="DialogOverlay" />
                        <Dialog.Content className="DialogContent" aria-describedby={undefined}>
                            <Dialog.Close asChild>
                                <button className="IconButton" aria-label="Close">
                                    <Cross2Icon />
                                </button>
                            </Dialog.Close>
                            <Dialog.Title className="DialogTitle">{machine == null ? "Adding" : "Editing"} Machine</Dialog.Title>
                            <fieldset className="Fieldset">
                                <label className="Label" htmlFor="name">Name</label>
                                <input className="Input" id="name" value={name} onChange={e => setName(e.target.value)} maxLength={100} />

                                <label className="Label" htmlFor="machineGroup">Machine Group</label>
                                <select
                                    className='styled-dropdown'
                                    value={selectedMachineGroupId}
                                    onChange={(e) => handleSelectMachineGroup(e.target.value)}
                                    required
                                >
                                    <option className='styled-dropdown-placeholder' hidden>Select Machine Group</option>
                                    {machineGroups.map((machineGroup: MachineGroup) => (
                                        <option className='styled-dropdown-option' key={machineGroup.id} value={machineGroup.id}>{machineGroup.name}</option>
                                    ))}
                                </select>

                                <label className="Label" htmlFor="machineType">Machine Type</label>
                                <select
                                    className='styled-dropdown'
                                    value={selectedMachineTypeId}
                                    onChange={(e) => handleSelectMachineType(e.target.value)}
                                    required
                                >
                                    <option className='styled-dropdown-placeholder' value="_" hidden>Select Machine Type</option>
                                    {machineTypes.map((machineType: MachineType) => (
                                        <option className='styled-dropdown-option' key={machineType.id} value={machineType.id}>{machineType.name}</option>
                                    ))}
                                </select>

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
                                            : "Free Reprint Limit (in this machine's own units)"}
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

                                {machine != null ? <>
                                <div className="checkbox-row">
                                    <div className="checkbox-labels">
                                        <label className="Label" htmlFor="maintenance">Maintenance Mode</label>
                                        <input className="Checkbox" type="checkbox" id="maintenance" checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} />
                                    </div>
                                    <div className="checkbox-labels">
                                        <label className="Label" htmlFor="disabled">Disabled</label>
                                        <input className="Checkbox" type="checkbox" id="disabled" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
                                    </div>
                                </div>
                                </> : null}

                            </fieldset>
                            <button className="Button SaveBtn" onClick={machine == null ? create : edit}>Save</button>
                        </Dialog.Content>
                    </div>
                </Dialog.Portal>
            ) : null}
        </Dialog.Root>
    );
};


const Machines: React.FC = () => {
    const { hasPermission } = useAuth();
    const canDelete = hasPermission(UserPermission.CAN_DELETE_MACHINES);
    const canEdit = hasPermission(UserPermission.CAN_EDIT_MACHINES);

    const [data, setData] = React.useState<Machine[]>([]);
    const columns: (keyof Machine)[] = data.length > 0 ? (Object.keys(data[0]) as (keyof Machine)[]).filter((key) => !key.includes('_id') && key !== 'id') : [];
    const [currentPage, setCurrentPage] = useState(1);

    const fetchPage = (page: number) => {
        const offset = (page - 1) * ITEMS_PER_PAGE;
        OmniAPI.getAll("machines", { limit: ITEMS_PER_PAGE, offset }).then( (data) => {
            setData(data);
            setCurrentPage(page);
        });
    };

    React.useEffect(() => {
        fetchPage(1);
    }, []);

    const refreshPage = () => fetchPage(currentPage);

    const onDelete = (index_local: number, index_real: number) => {
        if (!canDelete) {
            alert("You do not have the permissions to delete machines");
            return;
        }
        DeleteItem("machines", data[index_real], refreshPage);
    };

    let [machine, setMachine]:[Machine | null, (machine: any) => void] = useState(null);
    let [isDialogOpen, setIsDialogOpen] = useState(false);

    const onEdit = (mach: Machine) => {
        if (!canEdit) {
            alert("You do not have the permissions to edit machines");
            return;
        }
        setMachine(mach);
        setIsDialogOpen(true);
    };

    return (
        <div className='tab-column-cover align-center'>
            <TableHead
                heading="Machines"
                type="machines"
                aemenu={
                    <AEMenu
                        isDialogOpen={isDialogOpen}
                        setIsDialogOpen={setIsDialogOpen}
                        machine={machine}
                        setMachine={setMachine}
                        refresh={refreshPage}
                    />
                }
            />
            <Table<Machine>
                columns={columns}
                data={data}
                onDelete={onDelete}
                onEdit={onEdit}
                canEdit={canEdit}
                canDelete={canDelete}
                currentPage={currentPage}
                onPageChange={fetchPage}
                resourceType="machines"
            />
        </div>
    );
};

export default Machines;