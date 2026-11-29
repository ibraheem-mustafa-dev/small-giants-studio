# Analytics on smallgiantsstudio.co.uk

The site loads Google Tag Manager container `GTM-TVZZV596` only after a visitor presses Accept in the cookie banner (`static-site/sgs-scenes.js`, the consent block; the container id is `gtmId` in `static-site/site-config.js`). Nothing reaches Google before that. The site then pushes two events to the data layer:

| Event | When | Parameters |
|---|---|---|
| `generate_lead` | the contact form sent (`lead_source: contact_form`) or a Cal.com booking made (`lead_source: cal_booking`) | `lead_source`, and for the form `interests` (the topics ticked) |
| `booking_view` | the booking calendar is first shown on a page | `lead_source: cal_booking` |

No name, email or booking details are ever sent.

## Setting up the container (about 5 minutes, once)

`gtm-import-sgs-events.json` adds the variables, triggers and two GA4 event tags for these events. It adds to what the container already has and changes nothing else.

1. In Tag Manager, open the container `GTM-TVZZV596`, then **Admin** > **Import Container**.
2. Choose `gtm-import-sgs-events.json`, pick the **Default Workspace**, choose **Merge** and **Rename conflicting tags, triggers and variables**, then **Confirm**.
3. Go to **Variables**, open **SGS - GA4 measurement ID** and replace `G-XXXXXXXXXX` with the site's GA4 measurement ID (in Google Analytics: **Admin** > **Data streams** > the website stream > **Measurement ID**). Save.
4. Check the container's existing Google tag (the one with the same `G-` ID) fires on **Initialization - All Pages** and has no extra consent settings ticked: the site only loads Tag Manager once a visitor has accepted.
5. Press **Submit**, then **Publish**.

Then in Google Analytics:

6. **Admin** > **Events** > **Create event**, name it `generate_lead`, and turn on **Mark as key event** (it then counts as a conversion; reports can take up to 24 hours).
7. **Admin** > **Custom definitions** > **Create custom dimension**: name `Lead source`, scope **Event**, parameter `lead_source`. This splits form enquiries from bookings.
8. **Admin** > **Data streams** > the website stream > **Enhanced measurement** > settings: turn **Form interactions** off, so the form is not also counted as a vague `form_submit`.

## Checking it works

In Tag Manager press **Preview** and open the site. Press Accept in the cookie banner. On `/contact`, the booking calendar should fire **SGS - GA4 booking_view**, and a sent message **SGS - GA4 generate_lead**.

## Why Cal.com's own analytics apps are not used

Cal.com's Google Analytics and GTM apps run inside its booking frame, where this site's cookie banner does not reach and this container cannot see them. The site listens to the calendar's own events instead (`static-site/BookCall.dc.html`, `bookingSuccessfulV2` and `bookerViewed`).
