// Shared by Getting Started (Figma 97:929), About Us (114:27) and the footer
// so the hours, the address and the Discord invite cannot drift apart.

export interface HoursRow {
    day: string;
    value: string;
    href?: string;
}

export const HOURS_ROWS: HoursRow[] = [
    { day: 'Monday - Friday', value: '9am - 6pm' },
    { day: 'Saturday', value: 'Closed' },
    { day: 'Sunday', value: 'Check the Calendar', href: '/hours' },
];

export const LOCATION = {
    before: 'Find us in the ',
    building: 'George M. Low Center for Industrial Innovation (CII)',
    between: ', ',
    room: 'Room 2037A',
};

export const FORGE_LOCATION = `${LOCATION.before}${LOCATION.building}${LOCATION.between}${LOCATION.room}.`;

export const FIND_US_SUBTITLE = 'Check the hours before heading to the shop.';

// One invite for the whole site. The footer and Getting Started each had their
// own, and they had already drifted to two different servers.
export const DISCORD_INVITE = 'https://discord.gg/6m2y8vp3uy';
