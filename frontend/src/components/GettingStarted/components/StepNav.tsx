import React from 'react';
import { STEPS } from '../content';

/**
 * The rail of numbered steps under the hero.
 *
 * The frame draws these as flat labels, but they index the five sections
 * below, so each is a link to its section rather than inert text.
 */
const StepNav: React.FC = () => (
    <nav className="gs-steps" aria-label="Getting started steps">
        <ol className="gs-steps__list">
            {STEPS.map((step, index) => (
                <li className="gs-steps__item" key={step.id}>
                    <a className="gs-steps__link" href={`#${step.id}`}>
                        <span className="gs-steps__number" aria-hidden="true">{index + 1}</span>
                        <span className="gs-steps__label">{step.label}</span>
                    </a>
                </li>
            ))}
        </ol>
    </nav>
);

export default StepNav;
