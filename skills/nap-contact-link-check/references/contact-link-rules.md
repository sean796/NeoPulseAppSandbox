# Contact link rules

## In scope

- Published site content: `post`, `page`, and public CPTs (for example `service-area`).
- Bare phone text outside a `tel:` anchor that matches a profile NAP phone.
- Existing `tel:` hrefs for profile phones that are not E.164 (`tel:+1` + 10 digits).
- Bare email text outside a `mailto:` anchor.

## Out of scope

- Streets, addresses, Maps links, location pages.
- Elementor library templates, footers/sidebars stored only in Elementor meta.
- Attachments, revisions, and other technical WordPress types.
- Inventing a phone that is not already in the HTML.
- Rewriting a non-profile phone to a showroom number.

## E.164

- Strip non-digits. If 10 digits, prefix `1`. If 11 digits starting with `1`, use `tel:+` + digits.
- Display text stays as authored (or the profile display phone when wrapping bare text).

## Emails

- Wrap bare emails with `mailto:` + the same address.
- If the address matches a profile email, keep that address (no rename).
