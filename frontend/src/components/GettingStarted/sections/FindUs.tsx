import React from 'react';
import { Link } from 'react-router-dom';
import locPin from 'src/assets/img/loc-pin.svg?url';
import StepSection from '../components/StepSection';
import { HOURS_ROWS } from '../content';

const FindUs: React.FC = () => (
    <StepSection
        id="find-us"
        step={4}
        tone="light"
        rulerColor="var(--color-navy-mid)"
        title="Where to Find Us"
        subtitle={"We're on campus and easy to find. Look for the makerspace signs on the second floor of the DCC."}
    >
        <div className="gs-cards gs-cards--find">
            <section className="gs-panel" aria-labelledby="find-us-hours">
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
                        We are located in the basement of the{' '}
                        <strong>Center of Industrial Innovation</strong> building in{' '}
                        <strong>room CII2037A</strong>
                    </p>
                </div>
            </section>
        </div>
    </StepSection>
);

export default FindUs;
