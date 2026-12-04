import React from 'react';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import warningIcon from 'src/assets/img/icon-warning-triangle.svg?url';
import PageRuler from '../shared/PageRuler';
import { COLUMNS, HERO } from './content';

import './styles/Etiquette.scss';

const leftRuler = (color: string) => (
    <PageRuler src={rulerMask} side="left" color={color} zIndex={1} />
);

export default function Etiquette() {
    return (
        <div className="etq-page">
            <section className="etq-hero">
                {leftRuler('var(--color-white)')}
                <div className="etq-hero__inner">
                    <h1 className="etq-hero__title">{HERO.title}</h1>
                    <p className="etq-hero__subtitle">{HERO.subtitle}</p>
                </div>
            </section>

            <section className="etq-section">
                {leftRuler('var(--color-red)')}
                <div className="etq-section__inner">
                    {COLUMNS.map((column) => (
                        <div className="etq-column" key={column.id}>
                            <h2 className="etq-column__heading" id={`${column.id}-heading`}>
                                {column.heading}
                            </h2>
                            <ul className="etq-items" aria-labelledby={`${column.id}-heading`}>
                                {column.items.map((item) => (
                                    <li className="etq-item" key={item.title}>
                                        <div className="etq-item__head">
                                            {column.tone === 'do' ? (
                                                <span className="etq-item__dot" aria-hidden="true" />
                                            ) : (
                                                <img
                                                    className="etq-item__warning"
                                                    src={warningIcon}
                                                    alt=""
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <h3 className="etq-item__title">{item.title}</h3>
                                        </div>
                                        <p className="etq-item__body">{item.body}</p>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}
