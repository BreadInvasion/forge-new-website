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
    compactLabel: string;
}

export const STEPS: StepDef[] = [
    { id: 'file-types', label: 'File Types', compactLabel: 'Files' },
    { id: 'materials', label: 'Materials & Pricing', compactLabel: 'Materials' },
    { id: 'machines', label: 'Pick a Machine', compactLabel: 'Machines' },
    { id: 'find-us', label: 'Where to Find Us', compactLabel: 'Location' },
    { id: 'register', label: 'Register!', compactLabel: 'Register' },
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
        description: 'A modern zipped format built for 3D printing. Export from Fusion 360, Blender, NX, etc.',
    },
    {
        extension: 'PDF',
        machines: 'Sticker Printer & Laser Cutter',
        description: 'Vector PDF only — not a rasterized export. Verify in Acrobat before visiting.',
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
        bestFor: ['Wood', 'Acrylic'],
    },
    {
        tag: '3D Models',
        name: 'FDM 3D Printers',
        description: 'Builds 3D objects layer by layer with plastic filament. Best for prototypes and functional parts.',
        bestFor: ['Prototypes', 'Functional Parts'],
    },
    {
        tag: 'High Resolution',
        name: 'Resin Printer',
        description: 'UV-cured resin for ultra-fine detail. Ideal for miniatures, molds, and complex geometries.',
        bestFor: ['Mini Figures', 'Molds'],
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



// -----------------------------------------------------------------------------
// Step 5 — register
// -----------------------------------------------------------------------------

// Diverges from the Figma frame, which promises reservations. There is no
// reservation system, so the copy would be telling new members something untrue.
export const REGISTER_LEAD =
    'Create your account before you come by. It only takes a minute and lets us '
    + 'link your machine usage and charges to your RCSID.';

export { DISCORD_INVITE } from '../shared/forgeLocation';

export const REGISTER_BENEFITS: string[] = [
    'Track your usage and semester balance in one place.',
    'A failed print can earn a free reprint on Forge material.',
    'Pick up where you left off on any printer or cutter.',
];
