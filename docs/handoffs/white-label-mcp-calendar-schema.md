# White Label MCP: AI / SEO tabs and calendar JSON Schema

Handoff for integrating the Neo Pulse White Label report (Blind Magic style AI / SEO portal) into another app. Pull AI and SEO tabs over MCP or REST. Hook your calendar UI to the shared date/preset contract. Discover schemas from `tools/list`, `get_report_schema`, or `GET v1/schema`.

Do not put the read API key in this file or in git.

## Endpoints

| Surface | URL |
|---|---|
| Hub origin | `https://pulse-host-wp-hub.onrender.com` |
| MCP (Streamable HTTP JSON-RPC) | `POST https://pulse-host-wp-hub.onrender.com/api/organic-dashboard/white-label/mcp` |
| Schema (REST) | `GET https://pulse-host-wp-hub.onrender.com/api/organic-dashboard/white-label/v1/schema` |
| Client report (REST) | `GET https://pulse-host-wp-hub.onrender.com/api/organic-dashboard/white-label/v1/client` |
| Accounts (REST) | `GET https://pulse-host-wp-hub.onrender.com/api/organic-dashboard/white-label/v1/accounts` |
| Health | `GET https://pulse-host-wp-hub.onrender.com/api/organic-dashboard/white-label/v1/health` |

Auth on every call:

- `Authorization: Bearer <NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY>`
- or `X-API-Key: <NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY>`

## Tab mapping

| Portal tab | MCP tool | Sections returned |
|---|---|---|
| AI | `get_client_ai_tab` | `promptwatch` (visibility, share of voice, position, brands, sentiment, cited URLs, tracked prompts) |
| SEO | `get_client_seo_tab` | `ndusLeads`, `ga4`, `gsc` (leads, GA4 organic + monthly, GSC + monthly) |
| Full | `get_client_report` with `tab: "all"` (or omit `tab`) | all four sections |

`get_client_report` also accepts `tab: "ai" | "seo" | "all"`. When `tab` is set, it overrides `sections`.

Granular aliases still work: `get_client_ai_visibility`, `get_client_leads`, `get_client_ga4_organic`, `get_client_gsc`.

## Calendar contract

Inputs (MCP `arguments` or REST query):

| Field | Rules |
|---|---|
| `startDate` | `YYYY-MM-DD`, UTC calendar day, `format: "date"` |
| `endDate` | `YYYY-MM-DD`, UTC, clamped to yesterday UTC (incomplete current day excluded) |
| `preset` | One of: `yesterday`, `last_7`, `last_28`, `last_30`, `last_60`, `last_90`, `last_month`, `last_3_months`, `last_6_months`, `last_12_months`, `this_month`, `last_week_sun_sat`, `last_week_mon_sat`, `custom` |

Resolution rules:

1. Invalid `preset`, `tab`, or date string returns an explicit error (MCP `isError: true` / REST HTTP 400). No silent coercion.
2. Non-custom `preset` wins over `startDate` / `endDate`.
3. `custom` (or no preset) requires both `startDate` and `endDate`, or omit both to default to last 7 complete UTC days.
4. Response always includes `period` (resolved range) and `calendar`:

```json
{
  "preset": "last_30",
  "startDate": "2026-11-01",
  "endDate": "2026-11-30",
  "comparePeriod": { "startDate": "2026-10-02", "endDate": "2026-10-31" },
  "minDate": "2025-01-01",
  "maxDate": "2026-11-30",
  "bySource": {
    "ga4": { "minDate": "2025-01-01", "maxDate": "2026-11-30" },
    "gsc": { "minDate": "2025-08-01", "maxDate": "2026-11-30" }
  },
  "spansMultipleMonths": true,
  "coveredMonths": [],
  "timezone": "UTC"
}
```

Wire your calendar:

1. Call `get_report_schema` or `GET v1/schema` once and cache `schemas.calendarInput` / `schemas.presets`.
2. Constrain the picker with `calendar.minDate` / `calendar.maxDate` from a prior response (or health `maxCompleteEndDate`).
3. On apply, send either a `preset` or both `startDate` and `endDate`.
4. Prefer `structuredContent` from MCP `tools/call` (same JSON as `content[0].text`).

When the range spans multiple months, `ga4.monthly` and `gsc.monthly` are populated (same rollup shape as the portal monthly summary tables). Single-month ranges return `monthly: []`.

## MCP examples

Initialize and list tools:

```json
{ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }
```

```json
{ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {} }
```

Pull Blind Magic AI tab for last 30 days:

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "tools/call",
  "params": {
    "name": "get_client_ai_tab",
    "arguments": {
      "clientSlug": "blind-magic",
      "preset": "last_30"
    }
  }
}
```

Pull SEO tab with an explicit calendar range:

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "tools/call",
  "params": {
    "name": "get_client_seo_tab",
    "arguments": {
      "clientSlug": "blind-magic",
      "startDate": "2026-11-02",
      "endDate": "2026-11-30",
      "preset": "custom"
    }
  }
}
```

Fetch schemas:

```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "method": "tools/call",
  "params": { "name": "get_report_schema", "arguments": {} }
}
```

## REST examples

```http
GET /api/organic-dashboard/white-label/v1/schema
Authorization: Bearer YOUR_KEY
```

```http
GET /api/organic-dashboard/white-label/v1/client?clientSlug=blind-magic&tab=ai&preset=last_30
Authorization: Bearer YOUR_KEY
```

```http
GET /api/organic-dashboard/white-label/v1/client?clientSlug=blind-magic&tab=seo&startDate=2026-11-02&endDate=2026-11-30
Authorization: Bearer YOUR_KEY
```

## Cursor / MCP client config sketch

```json
{
  "mcpServers": {
    "neo-pulse-white-label": {
      "url": "https://pulse-host-wp-hub.onrender.com/api/organic-dashboard/white-label/mcp",
      "headers": {
        "Authorization": "Bearer PASTE_READ_API_KEY"
      }
    }
  }
}
```

Exact key shape depends on the MCP host (Cursor uses `url` + `headers` for HTTP MCP). Never commit the bearer value.

## Client identity

Pass one of:

- `clientSlug` (from Integrations display name, e.g. `blind-magic`)
- `siteId` (Integrations UUID)
- `domain` (e.g. `blindmagic.com`)

## Schema discovery fields

`GET v1/schema` and `get_report_schema` return:

- `schemas.calendarInput`
- `schemas.aiTabOutput`
- `schemas.seoTabOutput`
- `schemas.clientReportOutput`
- `schemas.accountsOutput`
- `schemas.presets`
- `schemas.tabs`
- `schemas.sections`

Every tool in MCP `tools/list` also carries `inputSchema` and `outputSchema`.

## Source files

- MCP: `wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label-mcp.php`
- REST: `wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label-read-api.php`
- Calendar + schema: `wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label-schema.php`
- Portal UI reference: `src/pages/WhiteLabelReportPage.tsx` (AI / SEO tabs + `Ga4ReportingDateRangePopover`)
