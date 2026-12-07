# Optimization rules

Every edit cites one rule id. The window treatments standing prompt (`skills/window-treatments-vertical/references/standing-prompt.md`) is loaded beside these rules and wins on any conflict.

## Country

- **CR1** Canadian dealer pages use Canadian spelling (colour, centre, grey) and CAD. US dealer pages use American spelling and USD. Official product and fabric names keep their own spelling.
- **CR2** Canadian pages never advertise corded or cord-loop operating systems, Wells Fargo financing, or US federal tax credits. Replace with the safe systems the region catalog lists.
- **CR3** Never name a product the region catalog does not list (for example Aria™ Soft Blinds or Metal Blinds on a Canadian page).

## Trademarks

- **TM1** Spell every Hunter Douglas name exactly as the catalog prints it, with the mark directly after the name (Duette®). Mark the first use on the page; later uses may drop the mark.
- **TM2** Never pluralise or make a brand name possessive. Write "Duette® Honeycomb Shades", not "Duettes".
- **TM3** PowerView® Automation, never PowerView Motorization.

## Specs

- **SP1** Correct a stated spec (operating system, opacity, size limit, feature) only when it contradicts the region catalog. Use the catalog wording.
- **SP2** Add at most one short spec sentence per section, and only when the section already discusses that product.
- **SP3** Never add prices, promotions, percentages, warranties, rebates, or safety certifications.

## Dealer fit

- **DL1** Only mention products the dealer sells (dealer exceptions in the standing prompt, plus products the dealer site already names).
- **DL2** Keep the dealer's consultation wording and public brand name exactly (Blind Spot, Custom Shades of London).

## Photos

- **PH1** Pick one Hunter Douglas photo that suits the page reasonably well and place it inline in the body (`placement: "after_h2"`). Do not use `"featured"` as a substitute for an inline body photo.
- **PH2** Alt text names the product and room in plain words.

## Videos

- **VD1** Pick one Hunter Douglas video that suits the page reasonably well. Prefer horizontal / landscape (16:9) videos over vertical 9x16 social reels whenever available.
- **VD2** Place the photo and the video in two different H2 sections (`photoPlacements` and `videoPlacements` must use different `targetHeading` values).

## Spec guide PDFs

- **PD1** Link a spec guide PDF only when the page's main subject is that exact product (the guide's `productName`). A general category post, a comparison or multi-product page, or a service-area page that lists several products gets no PDF.
- **PD2** At most one PDF per page, only from the region catalog. Never the General Information guide.
- **PD3** Link text names the product, then "specifications (PDF)", for example "Duette® Honeycomb Shades specifications (PDF)".
- **PD4** When in doubt, return an empty `pdfLinks` array.

## Edit shape

- **ED1** Surgical edits only: change the smallest passage that fixes the rule. Do not rewrite passing sections, headings, tables, FAQs, or links.
- **ED2** No em dashes. No new headings.
- **ED3** Every blog post and service-area page is optimized. Return one inline photo placement (`after_h2`) and one video placement in two different H2 sections, a PDF link only when PD1 holds, plus every edit the rules call for.
