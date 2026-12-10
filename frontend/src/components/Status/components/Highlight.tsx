import React from 'react';
import MachineCard from '../MachineCard';
import { useSelectedMachine } from '../SelectedMachineContext';
import StatusPanel from './StatusPanel';

/** The "Selected Machine" panel: whichever card the viewer last clicked. */
const Highlight: React.FC = () => {
    const { selectedMachine } = useSelectedMachine();

    return (
        <StatusPanel title="Selected Machine">
            {selectedMachine ? (
                <MachineCard machine={selectedMachine} showProgress />
            ) : (
                <p className="status-panel__empty">Select a machine to see its details.</p>
            )}
        </StatusPanel>
    );
};

export default Highlight;
