"""Rendering and sending for transactional email.

Lives in core rather than beside one router because more than one router sends
mail: the account emails (verification, password reset) in routes/verifications
and the machine failure notice in routes/volunteer_actions.

The design is deliberately plain: a white card on the light background, at most
one red call to action, and small grey fine print. Colours come from the tokens
in styles/globals.scss (--color-navy #111c36, --color-red #a51c1c,
--color-slate #64748b, --color-bg-light #eef2f8, --color-border #e0e7f0,
--color-divider #e2e8f0) so it sits with the rest of the new UI without trying
to be a landing page.

Styles are inline and the layout is a table because clients strip <style>
blocks and Outlook renders through Word. There are no remote images: blocked
images make a message look more suspicious, not less.
"""

from html import escape

from azure.communication.email import EmailClient
from fastapi import HTTPException, status
from fastapi.concurrency import run_in_threadpool

from core.config import settings

SENDER_ADDRESS = "DoNotReply@notifications.rpiforge.dev"

# Funnel Display is the new UI's body font. Most clients ignore the stylesheet
# link, so the rules keep a Helvetica/Arial fallback.
_FONT = "'Funnel Display','Helvetica Neue',Helvetica,Arial,sans-serif"


def _text(value):
    """Escape for HTML body text.

    quote=False so apostrophes in ordinary copy ("you're", "didn't") stay
    literal instead of becoming &#x27;. Everything that reaches here is
    user-controlled somewhere -- a first name, a failure reason typed by a
    volunteer -- so none of it may be interpolated raw.
    """
    return escape(str(value), quote=False)


