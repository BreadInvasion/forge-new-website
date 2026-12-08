import React, { useId, useState } from 'react';
import * as Accordion from '@radix-ui/react-accordion';
import { ChevronDownIcon } from '@radix-ui/react-icons';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import PageRuler from '../shared/PageRuler';
import { HERO, SECTIONS, TRAINING_TITLE, TRAININGS, type TrainingDef } from './content';

import './styles/FAQ.scss';

const leftRuler = (color: string, zIndex = 1) => (
    <PageRuler src={rulerMask} side="left" color={color} zIndex={zIndex} />
);

const slug = (text: string) =>
    text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

// White and tinted bands alternate down the page, as on the Materials page,
// with the ruler taking the band's own colour.
const toneFor = (index: number) => (index % 2 === 0 ? 'white' : 'light');
const rulerFor = (index: number) =>
    index % 2 === 0 ? 'var(--color-red)' : 'var(--color-navy-mid)';

function TrainingSlide({ title, src }: TrainingDef) {
    const [showPreview, setShowPreview] = useState(false);
    const previewId = useId();

    return (
        <li className="faq-slide">
            <h3 className="faq-slide__title">{title}</h3>
            <a className="faq-slide__link" href={src.replace(/\/embed\?$/, '/edit')}>
                Open {title} in Google Slides
            </a>
            <div className="faq-slides__frame" data-open={showPreview}>
                <button
                    className="faq-slide__preview"
                    type="button"
                    aria-expanded={showPreview}
                    aria-controls={previewId}
                    onClick={() => setShowPreview((open) => !open)}
                >
                    {showPreview ? 'Hide' : 'Load'} {title} preview
                </button>
                <div className="faq-slide__embed" id={previewId} hidden={!showPreview}>
                    {showPreview && <iframe src={src} title={`${title} slides`} allowFullScreen />}
                </div>
            </div>
        </li>
    );
}

export default function FAQ() {
    return (
        <Accordion.Root className="faq-page" type="single" collapsible>
            <section className="faq-hero">
                {leftRuler('var(--color-white)', 2)}
                <div className="faq-hero__inner">
                    <h1 className="faq-hero__title">{HERO.title}</h1>
                    <p className="faq-hero__subtitle">{HERO.subtitle}</p>
                </div>
            </section>

            {SECTIONS.map((section, index) => (
                <section
                    className={`faq-section faq-section--${toneFor(index)}`}
                    key={section.title}
                    aria-labelledby={slug(section.title)}
                >
                    {leftRuler(rulerFor(index))}
                    <div className="faq-section__inner">
                        <h2 className="faq-section__title" id={slug(section.title)}>
                            {section.title}
                        </h2>
                        <div className="faq-accordion">
                            {section.items.map((item) => (
                                <Accordion.Item
                                    className="faq-item"
                                    key={item.title}
                                    value={`${slug(section.title)}/${slug(item.title)}`}
                                >
                                    <Accordion.Header className="faq-item__header">
                                        <Accordion.Trigger className="faq-item__trigger">
                                            <span className="faq-item__question">{item.title}</span>
                                            <ChevronDownIcon
                                                className="faq-item__chevron"
                                                aria-hidden
                                            />
                                        </Accordion.Trigger>
                                    </Accordion.Header>
                                    <Accordion.Content className="faq-item__panel">
                                        <div className="faq-item__answer">
                                            <p>{item.content}</p>
                                            {item.links && (
                                                <ul>
                                                    {item.links.map(({ label, href }) => (
                                                        <li key={href}><a href={href}>{label}</a></li>
                                                    ))}
                                                </ul>
                                            )}
                                            {item.note && <p>{item.note}</p>}
                                        </div>
                                    </Accordion.Content>
                                </Accordion.Item>
                            ))}
                        </div>
                    </div>
                </section>
            ))}

            <section
                className={`faq-section faq-section--${toneFor(SECTIONS.length)} faq-slides`}
                aria-labelledby="training-slides"
            >
                {leftRuler(rulerFor(SECTIONS.length))}
                <div className="faq-section__inner">
                    <h2 className="faq-section__title" id="training-slides">
                        {TRAINING_TITLE}
                    </h2>
                    <p className="faq-slides__note">
                        Use these slides to review the material. Complete hands-on training with a Forge volunteer before using equipment that requires it.
                    </p>
                    <ul className="faq-slides__grid">
                        {TRAININGS.map((deck) => (
                            <TrainingSlide key={deck.src} {...deck} />
                        ))}
                    </ul>
                </div>
            </section>
        </Accordion.Root>
    );
}
