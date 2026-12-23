# Analytics on smallgiantsstudio.co.uk

The site loads Google Tag Manager container `GTM-TVZZV596` only after a visitor presses Accept in the cookie banner (`static-site/sgs-scenes.js`, the consent block; the container id is `gtmId` in `static-site/site-config.js`). Nothing reaches Google before that. The site then pushes two events to the data layer:

| Event | When | Parameters |
|---|---|---|
| `generate_lead` | the contact form sent (`lead_source: contact_form`) or a Cal.com booking made (`lead_source: cal_booking`) | `lead_source`, and for the form `interests` (the topics ticked) |
| `booking_view` | the booking calendar is first shown on a page | `lead_source: cal_booking` |

No name, email or booking details are ever sent.

## The container (set up 2026-11-29; version 6 is live)

Container `GTM-TVZZV596` (account admin@ibraheemmustafa.com) and GA4 property "Small Giants Studio" (`properties/566185594`, stream `G-GDT5RXS400`) were set up through the Tag Manager and Analytics Admin APIs by `gtm_setup.py`:

- Tag Manager: variables `SGS - GA4 measurement ID`, `SGS - DLV lead_source`, `SGS - DLV interests`; triggers `SGS - event generate_lead` and `SGS - event booking_view`; GA4 event tags `SGS - GA4 generate_lead (form or booking)` and `SGS - GA4 booking_view`. The container's existing Google tag (`Google Analytics G-GDT5RXS400`, on Initialization - All Pages) and its click tracking (phone, email, WhatsApp, which also catches the floating `wa.me` button, LinkedIn) and `contact_us` page tag were left as they were.
- The **CookieYes CMP** tag is **paused**: the site shows its own banner and loads the container only after Accept, so CookieYes would have asked a second time. It was unpaused in version 5 and paused again in version 6 (2026-12-23); `scripts/check-static-site.mjs` fails if it comes back. Unpause it in Tag Manager to undo.
- GA4: `generate_lead` is a key event; custom dimensions `Lead source` (`lead_source`) and `Interests` (`interests`); Enhanced measurement's Form interactions is off.

To change it again: `python -I gtm_auth.py` (prints a Google sign-in link; approve as admin@ibraheemmustafa.com; the token goes to `~/.claude/secrets/dot-secrets/gtm-ga-token.json`), then `python -I gtm_setup.py inspect` to read the container and property, and `python -I gtm_setup.py apply` to add anything missing (by name) and publish. `gtm-import-sgs-events.json` is the same set of tags as a file for Tag Manager's Admin > Import Container, if the API route is ever unavailable.

## Checking it works

In Tag Manager press **Preview** and open the site. Press Accept in the cookie banner. On `/contact`, the booking calendar should fire **SGS - GA4 booking_view**, and a sent message **SGS - GA4 generate_lead**.

## Why Cal.com's own analytics apps are not used

Cal.com's Google Analytics and GTM apps run inside its booking frame, where this site's cookie banner does not reach and this container cannot see them. The site listens to the calendar's own events instead (`static-site/BookCall.dc.html`, `bookingSuccessfulV2` and `bookerViewed`).
