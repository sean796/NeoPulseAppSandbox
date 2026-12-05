/**
 * Authenticated Render hub client for White Label warehouse, sync-status,
 * Integrations properties mirror, and Local Grid scans.
 */

const DEFAULT_HUB = "https://pulse-host-wp-hub.onrender.com";
const GATEWAY_RETRY_MS = 20000;

/**
 * @param {Record<string, string>} env
 * @returns {{ hubBase: string, readKey: string, syncKey: string, hostToken: string }}
 */
export function requireHubCredentials(env = process.env) {
  const hubBase = (env.NEO_PULSE_WL_HUB_BASE || env.NEO_PULSE_HUB_API_BASE || DEFAULT_HUB)
    .trim()
    .replace(/\/+$/, "");
  const readKey = (env.NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY || "").trim();
  const syncKey = (env.NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY || env.WHITE_LABEL_SYNC_KEY || "").trim();
  const hostToken = (env.PULSE_HOST_API_TOKEN || "").trim();
  if (!readKey) {
    throw new Error("NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY is required");
  }
  if (!syncKey) {
    throw new Error("NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY is required");
  }
  if (!hostToken) {
    throw new Error("PULSE_HOST_API_TOKEN is required");
  }
  return { hubBase, readKey, syncKey, hostToken };
}

/**
 * @param {{ hubBase: string, readKey: string, syncKey: string, hostToken: string }} creds
 */
