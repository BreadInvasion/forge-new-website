import React, { createContext, useContext, useMemo, useState } from 'react';
import type { MachineProps } from './MachineCard';

interface SelectedMachineContextProps {
    selectedMachine: MachineProps | null;
    setSelectedMachine: React.Dispatch<React.SetStateAction<MachineProps | null>>;
}

const SelectedMachineContext = createContext<SelectedMachineContextProps | undefined>(undefined);

export const SelectedMachineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [selectedMachine, setSelectedMachine] = useState<MachineProps | null>(null);
    const value = useMemo(() => ({ selectedMachine, setSelectedMachine }), [selectedMachine]);

    return (
        <SelectedMachineContext.Provider value={value}>{children}</SelectedMachineContext.Provider>
    );
};

export const useSelectedMachine = () => {
    const context = useContext(SelectedMachineContext);
    if (!context) {
        throw new Error('useSelectedMachine must be used within a SelectedMachineProvider');
    }
    return context;
};
