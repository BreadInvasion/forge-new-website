import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil1Icon, ExclamationTriangleIcon, EraserIcon } from '@radix-ui/react-icons';
import { UserPermission } from '../../../enums';
import useAuth from '../../Auth/useAuth';
import Filter, { type FilterGroupDef } from './Filter';

interface ToolbarProps {
    highlightFailed: boolean;
    setHighlightFailed: (value: boolean) => void;
    filters: FilterGroupDef[];
    activeFilters: string[];
    toggleFilter: (value: string) => void;
}

/**
 * The rail of circular tools down the left of the Figma frame. Each one is
 * gated on the same permission it was before the redesign.
 */
const Toolbar: React.FC<ToolbarProps> = ({
    highlightFailed,
    setHighlightFailed,
    filters,
    activeFilters,
    toggleFilter,
}) => {
    const { hasPermission } = useAuth();
    const navigate = useNavigate();

    return (
        <div className="status-toolbar" role="toolbar" aria-label="Machine tools">
            {hasPermission(UserPermission.CAN_EDIT_MACHINES) && (
                <button
                    type="button"
                    className="status-tool"
                    title="Edit machines"
                    aria-label="Edit machines"
                    onClick={() => navigate('/admin/machines')}
                >
                    <Pencil1Icon />
                </button>
            )}
            {hasPermission(UserPermission.CAN_CLEAR_MACHINES) && (
                <button
                    type="button"
                    className="status-tool"
                    title="Clear machines"
                    aria-label="Clear machines"
                    aria-pressed={highlightFailed}
                    data-state={highlightFailed ? 'on' : 'off'}
                    onClick={() => setHighlightFailed(!highlightFailed)}
                >
                    <EraserIcon />
                </button>
            )}
            {hasPermission(UserPermission.CAN_FAIL_MACHINES) && (
                <button
                    type="button"
                    className="status-tool"
                    title="Failure form"
                    aria-label="Failure form"
                    onClick={() => navigate('/myforge/fail')}
                >
                    <ExclamationTriangleIcon />
                </button>
            )}
            <Filter filters={filters} activeFilters={activeFilters} toggleFilter={toggleFilter} />
        </div>
    );
};

export default Toolbar;
