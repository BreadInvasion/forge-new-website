// Copy for /faq/materials. Figma 113:2, which contradicts itself in four
// places; each resolution is noted where it applies.

export const HERO = {
    title: 'Material Information',
    subtitle: 'Pricing, filament rules, laser cutter materials, and more.',
};

export const PRICING_LEAD = {
    before:
        'We stock everything you need. Pay only for what you use — priced per gram, '
        + 'mL, or inch depending on the material. Before you come to the space check '
        + 'out the ',
    emphasis: 'banned filaments section below.',
};

export interface RulePanelDef {
    tone: 'banned' | 'allowed';
    badge: string;
    caption: string;
    items: string[];
}

export interface AlertDef {
    title: string;
    body: string;
}

export interface SectionDef {
    id: string;
    eyebrow?: string;
    title: string;
    subtitle: string;
    tone: 'white' | 'light';
    rulerColor: string;
    panels?: RulePanelDef[];
    alert?: AlertDef;
}

export const SECTIONS: SectionDef[] = [
    {
        id: 'fdm',
        eyebrow: 'FDM 3D Printing',
        title: 'Filament rules & recommendations',
        subtitle: 'Make sure to check the banned filaments',
        tone: 'light',
        rulerColor: 'var(--color-navy-mid)',
        panels: [
            {
                tone: 'banned',
                badge: 'NOT ALLOWED',
                caption: 'Banned material types',
                items: [
                    'Particulate filaments',
                    'Wood',
                    'Fiber Additives',
                    'Metal',
                    'Marble Silk',
                    'PLA Pro',
                    'Ultra & Super variants',
                    'etc.',
                ],
            },
            {
                tone: 'banned',
                badge: 'NOT ALLOWED',
                caption: 'Banned brands',
                items: [
                    'Elegoo',
                    'Sunlu',
                    'GeeeTech',
                    'XYZPrinting',
                    'Ender',
                    'Amazon Basics',
                    'Generic + No Names',
                    'Unnamed + Blank Spools',
                ],
            },
            {
                tone: 'allowed',
                badge: 'RECOMMENDED',
                caption: 'Filaments we trust',
                items: [
                    'Prusament',
                    'Polar',
                    'Polymaker',
                    'InLand',
                    'Jessie',
                    'Printed Solid',
                    'Overture',
                    'Hatchbox',
                ],
            },
        ],
    },
    {
        id: 'laser-cutter',
        title: 'Laser Cutter',
        subtitle: "Materials you can and can't use",
        tone: 'white',
        rulerColor: 'var(--color-red)',
        panels: [
            {
                tone: 'banned',
                badge: 'NOT ALLOWED',
                caption: 'Banned materials',
                items: [
                    'Pressure treated wood',
                    'Corrugated cardboard',
                    'PVC',
                    'Vinyl',
                    'ABS',
                    'Materials containing chlorine/halogen',
                ],
            },
            {
                tone: 'allowed',
                badge: 'ALLOWED',
                // The frame miscaptions this panel and lists ABS as both
                // banned and allowed; it is banned.
                caption: 'Approved materials',
                items: [
                    'Wood',
                    'MDF',
                    'Taskboard',
                    'Cardboard',
                    'Acrylic',
                    'Polystyrene',
                    'Polyethylene',
                    'Polypropylene',
                    'Butyl rubber',
                ],
            },
        ],
    },
    {
        id: 'resin-printer',
        title: 'Resin Printer',
        subtitle: 'Please read the information regarding printing with resin',
        tone: 'light',
        rulerColor: 'var(--color-navy-mid)',
        alert: {
            title: 'Important Information on Resin',
            body:
                'You cannot bring your own resin to The Forge. All resin printing must '
                + 'use materials stocked and approved by staff. This ensures machine '
                + 'compatibility and keeps our printers in good condition for everyone.',
        },
    },
    {
        id: 'vinyl-printer',
        title: 'Vinyl/Sticker Printer',
        subtitle: "Materials you can and can't use",
        tone: 'white',
        rulerColor: 'var(--color-red)',
        panels: [
            {
                tone: 'banned',
                badge: 'NOT ALLOWED',
                // The frame pads this list with seven "filler" rows.
                caption: 'Banned',
                items: ['Over 24 inches wide'],
            },
            {
                tone: 'allowed',
                badge: 'RECOMMENDED',
                caption: 'Allowed',
                // The frame lists Oracle 3651 twice.
                items: [
                    'Glossy Vinyl',
                    'Matte Vinyl',
                    'Clear Glossy',
                    'Clear Matte',
                    'Holographic',
                    'Heat Transfer',
                    'Banner Cloth',
                    'Oracle 3651',
                ],
            },
        ],
    },
];
