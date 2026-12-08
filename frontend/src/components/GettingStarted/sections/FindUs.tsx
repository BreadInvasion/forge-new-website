import React from 'react';
import { Link } from 'react-router-dom';
import locPin from 'src/assets/img/loc-pin.svg?url';
import StepSection from '../components/StepSection';
import { FIND_US_SUBTITLE, HOURS_ROWS, LOCATION } from '../../shared/forgeLocation';

const FindUs: React.FC = () => (
    <StepSection
        id="find-us"
        step={4}
        tone="light"
        rulerColor="var(--color-navy-mid)"
        title="Where to Find Us"
        subtitle={FIND_US_SUBTITLE}
    >
        <div className="gs-cards gs-cards--find">
            <section className="gs-panel gs-panel--hours" aria-labelledby="find-us-hours">
                <header className="gs-panel__head">
                    <h3 className="gs-panel__title" id="find-us-hours">Hours</h3>
                </header>
                <dl className="gs-panel__body gs-hours">
                    {HOURS_ROWS.map((row) => (
                        <div className="gs-hours__row" key={row.day}>
                            <dt className="gs-hours__day">{row.day}</dt>
                            <dd className="gs-hours__value">
                                {row.href
                                    ? <Link className="gs-hours__link" to={row.href}>{row.value}</Link>
                                    : row.value}
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>

            <section className="gs-panel" aria-labelledby="find-us-location">
                <header className="gs-panel__head">
                    <h3 className="gs-panel__title" id="find-us-location">Location</h3>
                    <img className="gs-panel__pin" src={locPin} alt="" aria-hidden="true" />
                </header>
                <div className="gs-panel__body">
                    <p className="gs-location">
                        {LOCATION.before}
                        <strong>{LOCATION.building}</strong>
                        {LOCATION.between}
                        <strong>{LOCATION.room}</strong>
                    </p>
                </div>
            </section>
        </div>
    </StepSection>
);

export default FindUs;
