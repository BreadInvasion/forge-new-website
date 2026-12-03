import React from 'react';
import { Link } from 'react-router-dom';
import StepSection from '../components/StepSection';
import { MATERIALS } from '../content';

// The frame points at a "banned filaments page" that has no route of its own
// yet; the materials FAQ is the closest thing the router knows about.
const BANNED_FILAMENTS_PATH = '/faq/materials';

const Materials: React.FC = () => (
    <StepSection
        id="materials"
        step={2}
        tone="light"
        rulerColor="var(--color-navy-mid)"
        title="Materials & Pricing"
        subtitle={
            <>
                We stock everything you need. Pay only for what you use — priced per gram, mL,
                or inch depending on the material. Before you come to the space check out the{' '}
                <Link className="gs-inline-link" to={BANNED_FILAMENTS_PATH}>
                    banned filaments page.
                </Link>
            </>
        }
        action={
            <Link className="gs-button" to={BANNED_FILAMENTS_PATH}>
                Banned Filaments
            </Link>
        }
    >
        <ul className="gs-cards gs-cards--materials">
            {MATERIALS.map((group) => (
                <li className="gs-material" key={group.name}>
                    <h3 className="gs-material__name">{group.name}</h3>
                    <dl className="gs-material__rows">
                        {group.rows.map((row) => (
                            <div className="gs-material__row" key={row.name}>
                                <dt className="gs-material__label">{row.name}</dt>
                                <dd className="gs-material__price">
                                    <span className="gs-material__amount">{row.amount}</span>
                                    <span className="gs-material__unit">{row.unit}</span>
                                </dd>
                            </div>
                        ))}
                    </dl>
                </li>
            ))}
        </ul>
    </StepSection>
);

export default Materials;
