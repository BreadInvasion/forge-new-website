// =============================================================================
// Getting Started — page copy and data
// =============================================================================
// Figma frame "New Member Page" (97:929). The copy here is the frame's, word
// for word; where the frame contradicts itself the comment says so rather than
// the text being quietly corrected.
// =============================================================================

export interface StepDef {
    /** Anchor id, also what the step rail links to. */
    id: string;
    /** Rail label. The frame numbers the rail 1, 2, 3, 1, 1 -- a slip, since
     *  each section below it is captioned STEP 1..STEP 5. The number is taken
     *  from the step's position instead. */
    label: string;
}

export const STEPS: StepDef[] = [
    { id: 'file-types', label: 'File Types' },
    { id: 'materials', label: 'Materials & Pricing' },
    { id: 'machines', label: 'Pick a Machine' },
    { id: 'find-us', label: 'Where to Find Us' },
    { id: 'register', label: 'Register!' },
];

// -----------------------------------------------------------------------------
// Step 1 — file types
// -----------------------------------------------------------------------------

export interface FileTypeDef {
    extension: string;
    machines: string;
    description: string;
}

export const FILE_TYPES: FileTypeDef[] = [
    {
        extension: 'STL',
        machines: 'FFF & Resin 3D Printing',
        description: 'Standard 3D model format. Export from Fusion 360, Blender, NX, etc.',
    },
    {
        extension: 'SVG',
        machines: 'Laser Cutter & Sticker Printer',
        description: 'Vector format required. Use Illustrator, Inkscape, or Figma. Outline all paths.',
    },
    {
        extension: 'DXF',
        machines: 'Laser Cutter',
        description: 'CAD vector format from Fusion 360, AutoCAD, or SolidWorks exports.',
    },
    {
        extension: 'PNG',
        machines: 'Sticker Printer & Laser Cutter',
        description: 'White background preferred for vinyl and stickers.',
    },
    {
        extension: '3MF',
        machines: 'FFF 3D Printing',
        description: 'a modern, zipped file format designed specifically for 3D printing. Export from Fusion 360, Blender, NX, etc.',
    },
    {
        extension: 'PDF',
        machines: 'Sticker Printer & Laser Cutter',
        description: 'Vector PDF only — not a rasterized export. Verify in Acrobat before visiting.',
    },
];

// -----------------------------------------------------------------------------
// Step 2 — materials and pricing
// -----------------------------------------------------------------------------

export interface PriceRow {
    name: string;
    amount: string;
    unit: string;
}

export interface MaterialGroup {
    name: string;
    rows: PriceRow[];
}

export const MATERIALS: MaterialGroup[] = [
    {
        name: 'Filament',
        rows: [
            { name: 'PLA', amount: '$0.06', unit: '/gram' },
            { name: 'PETG', amount: '$0.09', unit: '/gram' },
            { name: 'TPU', amount: '$0.09', unit: '/gram' },
        ],
    },
    {
        name: 'Resin',
        rows: [
            { name: 'Clear', amount: '$0.18', unit: '/mL' },
            { name: 'Grey', amount: '$0.18', unit: '/mL' },
        ],
    },
    {
        name: 'Vinyl',
        rows: [
            { name: 'Standard', amount: '$0.20', unit: '/in' },
            { name: 'Holographic', amount: '$0.20', unit: '/in' },
            { name: 'Ink', amount: '$2.00', unit: '/cc' },
        ],
    },
];

// -----------------------------------------------------------------------------
// Step 3 — machines
// -----------------------------------------------------------------------------

export interface MachineDef {
    tag: string;
    name: string;
    description: string;
    bestFor: string[];
}

export const MACHINES: MachineDef[] = [
    {
        tag: 'Cut & Engrave',
        name: 'Laser Cutter',
        description: 'Cuts and engraves flat sheet materials with precision. Great for 2D shapes and custom designs.',
        bestFor: ['Wood', 'Acrylic', 'More'],
    },
    {
        tag: '3D Models',
        name: 'FDM 3D Printers',
        description: 'Builds 3D objects layer by layer with plastic filament. Best for prototypes and functional parts.',
        bestFor: ['Prototypes', 'More'],
    },
    {
        tag: 'High Resolution',
        name: 'Resin Printer',
        description: 'UV-cured resin for ultra-fine detail. Ideal for miniatures, molds, and complex geometries.',
        bestFor: ['Mini Figures', 'More'],
    },
    {
        tag: 'Decals & Stickers',
        name: 'Vinyl/Sticker Printer',
        description: 'Cuts adhesive vinyl into custom shapes. Perfect for stickers, decals, and iron-on transfers.',
        bestFor: ['Stickers', 'Decals'],
    },
];

// -----------------------------------------------------------------------------
// Step 4 — where to find us
// -----------------------------------------------------------------------------

export interface HoursRow {
    day: string;
    value: string;
    /** Set when the value is a link rather than plain text. */
    href?: string;
}

export const HOURS_ROWS: HoursRow[] = [
    { day: 'Monday - Friday', value: '9am - 6 pm' },
    { day: 'Saturday', value: 'Closed' },
    { day: 'Sunday', value: 'Check the Calendar', href: '/hours' },
];

// -----------------------------------------------------------------------------
// Step 5 — register
// -----------------------------------------------------------------------------

export const REGISTER_BENEFITS: string[] = [
    'Track your usage and semester balance in one place.',
    "Reserve machines and get notified when they're free.",
    'Pick up where you left off on any printer or cutter.',
];
