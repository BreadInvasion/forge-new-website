// Copy for /faq, lifted from the Learn page on master (components/Learn/Wiki.tsx),
// which this branch removed once /faq carried every one of its questions.

import { FORGE_LOCATION } from '../shared/forgeLocation';

export interface QuestionDef {
    title: string;
    content: string;
    links?: { label: string; href: string }[];
    note?: string;
}

export interface FaqSectionDef {
    title: string;
    items: QuestionDef[];
}

export const HERO = {
    title: 'FAQ',
    subtitle: "The questions we are asked most. If yours is not here, come in and ask a volunteer — that is what we are there for.",
};

export interface TrainingDef {
    title: string;
    src: string;
}

// The Learn page embeds these four unlabelled; the titles are the decks' own.
export const TRAINING_TITLE = 'Training Slides';

export const TRAININGS: TrainingDef[] = [
    {
        title: 'Forge 1',
        src: 'https://docs.google.com/presentation/d/1CmwkK1Evvp_0BWViicU-pT_XDuFGact-4_kRH7R0WnE/embed?',
    },
    {
        title: 'Forge 2',
        src: 'https://docs.google.com/presentation/d/1kb65644XnRrhrCGokEjaftZFlsJD40XSzA9jwwkEsno/embed?',
    },
    {
        title: 'BN-20 Training',
        src: 'https://docs.google.com/presentation/d/14hzSkw8vXyfpSizP4JA-aKf8_6uOOjVam2YJX1eX1fk/embed?',
    },
    {
        title: 'Embroidery and Sewing Machine',
        src: 'https://docs.google.com/presentation/d/13bkWqiG3Y7H6se2dV5ionpyZpqBgSz8bTrstZuc839Q/embed?',
    },
];

