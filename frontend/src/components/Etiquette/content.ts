// Copy for /faq/etiquette. Figma 110:2811, which misspells "The Forge".

export const HERO = {
    title: "Do's and Don'ts",
    subtitle: 'Things to help you navigate our space and streamline your visit!',
};

export interface EtiquetteItem {
    title: string;
    body: string;
}

export interface EtiquetteColumn {
    id: string;
    heading: string;
    tone: 'do' | 'dont';
    items: EtiquetteItem[];
}

export const COLUMNS: EtiquetteColumn[] = [
    {
        id: 'do',
        heading: 'Do',
        tone: 'do',
        items: [
            {
                title: 'Ask Questions',
                body:
                    'We welcome curiosity and excitement. Everyone will be coming in with '
                    + "different levels of experience so don't hesitate to ask questions.",
            },
            {
                title: 'Be Kind',
                body:
                    'The Forge is a welcoming place due to our staff being student '
                    + 'volunteers. We are not paid and often have exams when you do!',
            },
            {
                title: 'Have Fun',
                body:
                    'Our space is for making and creating! We are here to help you realize '
                    + 'your dreams, so let us know how we can help!',
            },
        ],
    },
    {
        id: 'dont',
        heading: "Don't",
        tone: 'dont',
        items: [
            {
                title: 'Assume',
                body:
                    'We know that many of the students walking in have experience with 3D '
                    + "printing. We have specific rules that don't change because we "
                    + 'operate 24/7/365.',
            },
            {
                title: 'Rush',
                body:
                    'We understand that everyone has deadlines, but our space is always '
                    + 'changing and trying to help as many people as possible.',
            },
            {
                title: 'Make Boxes',
                body:
                    'Unless the container being made is hyper specialized, please consider '
                    + 'buying a box, or using the laser cutter. Both options are cheaper '
                    + 'and faster!',
            },
        ],
    },
];
