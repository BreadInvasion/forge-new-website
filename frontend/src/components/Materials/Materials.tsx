import React from 'react';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import PageRuler from '../shared/PageRuler';
import MaterialPrices from '../shared/MaterialPrices';
import AlertPanel from './components/AlertPanel';
import RulePanel from './components/RulePanel';
import { HERO, PRICING_LEAD, SECTIONS } from './content';

import './styles/Materials.scss';

const rightRuler = (color: string, zIndex = 1) => (
    <PageRuler src={rulerMask} side="right" color={color} zIndex={zIndex} />
);

export default function Materials() {
    return (
        <div className="mat-page">
            <section className="mat-hero">
                {rightRuler('var(--color-white)')}
                <div className="mat-hero__inner">
                    <h1 className="mat-hero__title">{HERO.title}</h1>
                    <p className="mat-hero__subtitle">{HERO.subtitle}</p>
                </div>
            </section>

            <section className="mat-section mat-section--white" aria-labelledby="pricing-title">
                {rightRuler('var(--color-red)')}
                <div className="mat-section__inner">
                    <div className="mat-prices">
                        <h2
                            className="mat-section__title mat-section__title--accent"
                            id="pricing-title"
                        >
                            Material Pricing
                        </h2>
                        <p className="mat-section__lead">
                            {PRICING_LEAD.before}
                            <a className="mat-inline-link" href="#fdm">{PRICING_LEAD.emphasis}</a>
                        </p>
                        <MaterialPrices />
                    </div>
                </div>
            </section>

            {SECTIONS.map((section) => (
                <section
                    key={section.id}
                    id={section.id}
                    className={`mat-section mat-section--${section.tone}`}
                    aria-labelledby={`${section.id}-title`}
                >
                    {rightRuler(section.rulerColor)}

                    <div
                        className={
                            section.alert
                                ? 'mat-section__inner mat-section__inner--aside'
                                : 'mat-section__inner'
                        }
                    >
                        <header className="mat-section__header">
                            {section.eyebrow && (
                                <p className="mat-section__eyebrow">{section.eyebrow}</p>
                            )}
                            <h2 className="mat-section__title" id={`${section.id}-title`}>
                                {section.title}
                            </h2>
                            <p className="mat-section__subtitle">{section.subtitle}</p>
                        </header>

                        {section.alert ? (
                            <AlertPanel alert={section.alert} />
                        ) : (
                            <div className="mat-panels">
                                {section.panels?.map((panel) => (
                                    <RulePanel key={`${panel.badge} ${panel.caption}`} panel={panel} />
                                ))}
                            </div>
                        )}
                    </div>
                </section>
            ))}
        </div>
    );
}
