import React from 'react';
import StepSection from '../components/StepSection';
import { FILE_TYPES } from '../content';

const FileTypes: React.FC = () => (
    <StepSection
        id="file-types"
        step={1}
        tone="white"
        rulerColor="var(--color-red)"
        title="What file type do you need?"
        subtitle={"Prepare your files before you visit. Different machines need different formats — check below so you're ready to go."}
    >
        <ul className="gs-cards gs-cards--files">
            {FILE_TYPES.map((file) => (
                <li className="gs-file" key={file.extension}>
                    <p className="gs-file__ext">
                        <span className="gs-file__dot" aria-hidden="true">.</span>
                        {file.extension}
                    </p>
                    <div className="gs-file__body">
                        <p className="gs-file__machines">{file.machines}</p>
                        <p className="gs-file__desc">{file.description}</p>
                    </div>
                </li>
            ))}
        </ul>
    </StepSection>
);

export default FileTypes;
