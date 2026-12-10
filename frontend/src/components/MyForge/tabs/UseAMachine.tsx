import React, { useCallback, useEffect, useState, ChangeEvent, FormEvent, useMemo } from "react";
import { OmniAPI } from "src/apis/OmniAPI";
import { Machine, Resource } from "src/interfaces";
import { useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "src/components/Auth/useAuth";
import { UserPermission } from "src/enums";
import { AdminCheck, AdminField, AdminFormHeading } from "src/components/Admin/AdminForm";
import dividerLine from '../../../assets/img/auth-divider.svg?url';
import HourlyMachineForm from './HourlyMachineForm';

import '../styles/UsageForm.scss';

const LAST_PAGE = 4;

// Keeps what's been typed if the page reloads or you leave and come back, until it's submitted
const DRAFT_KEY = "machineUsageFormDraft";

interface UsageDraft {
    selectedMachineId: string;
    formData: { [key: string]: any };
    slotValues: ResourceSlotElement[];
    page: number;
}

const loadDraft = (): UsageDraft | null => {
    try {
        const raw = sessionStorage.getItem(DRAFT_KEY);
        return raw ? JSON.parse(raw) as UsageDraft : null;
    } catch {
        return null;
    }
};

const saveDraft = (draft: UsageDraft) => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* storage unavailable */ }
};

const clearDraft = () => {
    try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
};

const blankSlot = (slotId: string): ResourceSlotElement => ({
    slot_id: slotId,
    name: "_",
    amount: 0,
    own: false,
    cost: 0,
});

