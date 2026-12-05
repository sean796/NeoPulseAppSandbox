# Google Ads data (repo mirror)

Regenerate from a running local stack with Google Ads OAuth connected:

```bash
npm run pull:google-ads-clients
npm run pull:google-ads-historical
```

Optional date window (default `2010-01-01` through today):

```bash
node scripts/pull-google-ads-historical-export.mjs --start 2015-01-01 --end 2026-12-05
```

- `src/lib/google-ads/mcc-clients.snapshot.json` — enabled MCC sub-accounts
- `data/google-ads/historical/*` — full history per account: daily account metrics, monthly account/campaign/keyword/search-term rows (GAQL, year-chunked on the server)