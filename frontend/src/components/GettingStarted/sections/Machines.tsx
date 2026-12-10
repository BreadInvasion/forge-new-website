import React from 'react';
import StepSection from '../components/StepSection';
import { MACHINES } from '../content';

const Machines: React.FC = () => (
    <StepSection
        id="machines"
        step={3}
        tone="white"
        rulerColor="var(--color-red)"
        title="Pick a Machine"
        subtitle={"Find the right tool for your project. Not sure? Ask a volunteer — we're always on-site to help."}
    >
        <ul className="gs-cards gs-cards--machines">
            {MACHINES.map((machine) => (
                <li className="gs-machine" key={machine.name}>
                    <p className="gs-machine__tag">{machine.tag}</p>
                    <h3 className="gs-machine__name">{machine.name}</h3>
                    <p className="gs-machine__desc">{machine.description}</p>

                    <p className="gs-machine__best-label">BEST FOR</p>
                    <ul className="gs-machine__chips">
                        {machine.bestFor.map((item) => (
                            <li className="gs-chip" key={item}>{item}</li>
                        ))}
                    </ul>
                </li>
            ))}
        </ul>
    </StepSection>
);

export default Machines;