export const SECTIONS: FaqSectionDef[] = [
    {
        title: "General Questions",
        items: [
            {
                title: "When is The Forge open?",
                content: "Exact hours depend on volunteer availability. Check the calendar on the Hours page.",
            },
            {
                title: "How do I print something at the Forge?",
                content: "Come to the Forge during open hours and let a volunteer with a nametag know that you would like to print something. Please have a device with a functional USB port or a USBC port or a USB with the files that you would like to print.",
            },
            {
                title: "Where is The Forge located?",
                content: `${FORGE_LOCATION} From the DCC café, take the spiral stairs down, turn right, and follow the arrows to The Forge.`,
            },
            {
                title:
                    "I'm looking to use [insert machine] and have [insert file type]. Is this okay?",
                content: "Refer to the machine-specific FAQs further down in this message.",
            },
            {
                title: "Does printing cost money?",
                content: "Yes. You will be charged a $20 membership fee to your bursar every semester that you use Forge machines, and you will be charged an additional material cost if you do not use your own material.",
            },
            {
                title: "How much do materials cost?",
                content: "To see specific machine costs, refer to the machine-specific FAQs below. Prices may be subject to change. Prices are accurate as of September 2026.",
            },
            {
                title: "How will the Forge charge me?",
                content: "The Forge will charge you $20 when you create a Forge account. All money that the Forge charges you will be charged to your bursar, which is the same place that RPI charges you tuition. Charges will appear at the end of the semester. To see specific machine costs, refer to the machine-specific FAQs below.",
            },
            {
                title: "Does the Forge have a lost and found?",
                content: "Yes. When you enter, look to your right and there will be a clear plastic box on the floor. All lost items go there.",
            },
        ],
    },
    {
        title: "Sticker Printer",
        items: [
            {
                title: "What file format do I need to print stickers?",
                content: "The printer software accepts mainly JPEG, TIFF and PDF. You may come in with other files such as SVG or PNG, but they will eventually have to be converted to the three supported formats we use.",
            },
            {
                title: "How much does using the sticker printer cost?",
                content: "In addition to the $20 membership fee, vinyl costs $0.20 to $0.50 per inch of vinyl length, and ink costs $0.02 per gram. This works out to less than $2 per square foot of stickers, though the total varies with the size and number of stickers.",
            },
            {
                title: "What's a cut contour?",
                content: "A cut contour is a cutting path that closely follows the shape of a sticker design. These may also be called die-cut stickers. Volunteers qualified for the sticker printer can make this for you. Our workflow works best for images with a white or transparent background. If your image does not meet this requirement, or if you need a different sticker shape, you must prepare your own PDF.",
            },
            {
                title:
                    "I'm making stickers for a club, is there a process for printing more than the limit?",
                content: "Yes, please contact an eboard member for further details. Please note that we are not a replacement for a professional print service and we cannot handle very large or last minute requests.",
            },
            {
                title: "How is the sticker shape defined?",
                content: "The sticker shape and size is defined with vector shapes in a PDF. If you are familiar with vector design software, it is possible for you to prepare this PDF in advance. Alternatively, all volunteers qualified on the sticker printer are trained to prepare a PDF with a cut contour based on any images you provide. A PDF is not required for rectangular stickers.",
            },
            {
                title: "How can I prepare my own PDF?",
                content: "Use design software that supports vector shapes and can export to PDF. The Inkscape slides walk you through a free option. For other programs, see the “Learning Resources” section in the spreadsheet below.",
                links: [
                    { label: 'Inkscape tutorial slides', href: 'https://docs.google.com/presentation/d/135KbxhJpLeeUxzhNTGTB4zjrX2a9xBU5ZS-fQTTffxA/edit?usp=sharing' },
                    { label: 'Learning Resources spreadsheet', href: 'https://docs.google.com/spreadsheets/d/1UPmWOT6uAADUIPGQiUxRmzvtwF0X82es7Ph41WIqfy4/edit?usp=sharing' },
                ],
                note: "Some programs add data or apply postprocessing that can make the PDF unusable. Place the vector cutline above everything else. You can DM your PDF to Mikiel Gica to have it checked.",
            },
            {
                title: "How many stickers can I print?",
                content: "Stickers are printed on a continuous 20in or 18in wide roll of vinyl. You may only print a total of 36in of vinyl length per visit. On a 20in wide roll, this corresponds to roughly 100 2in by 2in stickers. If there are more people waiting to use the machine, we may refuse your request or ask you to print less.",
            },
            {
                title: "How durable are the stickers?",
                content: "All stickers will be fully waterproof. However, unlaminated stickers will fade out from solar UV exposure when outdoors.",
            },
            {
                title: "How do I get my stickers laminated?",
                content: "We have a cold laminator and clear UV-blocking vinyl, however, laminating stickers properly is a skill that is not part of our standard training. Please ask if you need someone to laminate your stickers and we can connect you with someone who can help. Note that our laminator is NOT for laminating office documents.",
            },
        ],
    },
    {
        title: "3D Printers",
        items: [
            {
                title: "What kind of filament am I allowed to use?",
                content: "PLA, PETG and TPU are allowed. See below for banned brands.",
            },
            {
                title: "What brands of filament are banned?",
                content: "The banned brands are Sunlu, Elegoo, Ender, GeeeTech, XYZPrinting and Amazon Basics. Filament with additives (carbon fiber, metal, PLA variants like PLA Pro) or special finishes (wood, marble silk, ect.) are not allowed. This is accurate as of September 2026.",
            },
            {
                title: "I don't have filament. Can I use the Forge's?",
                content: "Yes. The Forge stocks PLA, TPU, and PETG in black and white.",
            },
            {
                title: "How much does filament cost?",
                content: "PLA is $0.06/gram and PETG/TPU is $0.09/gram.",
            },
            {
                title: "What kind of file should I use for printing?",
                content: "Bring an STL on a USBC or USB-accessible computer, or a USB flash drive.",
            },
            {
                title:
                    "I use [filament type or brand] all the time and it’s fine, why is it banned?",
                content: "Filament quality can be wildly inconsistent and we encounter significantly more spools from a brand or type than an average person. The Forge can get very busy printing time sensitive projects, so failures caused by a bad spool of filament are unacceptable. If you believe your filament type is truly essential for your project, we still want to help. Please ask a room manager to see if we can accommodate you.",
            },
            {
                title: "Do you have multicolor printing?",
                content: "Yes! We have a 5 toolhead Prusa XL that can print up to 5 colors.",
            },
            {
                title: "What are the build sizes of the printers?",
                content: "A Prusa Mini is 7x7x7 inches, an i3 or i4 is 9x8x8, and an XL is 14x14x14 inches.",
            },
        ],
    },
    {
        title: "Laser Cutter",
        items: [
            {
                title: "What materials can I use on the laser cutter?",
                content: "Most types of wood and paper can be used. Check with a volunteer or room manager before printing. Do NOT cut: PVC, corrugated cardboard, arsenic, asbestos, or people.",
            },
            {
                title: "Can the laser cutter engrave materials?",
                content: "Yes! It can engrave laptops, rocks, bread, and most other flat, solid objects.",
            },
            {
                title: "How much does using the laser cutter cost?",
                content: "It's $1 per hour of runtime.",
            },
            {
                title: "Does the Forge stock laser cutting materials?",
                content: "No, but we sometimes have free used material in the back room. If some of your material is still usable, we appreciate people leaving it in the back room intead of throwing it away.",
            },
            {
                title: "What size is the laser cutter bed?",
                content: "The bed is 35.4'' W x 23.6'' H.",
            },
        ],
    },
    {
        title: "Resin Printer",
        items: [
            {
                title: "What kinds of resin does the Forge stock?",
                content: "We use only resin provided by Formlabs. We stock Clear and Grey. Please see https://formlabs.com/materials/ for technical details. We do not dye resins for colored prints.",
            },
            {
                title: "How much does using the resin printer cost?",
                content: "$0.18/mL for the grey and clear resin.",
            },
            {
                title: "Do you have [specialty resin?]",
                content: "Currently we do not stock specialty resin.",
            },
            {
                title: "Can I bring in my own resin?",
                content: "Currently you are NOT allowed to bring in your own resin.",
            },
        ],
    },
    {
        title: "Sewing machine",
        items: [
            {
                title: "What kinds of sewing machines do you have?",
                content: "The Forge has a standard Brother sewing machine and an embroidery machine.",
            },
            {
                title: "How do I use the embroidery machine?",
                content: "Let people know you are interested in the Discord channel and we will connect you with someone who will help you.",
            },
        ],
    },
    {
        title: "Button Maker",
        items: [
            {
                title: "You have one of those?",
                content: "Yep.",
            },
            {
                title: "How do I use it?",
                content: "Ask an eboard member.",
            },
        ],
    },
    {
        title: "Drawing Tablet",
        items: [
            {
                title: "How do I use the drawing tablet?",
                content: "It's free to use, if no one else is using it. Ask a volunteer.",
            },
        ],
    },
];
