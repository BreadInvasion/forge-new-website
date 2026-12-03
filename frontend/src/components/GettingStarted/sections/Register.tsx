import React from 'react';
import { Link } from 'react-router-dom';
import StepSection from '../components/StepSection';
import { REGISTER_BENEFITS } from '../content';

const Register: React.FC = () => (
    <StepSection
        id="register"
        step={5}
        tone="white"
        rulerColor="var(--color-red)"
        layout="split"
        title="Register"
        // The frame repeats step 3's subtitle here, which reads as a copy-paste
        // slip rather than the intended copy. Left as drawn.
        subtitle={"Find the right tool for your project. Not sure? Ask a volunteer — we're always on-site to help."}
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

                    <Link className="gs-register__cta" to="/register">Create an Account</Link>
                </div>
            </section>
        </div>
    </StepSection>
);

export default Register;
