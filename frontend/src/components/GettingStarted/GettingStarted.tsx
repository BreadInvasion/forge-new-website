import React, { useLayoutEffect, useRef } from 'react';
import styled from 'styled-components';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import HeroBanner from '../shared/HeroBanner';
import PageRuler from '../shared/PageRuler';
import StepNav from './components/StepNav';
import FileTypes from './sections/FileTypes';
import Materials from './sections/Materials';
import Machines from './sections/Machines';
import FindUs from './sections/FindUs';
import Register from './sections/Register';

import './styles/GettingStarted.scss';

const HERO_IMAGE = '/anvil_with_benchys_right.webp';

/**
 * The landing hero stretches to fill the viewport and sets its text in a
 * narrow column beside the anvil. This one is a fixed band whose subtitle runs
 * most of the frame's width, so both are overridden here rather than in the
 * shared component, which the landing page still uses as it stands.
 */
const Hero = styled(HeroBanner)`
    flex: 0 0 auto;
    min-height: 361px;
    background: linear-gradient(to right, var(--color-navy) 0%, var(--color-navy-light) 100%);

    & > div:has(h1) {
        width: min(1210px, 85%);
        padding-left: clamp(80px, 6.6vw, 95px);
        padding-right: var(--space-6);
        gap: var(--space-5);
    }

    @media (max-width: 768px) {
        min-height: 0;

        & > div:has(h1) {
            width: 100%;
            padding: var(--space-10) var(--space-6) 120px;
        }
    }
`;

const Title = styled.h1`
    margin: 0;
    font-family: var(--font-display), 'Funnel Display', sans-serif;
    font-weight: 700;
    font-size: clamp(32px, 5.21vw, 75px);
    line-height: 1.25;
    color: var(--color-white);
`;

const Subtitle = styled.p`
    margin: 0;
    font-family: var(--font-display), 'Funnel Display', sans-serif;
    font-weight: 700;
    font-size: clamp(16px, 2.22vw, 32px);
    line-height: 1.25;
    color: var(--color-light-blue);
`;

export default function GettingStarted() {
    const pageRef = useRef<HTMLDivElement>(null);

    // Each band tiles the pattern from its own top, which would break the
    // tiling at every boundary; offsetting by the band's own Y re-joins it.
    useLayoutEffect(() => {
        const page = pageRef.current;
        if (!page) return;
        page.querySelectorAll<HTMLElement>('.gs-section').forEach((band) => {
            band.style.setProperty('--pattern-y', `-${band.offsetTop}px`);
        });
    }, []);

    return (
        <div className="gs-page" ref={pageRef}>
            <Hero
                variant="hero"
                imageSrc={HERO_IMAGE}
                ruler={
                    <PageRuler
                        src={rulerMask}
                        color="var(--color-white)"
                        width={79}
                        zIndex={4}
                    />
                }
                title={<Title>Getting Started at The Forge</Title>}
                subtitle={
                    <Subtitle>
                        Everything you need to know before your first visit — what machines we
                        have, where to find us, what files to bring, and what materials cost.
                    </Subtitle>
                }
            />

            <StepNav />

            <FileTypes />
            <Materials />
            <Machines />
            <FindUs />
            <Register />
        </div>
    );
}
