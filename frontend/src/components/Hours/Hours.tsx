import React from 'react';
import rulerMask from 'src/assets/img/ruler-mask-tile.svg?url';
import PageRuler from '../shared/PageRuler';
import { HOURS_ROWS } from '../shared/forgeLocation';

import './Hours.scss';

/**
 * The shop's published calendars, in week view and in the shop's own timezone.
 *
 * The Figma frame draws a single placeholder embed naming only the third of
 * these calendars; that is the placeholder being schematic, not a decision to
 * stop showing the other two, so all three stay.
 *
 * `height` is Google's own layout hint, kept in step with the card the embed
 * sits in (`$card-height` in Hours.scss) so the week grid fills it rather than
 * being laid out for a taller box and then cut off.
 */
const CALENDAR_EMBED_SRC =
    'https://calendar.google.com/calendar/b/1/embed?height=600&wkst=1&bgcolor=%23ffffff&ctz=America%2FNew_York&src=MDloMnRqZGZvZm1tcHBiMDhsbTZ1ZG5kbW9AZ3JvdXAuY2FsZW5kYXIuZ29vZ2xlLmNvbQ&src=aThxdmFodDE1aHFzdjlpbDFyNjdmNnV2NzhAZ3JvdXAuY2FsZW5kYXIuZ29vZ2xlLmNvbQ&src=azJyNm9zamptczZscXQ0MWJpNWE3ajQ4bjBAZ3JvdXAuY2FsZW5kYXIuZ29vZ2xlLmNvbQ&color=%231F753C&color=%2330487E&color=%238A2D38&mode=WEEK&showNav=0&showTitle=0&showDate=0&showPrint=0&showTabs=0&showCalendars=0';

const Hours: React.FC = () => (
    <div className="hours-page">
        <PageRuler src={rulerMask} color="var(--color-red)" width={70} zIndex={2} />

        <header className="hours-intro">
            <h1>The Forge Hours</h1>
            <p>Volunteers staff the shop. Check the calendar for this week’s shifts before you visit.</p>
            <h2>Typical hours</h2>
            <dl className="hours-intro__schedule">
                {HOURS_ROWS.map(({ day, value, href }) => (
                    <div key={day}>
                        <dt>{day}</dt>
                        <dd>{href ? <a href="#hours-calendar">{value}</a> : value}</dd>
                    </div>
                ))}
            </dl>
        </header>

        <div className="hours-calendar" id="hours-calendar">
            <iframe
                className="hours-calendar__frame"
                src={CALENDAR_EMBED_SRC}
                title="The Forge hours — Google Calendar, week view"
                scrolling="no"
            />
        </div>
    </div>
);

export default Hours;
