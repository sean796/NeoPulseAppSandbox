# Optimization rules

Every edit cites one rule id. The window treatments standing prompt (`skills/window-treatments-vertical/references/standing-prompt.md`) is loaded beside these rules and wins on any conflict.

## Country

- **CR1** Canadian dealer pages use Canadian spelling (colour, centre, grey) and CAD. US dealer pages use American spelling and USD. Official product and fabric names keep their own spelling.
- **CR2** Canadian pages never advertise corded or cord-loop operating systems, Wells Fargo financing, or US federal tax credits. Replace with the safe systems in the window treatments standing prompt.
- **CR3** Never name a product the region lineup does not list (for example Aria™ Soft Blinds or Metal Blinds on a Canadian page).

## Trademarks

- **TM1** Spell every Hunter Douglas name exactly as the region lineup prints it, with the mark directly after the name (Duette®). Mark the first use on the page; later uses may drop the mark.
- **TM2** Never pluralise or make a brand name possessive. Write "Duette® Honeycomb Shades", not "Duettes".
- **TM3** PowerView® Automation, never PowerView Motorization.

## No PDFs or product guide specs

- **SP1** Never upload, link, attach, or cite Hunter Douglas PDFs or Product Specifications Guides.
- **SP2** Never add or quote product-guide-specific specifications (min/max width or height limits, mount deductions, bracket/cassette/fascia/pocket/tube dimensions, hardware tolerances, compatibility matrices, or internal dealer guide notes). Keep copy consumer-level using only public product names and dealer wording.
- **SP3** Never add prices, promotions, percentages, warranties, rebates, or safety certifications.

## Dealer fit

- **DL1** Only mention products the dealer sells (dealer exceptions in the standing prompt, plus products the dealer site already names).
- **DL2** Keep the dealer's consultation wording and public brand name exactly (Blind Spot, Custom Shades of London).

## Photos

- **PH1** Pick one Hunter Douglas photo that suits the page reasonably well and place it inline in the body (`placement: "after_h2"`). Do not use `"featured"` as a substitute for an inline body photo.
- **PH2** Alt text names the product and room in plain words.

## Videos

- **VD1** Pick one Hunter Douglas video via OpenRouter with intelligent, lenient semantic match against the full dealer video repo (including tagged 9x16 reels). Good enough topical fit beats perfection. Prefer landscape / non-9x16 when several are close; a 9x16 reel is still valid when it is the best topical match. Always return exactly one catalog id.
- **VD2** Place the photo and the video in two different H2 sections (`photoPlacements` and `videoPlacements` must use different `targetHeading` values).

## Edit shape

- **ED1** Surgical edits only: change the smallest passage that fixes the rule. Do not rewrite passing sections, headings, tables, FAQs, or links.
- **ED2** No em dashes. No new headings.
- **ED3** Every blog post and service-area page is optimized. Return one inline photo placement (`after_h2`) and one video placement in two different H2 sections, plus every edit the rules call for. Never add PDFs or product-guide-specific specifications.
