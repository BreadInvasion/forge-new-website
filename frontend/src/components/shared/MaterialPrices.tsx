import React from 'react';

import './MaterialPrices.scss';

// Shared by Getting Started (Figma 97:752) and Materials (113:43) so the
// two pages cannot drift apart on what the shop charges.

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
            { name: 'Laminate', amount: '$0.30', unit: '/in' },
            { name: 'Holographic', amount: '$0.20', unit: '/in' },
            { name: 'Ink', amount: '$2.00', unit: '/cc' },
        ],
    },
];

export interface MaterialPricesProps {
    className?: string;
}

// The cards carry no background of their own, so they take the colour of
// the band they sit in.
const MaterialPrices: React.FC<MaterialPricesProps> = ({ className }) => (
    <ul className={className ? `material-prices ${className}` : 'material-prices'}>
        {MATERIALS.map((group) => (
            <li className="material-card" key={group.name}>
                <h3 className="material-card__name">{group.name}</h3>
                <dl className="material-card__rows">
                    {group.rows.map((row) => (
                        <div className="material-card__row" key={row.name}>
                            <dt className="material-card__label">{row.name}</dt>
                            <dd className="material-card__price">
                                <span className="material-card__amount">{row.amount}</span>
                                <span className="material-card__unit">{row.unit}</span>
                            </dd>
                        </div>
                    ))}
                </dl>
            </li>
        ))}
    </ul>
);

export default MaterialPrices;
