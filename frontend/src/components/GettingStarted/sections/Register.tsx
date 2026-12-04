import React from 'react';
import { Link } from 'react-router-dom';
import StepSection from '../components/StepSection';
import { DISCORD_INVITE, REGISTER_BENEFITS, REGISTER_LEAD } from '../content';

const Register: React.FC = () => (
    <StepSection
        id="register"
        step={5}
        tone="white"
        rulerColor="var(--color-red)"
        layout="split"
        title="Register for a Forge Account"
        subtitle={REGISTER_LEAD}
    >
        <div className="gs-cards gs-cards--register">
            <section className="gs-panel gs-panel--register" aria-labelledby="register-card">
                <header className="gs-panel__head">
                    <h3 className="gs-panel__title gs-panel__title--sm" id="register-card">Register!</h3>
                </header>

                <div className="gs-panel__body gs-register">
                    <p className="gs-register__lead">
                        Sign up with your <strong>RCSID</strong> and <strong>RIN</strong> so
                        volunteers can check you in at any machine the moment you walk in.
                    </p>

                    <ul className="gs-register__benefits">
                        {REGISTER_BENEFITS.map((benefit) => (
                            <li className="gs-register__benefit" key={benefit}>
                                <span className="gs-register__check" aria-hidden="true">✓</span>
                                {benefit}
                            </li>
                        ))}
                    </ul>

                    <div className="gs-register__actions">
                        <Link className="gs-register__cta" to="/register">
                            Create an Account
                        </Link>
                        <a
                            className="gs-register__cta gs-register__cta--discord"
                            href={DISCORD_INVITE}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            Join our Discord
                        </a>
                    </div>
                </div>
            </section>
        </div>
    </StepSection>
);

export default Register;
