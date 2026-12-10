import React from 'react';
import * as Popover from '@radix-ui/react-popover';
import { MixerHorizontalIcon, Cross2Icon } from '@radix-ui/react-icons';

export interface FilterGroupDef {
    name: string;
    value: string[];
}

interface FilterProps {
    filters: FilterGroupDef[];
    activeFilters: string[];
    toggleFilter: (value: string) => void;
}

const Filter: React.FC<FilterProps> = ({ filters, activeFilters, toggleFilter }) => (
    <Popover.Root>
        <Popover.Trigger asChild>
            <button
                type="button"
                className="status-tool"
                title="Filter machines"
                aria-label="Filter machines"
            >
                <MixerHorizontalIcon />
            </button>
        </Popover.Trigger>
        <Popover.Portal>
            <Popover.Content className="status-filter-popover" sideOffset={8} collisionPadding={12}>
                <div className="status-filter-popover__body">
                    {filters.map((group) => (
                        <div className="status-filter-popover__section" key={group.name}>
                            <h3 className="status-filter-popover__title">{group.name}</h3>
                            <div className="status-filter-popover__group">
                                {group.value.length === 0 ? (
                                    <p className="status-filter-popover__empty">None available.</p>
                                ) : (
                                    group.value.map((value) => (
                                        <button
                                            type="button"
                                            key={value}
                                            className="status-filter-chip"
                                            aria-pressed={activeFilters.includes(value)}
                                            onClick={() => toggleFilter(value)}
                                        >
                                            {value}
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>
                    ))}
                </div>
                <Popover.Close
                    className="status-filter-popover__close"
                    aria-label="Close filter menu"
                >
                    <Cross2Icon />
                </Popover.Close>
                <Popover.Arrow className="status-filter-popover__arrow" />
            </Popover.Content>
        </Popover.Portal>
    </Popover.Root>
);

export default Filter;
