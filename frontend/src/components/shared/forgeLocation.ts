// Shared by Getting Started (Figma 97:929) and About Us (114:27) so the
// hours and the address cannot drift apart.

export interface HoursRow {
    day: string;
    value: string;
    href?: string;
}

export const HOURS_ROWS: HoursRow[] = [
    { day: 'Monday - Friday', value: '9am - 6 pm' },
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
