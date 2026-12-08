import React from 'react';
import styled from 'styled-components';
import HeroBanner from '../shared/HeroBanner';
import MembershipBar from './MembershipBar';
import Ruler from './Ruler';

const HERO_IMAGE = '/anvil_with_benchys_right.webp';

const Page = styled.div`
    --nav-h: 65px;
    --bar-h: 91px;
    --hero-h: clamp(380px, min(57.4vw, calc(100svh - var(--nav-h) - var(--bar-h))), 826px);
    --hero-title-size: calc(var(--hero-h) * 0.1211);

    display: flex;
    flex-direction: column;
    flex: 1 0 auto;

    @media (max-width: 1049px) {
        --nav-h: 56px;
    }

    @media (max-width: 900px) and (min-width: 769px) {
        --bar-h: 98px;
    }

    @media (min-width: 769px) and (orientation: portrait) {
        --hero-h: max(560px, calc(100svh - var(--nav-h) - var(--bar-h)));
        --hero-title-size: clamp(64px, 10.5vw, 120px);
    }
`;

const Hero = styled(HeroBanner)`
    background: linear-gradient(to right, var(--color-navy-mid) 10.1%, var(--color-red) 100%);
    flex: 1 0 auto;
    min-height: var(--hero-h);
    --hero-gutter: max(0px, (100% - var(--max-width)) / 2);

    .hero-banner__content {
        margin-inline-start: var(--hero-gutter);
    }

    @media (min-width: 1301px) and (orientation: landscape) {
        .hero-banner__content {
            width: min(640px, 52%);
        }
    }

    @media (min-width: 1441px) and (orientation: landscape) {
        .hero-banner__desktop-art {
            left: calc(var(--hero-gutter) + 518px);
            right: var(--hero-gutter);
            mask-image: linear-gradient(to right, transparent, black 30%, black 94%, transparent);
        }
    }

    @media (min-width: 769px) and (orientation: portrait) {
        flex-direction: column;

        .hero-banner__content {
            width: 100%;
            justify-content: flex-start;
            padding: clamp(48px, 7svh, 96px) 48px 0 clamp(100px, 13vw, 140px);
        }

        .hero-banner__desktop-art {
            inset: 35% 0 0;
            -webkit-mask-image: linear-gradient(to bottom, transparent, black 38%);
            mask-image: linear-gradient(to bottom, transparent, black 38%);

            img {
                object-position: right bottom;
            }
        }
    }

    @media (max-width: 768px) {
        min-height: 0;

        .hero-banner__content {
            padding: clamp(24px, 6svh, 50px) 32px clamp(28px, 14svh, 180px);
        }
    }
`;

const Title = styled.h1`
    margin: 0;
    font-family: 'Funnel Display', sans-serif;
    font-weight: 700;
    font-size: var(--hero-title-size);
    line-height: 1.25;
    color: var(--color-white);

    span {
        display: block;
        white-space: pre;
    }

    @media (max-width: 768px) {
        font-size: clamp(36px, min(13vw, 8svh), 72px);
    }
`;

const Offerings = styled.ul`
    margin: clamp(16px, calc(var(--hero-title-size) * 0.38), 42px) 0 0 calc(var(--hero-title-size) * 1.02);
    padding: 0;
    list-style: none;
    font-family: 'Funnel Display', sans-serif;
    font-weight: 700;
    font-size: calc(var(--hero-title-size) * 0.35);
    line-height: normal;
    color: var(--color-white);

    li {
        white-space: pre;
    }

    @media (max-width: 768px) {
        margin-left: clamp(24px, 10vw, 60px);
        margin-top: clamp(14px, 3svh, 28px);
        font-size: clamp(16px, min(5.6vw, 3.4svh), 28px);
    }
`;

export default function Home() {
    return (
        <Page>
            <Hero
                imageSrc={HERO_IMAGE}
                ruler={<Ruler variant="hero" />}
                title={
                    <>
                        <Title>
                            <span>Build.</span>
                            <span>{'  Create.'}</span>
                            <span>{'      Invent.'}</span>
                        </Title>
                        <Offerings aria-label="What you can make">
                            <li>3D Print</li>
                            <li>{'   Laser Cut'}</li>
                            <li>{'       Sticker Print'}</li>
                            <li>{'            and Much More!'}</li>
                        </Offerings>
                    </>
                }
            />
            <MembershipBar />
        </Page>
    );
}