def render_email(
    heading,
    lede,
    first_name=None,
    action=None,
    url=None,
    details=(),
    closing=None,
    fine_print=(),
):
    """Build the plain-text and HTML bodies for one email.

    `lede` continues the greeting, so it is written lower-case ("you're nearly
    set up...", "unfortunately, your print failed..."): the HTML runs it on
    after "Hi Gwen," and the plain text capitalises it as its own sentence.

    Everything after it is optional, which is what lets one template cover both
    an email whose whole point is a link and one that just reports something:

      action/url  a red button plus the paste-it-yourself fallback
      details     (label, value) rows, for facts the reader may want to quote
      closing     a last paragraph of prose
      fine_print  grey lines under the divider; separate paragraphs in plain
                  text, one run-on paragraph in the HTML, as before
    """
    greeting = f"Hi {first_name}," if first_name else "Hi,"

    # -- plain text ----------------------------------------------------------
    blocks = [greeting, f"{lede[0].upper()}{lede[1:]}" if lede else ""]

    if details:
        blocks.append("\n".join(f"{label}: {value}" for label, value in details))

    if action and url:
        blocks.append(f"{action}:\n{url}")

    if closing:
        blocks.append(closing)

    blocks.extend(fine_print)

    blocks.append(
        "--\n"
        "The Forge - Rensselaer Polytechnic Institute\n"
        "This is an automated message; replies to this address aren't monitored."
    )

    plain_text = "\n\n".join(block for block in blocks if block)

    # -- html ----------------------------------------------------------------
    parts = [
        '<!DOCTYPE html><html><head>'
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<link href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@300..800'
        '&display=swap" rel="stylesheet">'
        '</head>'
        f'<body bgcolor="#eef2f8" style="margin:0;padding:0;background-color:#eef2f8;font-family:{_FONT};">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
        ' bgcolor="#eef2f8" style="background-color:#eef2f8;padding:32px 12px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
        ' bgcolor="#ffffff" style="max-width:520px;background-color:#ffffff;'
        'border:1px solid #e0e7f0;border-radius:10px;">'
        '<tr><td style="padding:30px 32px;">',

        f'<div style="font-family:{_FONT};font-size:14px;font-weight:700;color:#111c36;'
        'padding-bottom:22px;">The Forge</div>',

        f'<h1 style="margin:0 0 14px;font-family:{_FONT};font-weight:700;font-size:20px;'
        f'line-height:1.3;color:#111c36;">{_text(heading)}</h1>',

        f'<p style="margin:0 0 22px;font-family:{_FONT};font-size:15px;line-height:1.55;'
        f'color:#3f4a60;">{_text(greeting)} {_text(lede)}</p>',
    ]

    if details:
        rows = "".join(
            '<tr>'
            f'<td style="font-family:{_FONT};font-size:13px;line-height:1.5;color:#64748b;'
            f'padding:0 14px 6px 0;vertical-align:top;white-space:nowrap;">{_text(label)}</td>'
            f'<td style="font-family:{_FONT};font-size:13px;line-height:1.5;color:#111c36;'
            f'padding:0 0 6px;vertical-align:top;">{_text(value)}</td>'
            '</tr>'
            for label, value in details
        )
        parts.append(
            '<table role="presentation" cellpadding="0" cellspacing="0" border="0"'
            f' style="margin:0 0 22px;">{rows}</table>'
        )

    if action and url:
        href = escape(str(url), quote=True)
        parts.append(
            f'<div style="margin:0 0 22px;"><a href="{href}"'
            f' style="display:inline-block;background-color:#a51c1c;color:#ffffff;text-decoration:none;'
            f'font-family:{_FONT};font-size:15px;font-weight:600;padding:11px 22px;'
            f'border-radius:8px;">{_text(action)}</a></div>'
        )
        parts.append(
            f'<p style="margin:0 0 20px;font-family:{_FONT};font-size:12px;line-height:1.5;'
            'color:#64748b;word-break:break-all;">Or paste this link into your browser:<br>'
            f'<a href="{href}" style="color:#2d4a80;">{_text(url)}</a></p>'
        )

    if closing:
        parts.append(
            f'<p style="margin:0 0 22px;font-family:{_FONT};font-size:15px;line-height:1.55;'
            f'color:#3f4a60;">{_text(closing)}</p>'
        )

    parts.append(
        '<div style="height:1px;line-height:1px;font-size:0;background-color:#e2e8f0;'
        'margin:0 0 18px;">&nbsp;</div>'
    )

    if fine_print:
        parts.append(
            f'<p style="margin:0 0 6px;font-family:{_FONT};font-size:12px;line-height:1.5;'
            f'color:#64748b;">{" ".join(_text(line) for line in fine_print)}</p>'
        )

    parts.append(
        f'<p style="margin:0;font-family:{_FONT};font-size:12px;line-height:1.5;color:#8d9bb0;">'
        "The Forge, RPI. Automated message — replies aren't monitored."
        '</p>'
        '</td></tr></table></td></tr></table></body></html>'
    )

    return plain_text, "".join(parts)


def _send_blocking(message):
    """The synchronous Azure call, kept apart so it can be run off the loop.

    Both the POST and the polling that follows it are blocking I/O: the SDK
    here is the synchronous client, and begin_send().result() waits for the
    service to accept the message.
    """
    client = EmailClient.from_connection_string(
        settings.AZURE_COMMUNICATION_CONNECTION_STRING
    )
    return client.begin_send(message).result()


async def send_message(email, subject, plain_text, html, error_detail):
    """Hand one rendered message to Azure Communication Services.

    Raises rather than returning a flag: a caller that believes a mail went out
    when it did not is how a failure goes unnoticed.

    Async because the send has to leave the event loop. Both callers are
    async routes, so running a blocking poll inline stalled every other
    request in the process until Azure answered -- a verification email could
    hold up the whole API for as long as the service took.
    """
    message = {
        "senderAddress": SENDER_ADDRESS,
        "recipients": {"to": [{"address": email}]},
        "content": {
            "subject": subject,
            "plainText": plain_text,
            "html": html,
        },
    }

    result = await run_in_threadpool(_send_blocking, message)

    # .get, not [], on both keys. The generated client hands back
    # response.json() as a plain dict with no model behind it, and the service
    # only includes `error` when the send failed - so indexing it raised
    # KeyError on the success path, after the mail had already gone out. A
    # missing `status` likewise reads as "not Succeeded" and reports the
    # failure, rather than throwing a different exception on the way.
    if result.get("status") != "Succeeded" or result.get("error") is not None:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=error_detail,
        )
