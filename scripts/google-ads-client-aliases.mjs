/**
 * MCC Google Ads account names → Integrations property names (when they differ).
 * Shared by pull-google-ads-clients-into-repo.mjs and seed-google-ads-customer-ids.mjs.
 */

/** @type {Readonly<Record<string, readonly string[]>>} */
export const MCC_NAME_TO_PROPERTY_NAME = {
  "Blind Spot": ["Shutter Spot"],
  "Lindsey Blinds Etc": ["Lindsey Blinds"],
  "Interiors By Laura": ["Interiors by Laura"],
  "You Junk It": ["You Junk It... I Dump It"],
  "Custom Shades": ["Custom Shades of London"],
  "Night and Day Decor": ["Night & Day Decor"],
};

/** Managed client accounts not linked under the Neo Digital MCC. */
export const NON_MCC_GOOGLE_ADS_CLIENTS = [
  { name: "Advance Blinds", customerId: "2960792256" },
];

export const GOOGLE_ADS_DIRECT_LOGIN_CUSTOMER_IDS = ["2960792256"];