export const DynamicMachineForm: React.FC = () => {

    const [searchParams] = useSearchParams();
    const hourlyMachineId = searchParams.get('hourly');
    const [draft] = useState(() => {
        return hourlyMachineId ? { selectedMachineId: hourlyMachineId, formData: undefined, slotValues: [], page: 2 } : loadDraft();
    });
    const [machines, setMachines] = useState<Machine[]>([]);
    const [machineListState, setMachineListState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [machineListAttempt, setMachineListAttempt] = useState(0);
    const [selectedMachineId, setSelectedMachineId] = useState<string>(draft?.selectedMachineId ?? "0");
    const [schema, setSchema] = useState<MachineSchemaResponse | null>(null);
    const [schemaError, setSchemaError] = useState(false);
    const [schemaAttempt, setSchemaAttempt] = useState(0);
    const [formData, setFormData] = useState<{ [key: string]: any }>(draft?.formData ?? { hours: 0, minutes: 0, policy: false, reprint: false });
    const [slotValues, setSlotValues] = useState<ResourceSlotElement[]>(draft?.slotValues ?? []);
    const [page, setPage] = useState<number>(draft?.page ?? 1);

    useEffect(() => {
        if (!hourlyMachineId) saveDraft({ selectedMachineId, formData, slotValues, page });
    }, [selectedMachineId, formData, slotValues, page, hourlyMachineId]);
    const [status, setStatus] = useState<{ text: string; type: "error" | "success" | "warning" | "" }>({ text: "", type: "" });
    const [confirmCharge, setConfirmCharge] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const navigate = useNavigate();
    const { hasPermission } = useAuth();
    // Disabled machines are only listed for machine editors / superusers, and can't be selected by anyone
    const canSeeDisabled = hasPermission(UserPermission.CAN_EDIT_MACHINES);

    useEffect(() => {
        let current = true;
        OmniAPI.getEvery("machines").then((allMachines: Machine[]) => {
            if (!current) return;
            setMachines(allMachines);
            setMachineListState('ready');
        }).catch(() => {
            if (current) setMachineListState('error');
        });
        return () => { current = false; };
    }, [machineListAttempt]);

    const retryMachines = () => {
        setMachineListState('loading');
        setMachineListAttempt((attempt) => attempt + 1);
    };

    /**
     * Handle Machine Selection with placeholder protection
     */
    const handleSelectMachine = (id: string) => {
        if (id === "_" || id === selectedMachineId) {
            return;
        }
        // A different machine has different material slots, so start those over
        setSlotValues([]);
        setSchema(null);
        setSchemaError(false);
        setSelectedMachineId(id);
    };

    /**
     * Fetch Machine Schema on Machine Selection
     */
    useEffect(() => {
        if (selectedMachineId === "0") return;
        let current = true;
        OmniAPI.get("use", `${selectedMachineId}/schema`).then((schemaData: MachineSchemaResponse) => {
            if (!current) return;
            const slots = schemaData.resource_slots;
            if (!Array.isArray(slots)) throw new Error('Machine materials are missing');
            setSlotValues((previous) => slots.map((slot) =>
                previous.find((value) => value.slot_id === slot.resource_slot_id) ?? blankSlot(slot.resource_slot_id)
            ));
            setSchema(schemaData);
        }).catch(() => {
            if (current) setSchemaError(true);
        });
        return () => { current = false; };
    }, [selectedMachineId, schemaAttempt]);

    const retrySchema = () => {
        setSchemaError(false);
        setSchemaAttempt((attempt) => attempt + 1);
    };

    const updateSlot = useCallback((updatedSlot: ResourceSlotElement) => {
        setSlotValues((prevSlots) => prevSlots.map((slot) => slot.slot_id === updatedSlot.slot_id ? updatedSlot : slot));
    }, []);

    function updateStatus(message: string, type: string) {
        setStatus({ text: message, type: type as "error" | "success" | "warning" | ""});
        if (message) document.getElementById('status-text')?.scrollIntoView?.({ block: 'center' });
    }
    function clearStatus() {updateStatus("", "");}

    const toCount = (value: unknown) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    };

    useEffect(() => {
        setConfirmCharge(false);
    }, [slotValues, formData.hours, formData.minutes, formData.reprint, selectedMachineId]);

    const getMaterialError = () => {
        for (const slot of schema?.resource_slots ?? []) {
            const value = slotValues.find((entry) => entry.slot_id === slot.resource_slot_id) ?? blankSlot(slot.resource_slot_id);
            const amount = Number(value.amount);
            if (!Number.isFinite(amount) || amount < 0) {
                return `Please enter a valid quantity for ${slot.display_name}.`;
            }
            if (value.own && !slot.allow_own_material) {
                return `${slot.display_name} does not allow personal material.`;
            }
            if (!slot.allow_empty && amount === 0 && !value.own) {
                return `Please enter an amount greater than 0 for ${slot.display_name}.`;
            }
            if ((!slot.allow_empty || amount > 0 || value.own || value.resource_id) &&
                !slot.valid_resources.some((resource) => resource.id === value.resource_id)) {
                return `Please select a material for ${slot.display_name}.`;
            }
        }
        return '';
    };

    /**
     * Handle Form Submission
     */
    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (submitting || page !== LAST_PAGE || !schema) return;

        const materialError = getMaterialError();
        if (materialError) {
            setPage(2);
            updateStatus(materialError, "error");
            return;
        }

        if (!formData.policy) {
            updateStatus("Please accept the usage policy.", "error");
            return;
        }

        console.log(slotValues);

        const resource_usages: { [key: string]: { resource_id: string, amount: number, is_own_material: boolean } } = {};
        slotValues.map((slot) => {
            if (slot.resource_id) {
                resource_usages[slot.slot_id] = {
                    resource_id: slot.resource_id,
                    amount: slot.amount * 1,
                    is_own_material: slot.own as boolean,
                };
            }
        });

        const duration_seconds = Math.ceil((toCount(formData.hours) * 3600) + (toCount(formData.minutes) * 60));
        console.log("Resource Usages:", resource_usages);
        const usageData = {
            as_org_id: null,
            duration_seconds: duration_seconds,
            resource_usages: resource_usages,
            is_reprint: formData.reprint,
        };

        console.log("Usage Data:", usageData);

        setSubmitting(true);
        let logged = false;
        try {
            if (formData.reprint && !confirmCharge) {
                const quote = await OmniAPI.previewUse(selectedMachineId, usageData);
                if (!quote.free_reprint) {
                    setConfirmCharge(true);
                    updateStatus(
                        `${quote.reprint_note ?? "This reprint does not qualify for a free one."} Nothing has been logged. Submit again to continue as a paid print.`,
                        "warning",
                    );
                    return;
                }
            }
            const response = await OmniAPI.use(selectedMachineId, usageData);
            logged = true;
            clearDraft();
            if (response?.free_reprint) {
                updateStatus("Usage submitted. This reprint is free.", "success");
                window.setTimeout(() => navigate('/status'), 2000);
            } else if (response?.reprint_note) {
                updateStatus(response.reprint_note, "warning");
                window.setTimeout(() => navigate('/status'), 6000);
            } else {
                updateStatus("Usage submitted successfully.", "success");
                window.setTimeout(() => navigate('/status'), 1000);
            }

        } catch (error: any) {
            const detail: string = error?.response?.data?.detail ?? error?.detail ?? "";
            if (error.status == 409 && /maintenance/i.test(detail)) {
                updateStatus("This machine is under maintenance and can't be used right now.", "error");
            } else if (error.status == 409 && /disabled/i.test(detail)) {
                updateStatus("This machine is disabled and can't be used.", "error");
            } else if (error.status == 409) {
                updateStatus("This machine is already in use. Choose another machine or try again when it’s available.", "error");
            } else if (error.status == 400 && /just claimed by another/i.test(detail)) {
                setConfirmCharge(false);
                updateStatus(detail, "warning");
            } else if (error.status == 404) {
                updateStatus("The selected machine does not exist.", "error");
            } else if (error.status == 403) {
                updateStatus("You are not permitted to use this machine.", "error");
            } else if (error.status == 422) {
                const problems = Array.isArray(error?.response?.data?.detail)
                    ? error.response.data.detail.map((d: any) => `${(d.loc ?? []).slice(1).join(' → ')}: ${d.msg}`).join('; ')
                    : detail;
                console.error("Usage form rejected:", error?.response?.data);
                updateStatus(`Some of the form data was invalid${problems ? ` (${problems})` : ''}. Please check the form and try again.`, "error");
            } else {
                updateStatus("An error occurred. Please try again.", "error");
            }
        } finally {
            if (!logged) setSubmitting(false);
        }
    };

    const handlePageChange = (page: number) => {
        if (page > 2 && !schema) return;
        //Check if machine is selected
        if (page == 2 && selectedMachineId == "0") {
            updateStatus("Please select a machine first.", "error");
            return;
        }

        //Check if resource is selected
        let amountWarning = "";

        if (page == 3) {
            const materialError = getMaterialError();
            if (materialError) {
                updateStatus(materialError, "error");
                return;
            }

            const bigSlot = slotValues.find((slot) => Number(slot.amount) > 1000);
            if (slotValues.find((slot) => Number(slot.amount) > 1950)) {
                updateStatus("Exceeding the amount of filament that is allowed on one print in the Forge", "error");
                return;
            }
            if (bigSlot) {
                amountWarning = bigSlot.own
                    ? `WARNING: The amount of material you selected for ${bigSlot.name} is greater than a single spool of filament. You will need to change the filament during the print. This is allowed, but please make sure you have enough material to complete the print - you will not able to use Forge resources to complete the print.`
                    : `WARNING: The amount of material you selected for ${bigSlot.name} is greater than a single spool of filament. You will need to change the filament during the print. This is allowed, but please alert a volunteer or room manager after you start the print, so they are aware.`;
            }
        }

        //Check if duration is valid
        if (page == 4 && ((toCount(formData.hours) == 0 && toCount(formData.minutes) == 0) || toCount(formData.hours) < 0 || toCount(formData.minutes) < 0 || toCount(formData.hours) > 48 || toCount(formData.minutes) > 59)) {
            updateStatus("Please enter a valid duration.", "error");
            return;
        }

        if (amountWarning) {
            updateStatus(amountWarning, "warning");
        } else {
            clearStatus();
        }
        setPage(page);
    };

    const machineOptions = machines.filter((machine: Machine) => canSeeDisabled || !machine.disabled);

    if (page > 1 && (schema?.manual_hourly || schema?.manual_materials)) {
        return <HourlyMachineForm
            key={selectedMachineId}
            machineId={selectedMachineId}
            name={schema.name ?? 'Machine usage'}
            hourlyRate={schema.hourly_rate ?? 0}
            materialSlots={schema.manual_materials ? schema.resource_slots : undefined}
            occupied={schema.hourly_occupied ?? false}
            ownSessionId={schema.hourly_session_id ?? null}
            backLabel={hourlyMachineId ? 'Back to dashboard' : 'Back to machine list'}
            onBack={() => {
                if (hourlyMachineId) {
                    navigate('/myforge');
                    return;
                }
                setSchema(null);
                setSchemaAttempt((attempt) => attempt + 1);
                setPage(1);
            }}
            onSaved={() => { if (!hourlyMachineId) clearDraft(); }}
        />;
    }

    return (
        <div className="usage-page">
            <form className="usage-card" onSubmit={handleSubmit} noValidate>
                <h1 className="admin-form__title">Machine Usage Form</h1>
                <img className="admin-form__divider" src={dividerLine} alt="" aria-hidden="true" />

                <div className="admin-form__body usage-card__body">
                    {page === 1 && (
                        <AdminField label="Choose a Machine" htmlFor="machine-select">
                            <select
                                id="machine-select"
                                value={selectedMachineId === "0" ? "" : selectedMachineId}
                                disabled={machineListState !== 'ready' || machineOptions.length === 0}
                                onChange={(e) => handleSelectMachine(e.target.value)}
                            >
                                <option value="" disabled>Select a machine</option>
                                {machineOptions.map((machine: Machine) => (
                                    <option
                                        key={machine.id}
                                        value={machine.id}
                                        disabled={!!machine.maintenance_mode || !!machine.disabled}
                                    >
                                        {machine.name}
                                        {machine.maintenance_mode ? ' (Under Maintenance)' : machine.disabled ? ' (Disabled)' : ''}
                                    </option>
                                ))}
                            </select>
                        </AdminField>
                    )}

                    {page === 1 && machineListState === 'loading' && (
                        <p className="admin-form__text" role="status">Loading machines…</p>
                    )}
                    {page === 1 && machineListState === 'error' && (
                        <div>
                            <p className="admin-form__text" role="alert">Could not load machines.</p>
                            <button type="button" className="admin-form__submit" onClick={retryMachines}>Retry loading machines</button>
                        </div>
                    )}
                    {page === 1 && machineListState === 'ready' && machineOptions.length === 0 && (
                        <p className="admin-form__text" role="status">No machines to choose from.</p>
                    )}
                    {page > 1 && !schema && (
                        schemaError ? (
                            <div>
                                <p className="admin-form__text" role="alert">Could not load materials for this machine.</p>
                                <button type="button" className="admin-form__submit" onClick={retrySchema}>Retry loading materials</button>
                            </div>
                        ) : (
                            <p className="admin-form__text" role="status">Loading materials…</p>
                        )
                    )}
                    {page === 2 && schema && (
                        <div className="usage-card__materials">
                            <ResourceUsageForm slots={schema.resource_slots} values={slotValues} setSlots={updateSlot} />
                        </div>
                    )}

                    {page === 3 && (
                        <div className="usage-card__duration">
                            <label htmlFor="hours">Usage Duration</label>
                            <div className="usage-card__time">
                                <input
                                    id="hours"
                                    type="number"
                                    inputMode="numeric"
                                    step="1"
                                    min="0"
                                    aria-label="Hours"
                                    value={Number.isNaN(formData.hours) ? '' : formData.hours}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, hours: e.target.valueAsNumber }))}
                                />
                                <span>hr</span>
                                <input
                                    id="minutes"
                                    type="number"
                                    inputMode="numeric"
                                    step="1"
                                    min="0"
                                    aria-label="Minutes"
                                    value={Number.isNaN(formData.minutes) ? '' : formData.minutes}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, minutes: e.target.valueAsNumber }))}
                                />
                                <span>min</span>
                            </div>
                        </div>
                    )}

                    {page === 4 && (
                        <>
                            <AdminCheck
                                id="policy"
                                label={<>Do you agree to the Machine Usage Policy?<span className="usage-card__required" aria-hidden="true">*</span></>}
                                checked={formData.policy}
                                onChange={(checked) => setFormData((prev) => ({ ...prev, policy: checked }))}
                            />
                            <AdminCheck
                                id="reprint"
                                label="Is this a reprint?"
                                checked={formData.reprint}
                                onChange={(checked) => setFormData((prev) => ({ ...prev, reprint: checked }))}
                            />
                            {formData.reprint && schema && (
                                <p className="reprint-note">
                                    {schema.free_reprint_limit == null
                                        ? "This machine type does not offer free reprints."
                                        : `One reprint may be free on Forge material, up to ${Number(schema.free_reprint_limit).toFixed(2)}${schema.free_reprint_units ?? ""} and within ${Number(schema.free_reprint_tolerance ?? 0).toFixed(2)}${schema.free_reprint_units ?? ""} of the failed print's size.`}
                                </p>
                            )}
                        </>
                    )}
                </div>

                <p id="status-text" className={`usage-card__status usage-card__status--${status.type || "none"}`} role="status">
                    {status.text}
                </p>

                <div className="usage-card__nav">
                    <button
                        type="button"
                        className="admin-form__submit"
                        onClick={() => { clearStatus(); setPage(page - 1); }}
                        disabled={page === 1}
                    >
                        Back
                    </button>
                    {page !== LAST_PAGE ? (
                        <button key="next" type="button" className="admin-form__submit" onClick={() => handlePageChange(page + 1)}
                            disabled={page === 1 ? machineListState !== 'ready' || machineOptions.length === 0 : !schema}>
                            Next
                        </button>
                    ) : (
                        <button key="submit" type="submit" className="admin-form__submit" disabled={submitting || !schema}>
                            {submitting ? 'Submitting…' : confirmCharge ? 'Submit Paid Print' : 'Submit'}
                        </button>
                    )}
                </div>
            </form>
        </div>
    );
};


