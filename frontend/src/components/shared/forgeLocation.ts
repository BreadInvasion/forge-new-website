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

// This disagrees with FIND_US_SUBTITLE directly above it on both pages:
// basement of CII versus second floor of the DCC. Both are drawn that way
// in Figma, so neither has been corrected here.
export const LOCATION = {
    before: 'We are located in the basement of the ',
    building: 'Center of Industrial Innovation',
    between: ' building in ',
    room: 'room CII2037A',
};

export const FIND_US_SUBTITLE =
    "We're on campus and easy to find. Look for the makerspace signs on the "
    + 'second floor of the DCC.';
