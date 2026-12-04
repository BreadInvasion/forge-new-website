import React from 'react';
import { Link } from 'react-router-dom';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import locPin from 'src/assets/img/loc-pin.svg?url';
import forgePhoto from 'src/assets/img/forge-member.webp';
import PageRuler from '../shared/PageRuler';
import { FIND_US_SUBTITLE, HOURS_ROWS, LOCATION } from '../shared/forgeLocation';
import { BANNER, PHOTO_ALT, WHO_WE_ARE } from './content';

import './styles/About.scss';

const leftRuler = (color: string, zIndex = 1) => (
    <PageRuler src={rulerMask} side="left" color={color} zIndex={zIndex} />
);

export default function About() {
    return (
        <div className="about-page">
            <section className="about-banner">
                {leftRuler('var(--color-white)', 2)}
                <div className="about-banner__inner">
                    <h1 className="about-banner__years">{BANNER.years}</h1>
                    <p className="about-banner__actions">
                        {BANNER.actions.map((action, step) => (
                            <span
                                className="about-banner__action"
                                key={action}
                                style={{ paddingLeft: `${step * 1.2}em` }}
                            >
                                {action}
                            </span>
                        ))}
                    </p>
                </div>
            </section>

            <section className="about-main">
                {leftRuler('var(--color-navy-mid)')}
                <div className="about-main__inner">
                    <div className="about-col">
                        <div className="about-who">
                            <h2 className="about-who__title">{WHO_WE_ARE.title}</h2>
                            {WHO_WE_ARE.paragraphs.map((text) => (
                                <p className="about-who__text" key={text.slice(0, 32)}>
                                    {text}
                                </p>
                            ))}
                        </div>

                        <div className="about-find">
                            <h2 className="about-find__title">Where to Find Us</h2>
                            <p className="about-find__subtitle">{FIND_US_SUBTITLE}</p>

                            <div className="about-cards">
                                <section className="about-card" aria-labelledby="about-hours">
                                    <header className="about-card__head">
                                        <h3 className="about-card__title" id="about-hours">
                                            Hours
                                        </h3>
                                    </header>
                                    <dl className="about-card__body about-hours">
                                        {HOURS_ROWS.map((row) => (
                                            <div className="about-hours__row" key={row.day}>
                                                <dt className="about-hours__day">{row.day}</dt>
                                                <dd className="about-hours__value">
                                                    {row.href ? (
                                                        <Link
                                                            className="about-hours__link"
                                                            to={row.href}
                                                        >
                                                            {row.value}
                                                        </Link>
                                                    ) : (
                                                        row.value
                                                    )}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                </section>

                                <section
                                    className="about-card about-card--location"
                                    aria-labelledby="about-location"
                                >
                                    <header className="about-card__head">
                                        <h3 className="about-card__title" id="about-location">
                                            Location
                                        </h3>
                                        <img
                                            className="about-card__pin"
                                            src={locPin}
                                            alt=""
                                            aria-hidden="true"
                                        />
                                    </header>
                                    <div className="about-card__body">
                                        <p className="about-location">
                                            {LOCATION.before}
                                            <strong>{LOCATION.building}</strong>
                                            {LOCATION.between}
                                            <strong>{LOCATION.room}</strong>
                                        </p>
                                    </div>
                                </section>
                            </div>
                        </div>
                    </div>

                    <div className="about-photo">
                        <img className="about-photo__img" src={forgePhoto} alt={PHOTO_ALT} />
                    </div>
                </div>
            </section>
        </div>
    );
}
