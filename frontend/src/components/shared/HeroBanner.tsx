import React from 'react';
import styled from 'styled-components';
import useMediaQuery from '../../hooks/useMediaQuery';
import rulerMask from '../../assets/img/ruler-mask-tile.svg?url';
import bgPattern from '../../assets/img/background.svg?url';
import anvilMobileImg from '../../assets/img/background_mobile_crop.webp';
import mobileBenchysImg from '../../assets/img/mobile_benchys.webp';
import PageRuler from './PageRuler';

const colors = {
    navy:      'var(--color-navy)',
    navyMid:   'var(--color-navy-mid)',
    navyLight: 'var(--color-navy-light)',
    red:       'var(--color-red)',
    white:     'var(--color-white)',
};

const breakpoints = {
    mobile:  '768px',
    tablet:  '1300px',
};

export interface HeroBannerProps {
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    variant?: 'hero' | 'banner';
    showAnvil?: boolean;
    /**
     * Required: the component used to carry its own default, which meant every
     * page bundled that image whether or not it drew it.
     */
    imageSrc: string;
    ruler?: React.ReactNode;
    className?: string;
}

const Root = styled.section<{ $variant: 'hero' | 'banner' }>`
    position: relative;
    width: 100%;
    background: linear-gradient(to right, ${colors.red} 0%, ${colors.navyLight} 100%);
    overflow: hidden;
    flex-shrink: 0;

    /* Hero: stretches to fill available height (minus navbar + footer) */
    ${p => p.$variant === 'hero' && `
        display: flex;
        align-items: stretch;
        flex: 1 1 auto;
        min-height: 0;

        @media (max-width: ${breakpoints.mobile}) {
            flex-direction: column;
            min-height: 360px;
        }
    `}

    /* Banner: fixed height, content centred vertically */
    ${p => p.$variant === 'banner' && `
        display: flex;
        align-items: center;
        min-height: clamp(160px, 20vw, 279px);

        @media (max-width: ${breakpoints.mobile}) {
            min-height: clamp(140px, 40vw, 220px);
        }
    `}
`;

const BackgroundPattern = styled.div`
    position: absolute;
    inset: 0;
    background-image: url("${bgPattern}");
    background-repeat: repeat;
    background-size: 181.73px 209.63px;
    opacity: 0.1;
    pointer-events: none;
    z-index: 0;
`;

const MobileAnvilBackground = styled.div`
    display: none;

    @media (max-width: ${breakpoints.mobile}) {
        display: block;
        position: absolute;
        inset: 0 0 0 24%;
        background-image: url("${anvilMobileImg}");
        background-size: cover;
        background-position: right center;
        background-repeat: no-repeat;
        opacity: 0.55;
        pointer-events: none;
        z-index: 1;
    }
`;

const MobileBenchyScatter = styled.img`
    display: none;

    @media (max-width: ${breakpoints.mobile}) {
        display: block;
        position: absolute;
        right: -18%;
        bottom: 0;
        width: 65%;
        mix-blend-mode: screen;
        opacity: 0.8;
        pointer-events: none;
        z-index: 2;
    }
`;
const ContentColumn = styled.div<{ $variant: 'hero' | 'banner' }>`
    position: relative;
    z-index: 3;

    ${(p: { $variant: 'hero' | 'banner' }) => p.$variant === 'hero' && `
        flex: 0 0 auto;
        width: min(477px, 45%);
        padding-left: clamp(80px, 9vw, 127px);
        padding-right: 20px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: clamp(40px, 8vh, 120px);

        @media (max-width: ${breakpoints.tablet}) and (min-width: 769px) {
            flex-shrink: 0;
            width: min(540px, 48%);
        }

        @media (max-width: ${breakpoints.mobile}) {
            width: 100%;
            padding: 50px 32px 180px 32px;
            align-items: flex-start;
            gap: clamp(20px, 5vh, 40px);
        }
    `}

    ${p => p.$variant === 'banner' && `
        max-width: 1440px;
        width: 100%;
        margin: 0 auto;
        padding: 40px clamp(40px, 8vw, 113px);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 40px;

        @media (max-width: ${breakpoints.mobile}) {
            flex-direction: column;
            align-items: flex-start;
            padding: 32px 24px;
            gap: 16px;
        }
    `}
`;

const TitleBlock = styled.div``;

const DesktopImagePanel = styled.div`
    position: absolute;
    inset: 0 0 0 36%;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
    -webkit-mask-image: linear-gradient(to right, transparent, black 30%);
    mask-image: linear-gradient(to right, transparent, black 30%);

    img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: right center;
    }

    @media (max-width: ${breakpoints.mobile}) {
        display: none;
    }
`;

const BannerAnvilAccent = styled.div<{ $img: string }>`
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 45%;
    background-image: url("${p => p.$img}");
    background-size: cover;
    background-position: right center;
    background-repeat: no-repeat;
    opacity: 0.18;
    pointer-events: none;
    z-index: 1;

    @media (max-width: ${breakpoints.mobile}) {
        width: 55%;
        opacity: 0.12;
    }
`;

const HeroBanner: React.FC<HeroBannerProps> = ({
    title,
    subtitle,
    variant = 'hero',
    showAnvil = true,
    imageSrc,
    ruler,
    className,
}) => {
    const isHero   = variant === 'hero';
    const isBanner = variant === 'banner';

    // The media queries below already hide whichever anvil does not belong on
    // this screen, but `display: none` only stops a CSS background-image from
    // being fetched -- an <img> is downloaded either way. Both of these are
    // <img> elements, and the desktop one is the page's largest asset, so on a
    // phone it has to be kept out of the DOM, not merely hidden. Mirrors
    // `breakpoints.mobile`.
    const isMobile = useMediaQuery(`(max-width: ${breakpoints.mobile})`);

    return (
        <Root $variant={variant} className={className}>

            <BackgroundPattern />

            {isHero && showAnvil && (
                <>
                    <MobileAnvilBackground />
                    {isMobile && (
                        <MobileBenchyScatter src={mobileBenchysImg} alt="" aria-hidden="true" />
                    )}
                </>
            )}

            {isBanner && showAnvil && <BannerAnvilAccent $img={imageSrc} />}

            <ContentColumn className="hero-banner__content" $variant={variant}>
                <TitleBlock>{title}</TitleBlock>
                {subtitle}
            </ContentColumn>

            {isHero && showAnvil && !isMobile && (
                <DesktopImagePanel className="hero-banner__desktop-art">
                    <img src={imageSrc} alt="The Forge makerspace tools and equipment" fetchPriority="high" />
                </DesktopImagePanel>
            )}

            {ruler !== undefined
                ? ruler
                : <PageRuler src={rulerMask} side="left" color={colors.white} zIndex={4} />}

        </Root>
    );
};

export default HeroBanner;
