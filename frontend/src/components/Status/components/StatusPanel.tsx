import React from 'react';

/** The navy gradient panel the Figma uses for both sidebar sections. */
const StatusPanel: React.FC<{ title: string; children: React.ReactNode }> = ({
    title,
    children,
}) => (
    <section className="status-panel" aria-label={title}>
        <h2 className="status-panel__title">{title}</h2>
        <div className="status-panel__body">{children}</div>
    </section>
);

export default StatusPanel;
