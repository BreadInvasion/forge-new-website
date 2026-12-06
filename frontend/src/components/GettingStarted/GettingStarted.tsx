import React, { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import useAuth from '../Auth/useAuth';
import PageRuler, { DEFAULT_RULER_REPEAT_HEIGHT } from '../shared/PageRuler';
import StepNav from './components/StepNav';
import FileTypes from './sections/FileTypes';
import Materials from './sections/Materials';
import Machines from './sections/Machines';
import FindUs from './sections/FindUs';
import Register from './sections/Register';

import './styles/GettingStarted.scss';

export default function GettingStarted() {
    const pageRef = useRef<HTMLDivElement>(null);
    const { isAuthenticated } = useAuth();
    const machineForm = '/myforge/create';

    useLayoutEffect(() => {
        const page = pageRef.current;
        if (!page) return;
        const bands = page.querySelectorAll<HTMLElement>('.gs-steps, .gs-section');
        const hero = page.querySelector<HTMLElement>('.gs-hero');
        const nav = page.querySelector<HTMLElement>('.gs-steps');
        const divider = page.querySelector<HTMLElement>('.gs-steps__divider');
        if (!hero || !nav || !divider) return;

        const alignDecorations = () => {
            // Offset each band's pattern so it continues across section boundaries.
            bands.forEach((band) => {
                band.style.setProperty('--pattern-y', `-${band.offsetTop}px`);
            });

            // The mask has five medium or long ticks per repeat, anchored to
            // document Y. Match PageRuler's rounded strip origin.
            const tickSpacing = DEFAULT_RULER_REPEAT_HEIGHT / 5;
            const navBounds = nav.getBoundingClientRect();
            const navTop = Math.round(navBounds.top + window.scrollY);
            const dividerY = navTop + navBounds.height - divider.offsetHeight;
            const tickY = Math.round(dividerY / tickSpacing) * tickSpacing;
            divider.style.setProperty('--divider-shift', `${tickY - dividerY}px`);
        };

        alignDecorations();
        const observer = new ResizeObserver(alignDecorations);
        observer.observe(page);
        observer.observe(hero);
        bands.forEach((band) => observer.observe(band));
        return () => observer.disconnect();
    }, []);

    return (
        <div className="gs-page" ref={pageRef}>
            <header className="gs-hero">
                <PageRuler src={rulerMask} color="var(--color-white)" />
                <div className="gs-hero__inner">
                    <h1 className="gs-hero__title">Getting Started at The Forge</h1>
                    <p className="gs-hero__subtitle">
                        Everything you need to know before your first visit — what machines we
                        have, where to find us, what files to bring, and what materials cost.
                    </p>
                    <Link
                        className="gs-button gs-button--hero"
                        to={isAuthenticated ? machineForm : '/login'}
                        state={isAuthenticated ? undefined : { from: { pathname: machineForm } }}
                    >
                        Use a Machine
                    </Link>
                </div>
            </header>

            <StepNav />

            <FileTypes />
            <Materials />
            <Machines />
            <FindUs />
            <Register />
        </div>
    );
}
