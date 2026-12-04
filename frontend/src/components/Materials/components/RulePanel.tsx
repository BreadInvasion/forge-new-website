import React from 'react';
import iconAllowed from 'src/assets/img/icon-allowed.svg?url';
import iconBanned from 'src/assets/img/icon-banned.svg?url';
import type { RulePanelDef } from '../content';

const ICONS: Record<RulePanelDef['tone'], string> = {
    banned: iconBanned,
    allowed: iconAllowed,
};

const RulePanel: React.FC<{ panel: RulePanelDef }> = ({ panel }) => (
    <section className={`mat-panel mat-panel--${panel.tone}`}>
        <header className="mat-panel__head">
            <p className="mat-panel__badge">{panel.badge}</p>
            <p className="mat-panel__caption">{panel.caption}</p>
        </header>
        <ul className="mat-panel__items">
            {panel.items.map((item) => (
                <li className="mat-panel__item" key={item}>
                    <img
                        className="mat-panel__mark"
                        src={ICONS[panel.tone]}
                        alt=""
                        aria-hidden="true"
                    />
                    {item}
                </li>
            ))}
        </ul>
    </section>
);

export default RulePanel;
