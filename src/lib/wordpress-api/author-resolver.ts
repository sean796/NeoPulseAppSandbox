/**
 * WordPress author usage listing.
 * Create-post sets author via Neo MCP on the server. This module does not pick authors.
 */

import { backendApiUrl } from './connection';
import { logger } from "@/lib/logger";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 min
const cache = new Map<
  string,
  { authors: AuthorWithUsage[]; timestamp: number; totalPostsScanned?: number }
>();

/** Concurrent callers await the same fetch (avoids duplicate author scans under bulk upload). */
const inFlight = new Map<string, Promise<GetAuthorUsageResult>>();

function authorUsageCacheKey(siteUrl: string, postTypeEndpoint: string, limit: number): string {
  return `${siteUrl}|${postTypeEndpoint}|${limit}`;
}

export interface AuthorWithUsage {
  id: number;
  postCount: number;
  name: string;
  slug: string;
  email: string;
}

export interface GetAuthorUsageResult {
  authors: AuthorWithUsage[];
  totalPostsScanned?: number;
  error?: string;
}

export interface ResolveRecommendedAuthorOptions {
  site: { siteUrl: string; username: string; appPassword: string };
  postTypeEndpoint?: string;
  apiKey?: string;
  siteId?: string;
}

/**
 * Fetch author usage stats from the WordPress site via backend.
 */
export async function getAuthorUsage(
  siteUrl: string,
  username: string,
  appPassword: string,
  postTypeEndpoint: string = 'posts',
  limit: number = 500
): Promise<GetAuthorUsageResult> {
  const cacheKey = authorUsageCacheKey(siteUrl, postTypeEndpoint, limit);
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {
      authors: cached.authors,
      ...(cached.totalPostsScanned != null ? { totalPostsScanned: cached.totalPostsScanned } : {}),
    };
  }

  const pending = inFlight.get(cacheKey);
  if (pending) {
    return pending;
  }

  const url = backendApiUrl('/wordpress/get-author-usage');

  const promise = (async (): Promise<GetAuthorUsageResult> => {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: neoPulseApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          siteUrl,
          username,
          appPassword,
          postTypeEndpoint,
          limit,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        return {
          authors: [],
          error: data.error || `HTTP ${response.status}`,
        };
      }

      const authors = (data.authors || []) as AuthorWithUsage[];
      const totalPostsScanned = data.totalPostsScanned as number | undefined;
      cache.set(cacheKey, { authors, timestamp: Date.now(), totalPostsScanned });
      return { authors, totalPostsScanned };
    } catch (error) {
      logger.warn('[Author Resolver] getAuthorUsage failed:', error);
      return {
        authors: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    } finally {
      inFlight.delete(cacheKey);
    }
  })();

  inFlight.set(cacheKey, promise);
  return promise;
}

/**
 * Author for new posts is set by Neo MCP inside create-post. Client never picks an id.
 */
export async function resolveRecommendedAuthor(
  _options: ResolveRecommendedAuthorOptions
): Promise<number | undefined> {
  void _options;
  return undefined;
}

export interface ResolvedAuthorForDisplay {
  id: number;
  name: string;
}

/**
 * Author for new posts is set by Neo MCP inside create-post. Client never picks an id.
 */
export async function resolveRecommendedAuthorWithDetails(
  _options: ResolveRecommendedAuthorOptions
): Promise<ResolvedAuthorForDisplay | undefined> {
  void _options;
  return undefined;
}
