import React from 'react';
import { UserPermission } from 'src/enums';
import useAuth from '../Auth/useAuth';
import './CurrentRole.scss';

export default function CurrentRole() {
    const { user, hasPermission } = useAuth();
    const role = user.display_role?.trim() || (hasPermission(UserPermission.IS_SUPERUSER) ? 'Super Admin' : '');

    return role ? <p className="current-role">Role <span>{role}</span></p> : null;
}
