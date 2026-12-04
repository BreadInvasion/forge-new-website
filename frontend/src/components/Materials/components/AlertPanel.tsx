import React from 'react';
import type { AlertDef } from '../content';

const AlertPanel: React.FC<{ alert: AlertDef }> = ({ alert }) => (
    <aside className="mat-alert">
        <span className="mat-alert__icon" aria-hidden="true">!</span>
        <div className="mat-alert__body">
            <h3 className="mat-alert__title">{alert.title}</h3>
            <p className="mat-alert__text">{alert.body}</p>
        </div>
    </aside>
);

export default AlertPanel;