interface MachineSchemaResponse {
    name?: string;
    manual_hourly?: boolean;
    manual_materials?: boolean;
    hourly_rate?: string | number;
    hourly_occupied?: boolean;
    hourly_session_id?: string | null;
    resource_slots: ResourceSlotSchema[];
    free_reprint_limit?: string | number | null;
    free_reprint_units?: string;
    free_reprint_tolerance?: string | number;
}

interface ResourceSlotSchema {
    resource_slot_id: string;
    display_name: string;
    valid_resources: Resource[];
    allow_own_material: boolean;
    allow_empty: boolean;
}

interface ResourceSlotElement {
    slot_id: string;
    resource_id?: string;
    name: string;
    amount: number;
    own?: boolean;
    cost: number;
}

interface ResourceUsageFormProps {
    slots: ResourceSlotSchema[];
    values: ResourceSlotElement[];
    setSlots: (updatedSlot: ResourceSlotElement) => void;
}

const ResourceUsageForm: React.FC<ResourceUsageFormProps> = ({ slots, values, setSlots }) => (
    <>
        {slots.map((slot, index) => (
            <ResourceSlot
                key={slot.resource_slot_id + index}
                slot={slot}
                value={values.find((v) => v.slot_id === slot.resource_slot_id) ?? blankSlot(slot.resource_slot_id)}
                setSlotValue={setSlots}
                showHeading={slots.length > 1}
            />
        ))}
        {slots.length === 0 && <p className="admin-form__text">This machine doesn't use any material.</p>}
    </>
);

interface ResourceSlotProps {
    slot: ResourceSlotSchema;
    value: ResourceSlotElement;
    setSlotValue: (slotValue: ResourceSlotElement) => void;
    showHeading?: boolean;
}

// Everything lives in the parent form, so nothing is lost when this page is hidden and shown again
const ResourceSlot: React.FC<ResourceSlotProps> = ({ slot, value, setSlotValue, showHeading }) => {
    const validResources = slot.valid_resources;

    const materialOptions = useMemo(() => [...new Set(validResources.map(r => r.name))], [validResources]);

    const matchingResource = (name: string) =>
        validResources.find(r => r.name === name) ?? null;

    const handleChange = (event: ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
        const { name, value: raw, type } = event.target;
        const newValue = type === "checkbox" ? (event.target as HTMLInputElement).checked : raw;

        const updated: ResourceSlotElement = { ...value, [name]: newValue };
        const resource = matchingResource(updated.name);
        const unitCost = parseFloat(String(resource?.cost ?? "0"));
        const amount = Number(updated.amount);
        updated.resource_id = resource?.id;
        updated.cost = updated.own || Number.isNaN(amount) ? 0 : amount * unitCost;
        setSlotValue(updated);
    };

    const cost = value.cost ?? 0;
    const selectedDetails = value;
    const selected = matchingResource(selectedDetails.name);
    const idBase = `slot-${slot.resource_slot_id}`;

    return (
        <section className="usage-card__slot" aria-label={slot.display_name}>
            {showHeading && <AdminFormHeading>{slot.display_name}</AdminFormHeading>}
            <AdminField label="Material Quantity" htmlFor={`${idBase}-amount`}>
                <input
                    id={`${idBase}-amount`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    name="amount"
                    value={selectedDetails.amount}
                    onChange={handleChange}
                    placeholder={selected?.units ? `Amount in ${selected.units}` : undefined}
                />
            </AdminField>
            <AdminField label="Material" htmlFor={`${idBase}-material`}>
                <select id={`${idBase}-material`} name="name" value={selectedDetails.name} onChange={handleChange}>
                    <option value="_">Select a material</option>
                    {materialOptions.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
            </AdminField>
            <img className="admin-form__divider usage-card__slot-divider" src={dividerLine} alt="" aria-hidden="true" />
            <AdminField label="Estimated Cost" htmlFor={`${idBase}-cost`}>
                <output id={`${idBase}-cost`} className="usage-card__cost">{"$" + cost.toFixed(2)}</output>
            </AdminField>
            {(slot.allow_own_material || selectedDetails.own) && <div className="admin-form__check">
                <input id={`${idBase}-own`} type="checkbox" name="own" checked={!!selectedDetails.own} onChange={handleChange} />
                <label htmlFor={`${idBase}-own`}>Are you using your own material?</label>
            </div>}
        </section>
    );
};