export function createHubClient(creds) {
  const { hubBase, readKey, syncKey, hostToken } = creds;

  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown, auth?: "read"|"sync"|"host"|"warehouse", attempt?: number }} [opts]
   */
  async function request(path, opts = {}) {
    const method = opts.method || "GET";
    const attempt = opts.attempt || 1;
    const auth = opts.auth || "read";
    /** @type {Record<string, string>} */
    const headers = { Accept: "application/json" };
    if (auth === "read") {
      headers.Authorization = `Bearer ${readKey}`;
    } else if (auth === "warehouse") {
      // Read API auth + sync-gated MariaDB scratch (pre-wipe export only).
      headers.Authorization = `Bearer ${readKey}`;
      headers["X-Neo-Pulse-Warehouse-Read"] = "1";
      headers["X-Neo-Pulse-Warehouse-Sync"] = syncKey;
    } else if (auth === "sync") {
      headers.Authorization = `Bearer ${syncKey}`;
    } else {
      headers["X-Pulse-Host-Api-Token"] = hostToken;
    }
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const url = `${hubBase}/api/${path.replace(/^\//, "")}`;
    const res = await fetch(url, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      if (attempt === 1 && (res.status === 502 || res.status === 503 || res.status === 504)) {
        console.warn(`  hub ${method} ${path} HTTP ${res.status} (non-JSON); waiting ${GATEWAY_RETRY_MS / 1000}s then one retry`);
        await sleep(GATEWAY_RETRY_MS);
        return request(path, { ...opts, attempt: 2 });
      }
      throw new Error(`${method} ${path} HTTP ${res.status}: ${text.slice(0, 400)}`);
    }
    if (!res.ok) {
      throw new Error(`${method} ${path} HTTP ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
    }
    return json;
  }

  return {
    hubBase,

    /**
     * @returns {Promise<object|null>} Schema document, or null when hub has no /v1/schema route.
     */
    async getSchema() {
      try {
        return await request("organic-dashboard/white-label/v1/schema", { auth: "read" });
      } catch (err) {
        const msg = String(err?.message || err);
        if (/\bHTTP 404\b/.test(msg)) {
          return null;
        }
        throw err;
      }
    },

    /**
     * @param {{ preset?: string, startDate?: string, endDate?: string, includeMetrics?: boolean }} [params]
     * @returns {Promise<object>}
     */
    getAccounts(params = {}) {
      const q = new URLSearchParams();
      if (params.preset) q.set("preset", params.preset);
      if (params.startDate) q.set("startDate", params.startDate);
      if (params.endDate) q.set("endDate", params.endDate);
      q.set("includeMetrics", params.includeMetrics === false ? "0" : "1");
      return request(`organic-dashboard/white-label/v1/accounts?${q}`, { auth: "warehouse" });
    },

    /**
     * @param {{ clientSlug?: string, siteId?: string, preset?: string, startDate?: string, endDate?: string, tab?: string, sections?: string }} params
     * @returns {Promise<object>}
     */
    getClient(params) {
      const q = new URLSearchParams();
      if (params.clientSlug) q.set("clientSlug", params.clientSlug);
      if (params.siteId) q.set("siteId", params.siteId);
      if (params.preset) q.set("preset", params.preset);
      if (params.startDate) q.set("startDate", params.startDate);
      if (params.endDate) q.set("endDate", params.endDate);
      if (params.tab) q.set("tab", params.tab);
      if (params.sections) q.set("sections", params.sections);
      return request(`organic-dashboard/white-label/v1/client?${q}`, { auth: "warehouse" });
    },

    /** @returns {Promise<{ sites: Array<object> }>} */
    getSyncStatus() {
      return request("organic-dashboard/white-label/sync-status", { auth: "sync" });
    },

    /**
     * Sync one site + source into MariaDB scratch.
     * @param {{ siteId: string, source: string, mode?: "daily"|"backfill", chunkStart?: string, chunkEnd?: string }} params
     * @returns {Promise<object>}
     */
    syncSiteSource(params) {
      const body = {
        siteId: params.siteId,
        source: params.source,
        mode: params.mode || "daily",
      };
      if (params.chunkStart) body.chunkStart = params.chunkStart;
      if (params.chunkEnd) body.chunkEnd = params.chunkEnd;
      return request("organic-dashboard/white-label/sync", {
        method: "POST",
        auth: "sync",
        body,
      });
    },

    /** Truncate warehouse tables and delete Local Grid / share dirs on the hub. */
    wipeReportingData() {
      return request("organic-dashboard/white-label/wipe-reporting-data", {
        method: "POST",
        auth: "sync",
        body: { confirm: true },
      });
    },

    /**
     * Sanitized Integrations mirror (no app passwords). Requires host token.
     * @returns {Promise<{ sites?: Array<object> }>}
     */
    getProperties() {
      return request(`manager-wordpress-properties/load?_=${Date.now()}`, { auth: "host" });
    },

    /**
     * @param {string} siteId
     * @returns {Promise<{ ok?: boolean, scans?: Array<object> }>}
     */
    getLocalGridHistory(siteId) {
      const q = new URLSearchParams({ siteId });
      return request(`organic-dashboard/local-grid/history?${q}`, { auth: "host" });
    },

    /**
     * @param {string} siteId
     * @param {string} scanId
     * @returns {Promise<{ ok?: boolean, scan?: object }>}
     */
    getLocalGridScan(siteId, scanId) {
      const q = new URLSearchParams({ siteId, scanId });
      return request(`organic-dashboard/local-grid/scan?${q}`, { auth: "host" });
    },

    /**
     * Pull Pulse-only site archive snapshot via Neo MCP on the hub.
     * @param {{ siteId: string, postTypes?: string[], includeRevisions?: boolean, postId?: number }} params
     * @returns {Promise<{ ok?: boolean, site?: object, items?: Array<object>, revisions?: Array<object>, error?: string }>}
     */
    pullSiteArchive(params) {
      const body = {
        siteId: params.siteId,
        includeRevisions: params.includeRevisions !== false,
      };
      if (Array.isArray(params.postTypes) && params.postTypes.length) {
        body.postTypes = params.postTypes;
      }
      if (params.postId) body.postId = params.postId;
      return request("site-archive/pull", {
        method: "POST",
        auth: "sync",
        body,
      });
    },
  };
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
