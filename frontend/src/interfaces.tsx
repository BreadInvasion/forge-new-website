// src/interfaces.ts
import { UserPermission } from "./enums";

export interface User {
    id: string;
    is_rpi_staff: boolean;
    RCSID: string;
    RIN: string;
    first_name: string;
    last_name: string;
    major?: string;
    gender_identity: string;
    pronouns: string;
    permissions: UserPermission[];
    display_role: string;
    is_graduating: boolean;
    checked_graduating: string | null;
    is_email_verified: boolean;
    semester_balance: string;
};

export const defaultUser: User = {
    id: '',
    is_rpi_staff: false,
    RCSID: '',
    RIN: '',
    first_name: '',
    last_name: '',
    major: '',
    gender_identity: "notdisclosed",
    pronouns: '',
    permissions: [],
    display_role: '',
    is_graduating: false,
    checked_graduating: null,
    is_email_verified: false,
    semester_balance: '',
};

export interface UserCharge {
    RIN: string;
    first_name: string;
    last_name: string;
    semester_balance: string | number;
    is_graduating: boolean;
}

export interface Machine {
    id: string;
    name: string;
    group: string;
    group_id: string;
    type: string;
    type_id: string;
    in_use: boolean;
    usage_start?: Date;
    usage_duration?: number;
    user?: string;
    failed?: boolean;
    failed_at?: Date;
    maintenance_mode: boolean;
    disabled: boolean;
    // How much material a free reprint on this machine may use, in the
    // machine's own units. null means it offers no free reprint. Optional
    // because several screens build a Machine from their own endpoint's
    // narrower shape, which has no reason to carry it.
    free_reprint_limit?: string | number | null;
};

export const emptyMachine: Machine = {
    id: '_',
    name: '',
    group_id: '',
    type_id: '',
    in_use: false,
    usage_start: undefined,
    usage_duration: undefined,
    user: undefined,
    failed: false,
    failed_at: undefined,
    maintenance_mode: false,
    disabled: false,
    free_reprint_limit: null,
};

export interface MachineType {
    id: string;
    name: string;
    resource_slots: number;
    count: number;
    cost_per_hour: number;
    resource_slot_ids: string[];
    resource_types: string[];
    // Units of the materials this type takes, so a free reprint limit set on
    // one of its machines can be labelled with the unit it is read in.
    resource_units: string[];
};

export interface MachineGroup {
    id: string;
    name: string;
    machines: string[];
};

export interface MachineUsage {
    semester: string
    time_started: Date
    duration: number
    machine_name: string
    cost: number
    is_reprint?: boolean | string
};

export interface Resource {
    id: string;
    name: string;
    units: string;
    cost: number;
};

// MachineStatus block
export interface MachineStatus{
    id: string;
    group_id: string;
    type_id: string;
    name: string;
    in_use: boolean;
    usage_start: Date;
    usage_duration: number;
    user_id: string;
    maintenance_mode: boolean;
    disabled: boolean;
    failed: boolean;
    failed_at: Date;
}

export interface MachineStatusGroup{
    name: string;
    machines: MachineStatus[];
}

export interface AllMachinesStatusResponse{
    groups: MachineStatusGroup[];
    loners: MachineStatus[];
}

export interface Semester {
    id: string;
    semester_type: number | string;
    calendar_year: number;
}

export interface Role {
    id: string;
    name: string;
    permissions: UserPermission[];
    inverse_permissions: UserPermission[];
    display_role: boolean;
    priority: number;
}

export interface ResourceSlot {
    id: string;
    name: string;
    db_name: string; // this NEEDS to be changed
    display_name: string;
    valid_resource_ids: string[];
    allow_own_material: boolean;
    allow_empty: boolean;
};