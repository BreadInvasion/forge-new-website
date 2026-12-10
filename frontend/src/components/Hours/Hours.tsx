import React from 'react';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import PageRuler from '../shared/PageRuler';
import { HOURS_ROWS } from '../shared/forgeLocation';

import './Hours.scss';

const CALENDAR_EMBED_SRC =
    'https://calendar.google.com/calendar/embed?src=k2r6osjjms6lqt41bi5a7j48n0%40group.calendar.google.com&ctz=America%2FNew_York&mode=WEEK';

const Hours: React.FC = () => (
    <div className="hours-page">
        <PageRuler src={rulerMask} color="var(--color-red)" width={70} zIndex={2} alignToTopRule />

        <header className="hours-intro">
            <h1>The Forge Hours</h1>
            <p>Volunteers staff the shop. Check the calendar for upcoming shifts before you visit.</p>
            <h2>Typical hours</h2>
            <dl className="hours-intro__schedule">
                {HOURS_ROWS.map(({ day, value }) => (
                    <div key={day}>
                        <dt>{day}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
        </header>
        <div className="hours-calendar">
            <iframe
                className="hours-calendar__frame"
                src={CALENDAR_EMBED_SRC}
                title="The Forge hours — Google Calendar"
                loading="lazy"
            />
        </div>
    </div>
);

export default Hours;
