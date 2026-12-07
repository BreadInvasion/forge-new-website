import React from 'react';
import { Link } from 'react-router-dom';
import MaterialPrices from '../../shared/MaterialPrices';
import StepSection from '../components/StepSection';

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
            <Link className="gs-button gs-button--section" to={BANNED_FILAMENTS_PATH}>
                Banned Filaments
            </Link>
        }
    >
        <MaterialPrices className="gs-pricing" />
    </StepSection>
);

export default Materials;
