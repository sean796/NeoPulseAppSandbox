export type PositionCheckDevice = "desktop" | "mobile";
export type PositionCheckOs = "windows" | "macos" | "android" | "ios";

export type PositionCheckFormState = {
  keyword: string;
  /** City for DataForSEO location_name (composed with region + country). */
  locationCity: string;
  /** State / province full name for DataForSEO. */
  locationRegion: string;
  /** Country full name for DataForSEO (`Canada` | `United States`). */
  locationCountry: string;
  locationCode: string;
  locationCoordinate: string;
  languageCode: string;
  device: PositionCheckDevice;
  os: PositionCheckOs;
  depth: number;
  seDomain: string;
  searchParam: string;
  highlightDomain: string;
  loadAsyncAiOverview: boolean;
  peopleAlsoAskClickDepth: number;
  includeMaps: boolean;
  groupOrganicResults: boolean;
};

export type PositionCheckSerpRequest = {
  keyword: string;
  location_name?: string;
  location_code?: number;
  location_coordinate?: string;
  language_code: string;
  device: PositionCheckDevice;
  os: PositionCheckOs;
  depth: number;
  se_domain?: string;
  search_param?: string;
  load_async_ai_overview?: boolean;
  people_also_ask_click_depth?: number;
  include_maps?: boolean;
  group_organic_results?: boolean;
};

export type NormalizedSerpItemType =
  | "organic"
  | "paid"
  | "shopping"
  | "local_pack"
  | "people_also_ask"
  | "related_searches"
  | "featured_snippet"
  | "ai_overview"
  | "other";

export type SerpLocalPlace = {
  title: string;
  url: string;
  domain: string;
  category: string;
  rating: number | null;
  votes: number | null;
  address: string;
  phone: string;
  openStatus: string;
  reviewSnippet: string;
  thumbnail: string;
  latitude: number | null;
  longitude: number | null;
  isSponsored: boolean;
  isClientHit: boolean;
};

export type SerpAdExtension = {
  title: string;
  url: string;
};

export type SerpPaaItem = {
  question: string;
  answer: string;
};

export type SerpShoppingProduct = {
  title: string;
  url: string;
  price: string;
  priceWas: string;
  merchant: string;
  rating: number | null;
  votes: number | null;
  thumbnail: string;
};

export type NormalizedSerpItem = {
  id: string;
  type: NormalizedSerpItemType;
  rankAbsolute: number | null;
  rankGroup: number | null;
  title: string;
  url: string;
  domain: string;
  websiteName: string;
  breadcrumb: string;
  favicon: string;
  snippet: string;
  isClientHit: boolean;
  phone: string;
  address: string;
  openStatus: string;
  rating: number | null;
  votes: number | null;
  thumbnails: string[];
  adExtensions: SerpAdExtension[];
  sitelinks: { title: string; url: string }[];
  localItems: SerpLocalPlace[];
  paaItems: SerpPaaItem[];
  relatedQueries: string[];
  shoppingProducts: SerpShoppingProduct[];
  price: string;
  priceWas: string;
  merchant: string;
  category: string;
  /** Google Maps deep link from DFS `map` SERP row when present. */
  mapUrl: string;
};

export type PositionCheckSummary = {
  bestOrganicRank: number | null;
  bestLocalPackRank: number | null;
  /** SERP absolute/group rank of the AI Overview block when present. */
  bestAiOverviewRank: number | null;
  seResultsCount: number;
  checkUrl: string;
  clientHitCount: number;
};

export type PositionCheckSerpResponse = {
  ok: boolean;
  keyword: string;
  checkedAt: string;
  check_url: string;
  se_results_count: number;
  items: unknown[];
  mapsRaw?: unknown;
  organicRaw?: unknown;
  request: Record<string, unknown>;
  error?: string;
};

export const POSITION_CHECK_DEFAULT_FORM: PositionCheckFormState = {
  keyword: "blinds near me",
  locationCity: "",
  locationRegion: "",
  locationCountry: "United States",
  locationCode: "",
  locationCoordinate: "",
  languageCode: "en",
  device: "desktop",
  os: "windows",
  /** DFS depth counts every SERP slot; keep >= 50 so unique organics fill page 1. */
  depth: 50,
  seDomain: "",
  searchParam: "",
  highlightDomain: "",
  loadAsyncAiOverview: true,
  peopleAlsoAskClickDepth: 4,
  includeMaps: true,
  groupOrganicResults: false,
};
