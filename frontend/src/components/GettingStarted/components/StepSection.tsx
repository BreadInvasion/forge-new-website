import React from 'react';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import PageRuler from '../../shared/PageRuler';

export interface StepSectionProps {
    /** Anchor id; the step rail links here. */
    id: string;
    step: number;
    title: string;
    subtitle: React.ReactNode;
    /** The frame alternates white and #eef2f8 bands down the page. */
    tone: 'white' | 'light';
    /** The frame also alternates the ruler colour, red then navy. */
    rulerColor: string;
    /** Puts the children beside the heading instead of under it (step 5). */
    layout?: 'stack' | 'split';
    /** Sits opposite the heading, e.g. step 2's "Banned Filaments" button. */
    action?: React.ReactNode;
    children: React.ReactNode;
}

const StepSection: React.FC<StepSectionProps> = ({
    id,
    step,
    title,
    subtitle,
    tone,
    rulerColor,
    layout = 'stack',
    action,
    children,
}) => (
    <section
        id={id}
        className={`gs-section gs-section--${tone}`}
        aria-labelledby={`${id}-title`}
    >
        <PageRuler src={rulerMask} color={rulerColor} zIndex={2} />

        <div className={`gs-section__inner gs-section__inner--${layout}`}>
            <header className={action ? 'gs-section__header gs-section__header--with-action' : 'gs-section__header'}>
                <div className="gs-section__heading">
                    <p className="gs-section__step">STEP {step}</p>
                    <h2 className="gs-section__title" id={`${id}-title`}>{title}</h2>
                    <p className="gs-section__subtitle">{subtitle}</p>
                </div>
                {action}
            </header>

            {children}
        </div>
    </section>
);

export default StepSection;
