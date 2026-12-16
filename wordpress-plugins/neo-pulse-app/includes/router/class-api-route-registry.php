<?php
/**
 * Visible-tab route registry (parity checklist source).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Api_Route_Registry {

	/**
	 * @return array<int,array{method:string,path:string}>
	 */
	public static function visible_tab_routes(): array {
		return array(
			array( 'method' => 'POST', 'path' => 'wordpress/test-connection' ),
			array( 'method' => 'POST', 'path' => 'wordpress/ai-import-client' ),
			array( 'method' => 'POST', 'path' => 'wordpress/bulk-update-overview-seo' ),
			array( 'method' => 'POST', 'path' => 'wordpress/discover-post-field-keys' ),
			array( 'method' => 'POST', 'path' => 'gsc/fetch-reporting-bundle' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/issue-link' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/issue-overview-share' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/overview-share' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/client-meeting-brief' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/bulk-share-sheet' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/client' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/accounts' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/weekly-summary' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/v1/health' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/v1/schema' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/v1/accounts' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/v1/client' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/mcp' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/sync' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/white-label/sync-status' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/prune-queries' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/white-label/wipe-reporting-data' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/local-grid/workspace' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/local-grid/workspace' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/local-grid/resolve-business' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/local-grid/geocode-address' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/local-grid/scan-batch' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/local-grid/history' ),
			array( 'method' => 'GET', 'path' => 'organic-dashboard/local-grid/scan' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/local-grid/save' ),
			array( 'method' => 'POST', 'path' => 'organic-dashboard/local-grid/delete' ),
			array( 'method' => 'POST', 'path' => 'gsc/reporting-chat-completion' ),
			array( 'method' => 'POST', 'path' => 'openrouter/chat-completion' ),
			array( 'method' => 'GET', 'path' => 'openrouter/models' ),
			array( 'method' => 'POST', 'path' => 'proxy/fetch-text' ),
			array( 'method' => 'POST', 'path' => 'gsc/fetch-pages-performance' ),
			array( 'method' => 'POST', 'path' => 'gsc/top-pages' ),
			array( 'method' => 'POST', 'path' => 'overview/optimize-meta-ai' ),
			array( 'method' => 'POST', 'path' => 'dataforseo/competitor-research' ),
			array( 'method' => 'POST', 'path' => 'semrush/competitor-research' ),
			array( 'method' => 'POST', 'path' => 'semrush-safe-fix/run' ),
			array( 'method' => 'POST', 'path' => 'posts-content-gap-check/run' ),
			array( 'method' => 'POST', 'path' => 'entities-content-gap-check/run' ),
			array( 'method' => 'POST', 'path' => 'money-page-internal-links/run' ),
			array( 'method' => 'POST', 'path' => 'editorial-content-audit/run' ),
			array( 'method' => 'POST', 'path' => 'fact-checker/run' ),
			array( 'method' => 'POST', 'path' => 'html-proof/run' ),
			array( 'method' => 'POST', 'path' => 'originality-authority/run' ),
			array( 'method' => 'POST', 'path' => 'aiseo-audit/run' ),
			array( 'method' => 'POST', 'path' => 'cannibalization-audit/run' ),
			array( 'method' => 'POST', 'path' => 'nap-contact-link-check/run' ),
			array( 'method' => 'POST', 'path' => 'position-check/serp' ),
			array( 'method' => 'GET', 'path' => 'position-check/settings' ),
			array( 'method' => 'POST', 'path' => 'position-check/settings' ),
			array( 'method' => 'POST', 'path' => 'hunter-douglas-sitemap-optimizer/run' ),
			array( 'method' => 'POST', 'path' => 'hunter-douglas-sitemap-optimizer/place-section-media' ),
			array( 'method' => 'GET', 'path' => 'hunter-douglas-sitemap-optimizer/catalog' ),
			array( 'method' => 'GET', 'path' => 'google-seo-updates/archive' ),
			array( 'method' => 'GET', 'path' => 'google-seo-updates/live-prompt' ),
			array( 'method' => 'POST', 'path' => 'google-seo-updates/generate' ),
			array( 'method' => 'GET', 'path' => 'window-treatments-vertical/live-prompt' ),
			array( 'method' => 'GET', 'path' => 'blog-table-usage/live-prompt' ),
			array( 'method' => 'GET', 'path' => 'context-index' ),
			array( 'method' => 'POST', 'path' => 'context-index/retrieve' ),
			array( 'method' => 'POST', 'path' => 'context-index/runs' ),
			array( 'method' => 'POST', 'path' => 'proposal/site-audit' ),
			array( 'method' => 'POST', 'path' => 'seo/discover-locations' ),
			array( 'method' => 'GET', 'path' => 'vertical-benchmarks/taxonomy' ),
			array( 'method' => 'GET', 'path' => 'ga/credentials-status' ),
			array( 'method' => 'GET', 'path' => 'gsc/credentials-status' ),
			array( 'method' => 'POST', 'path' => 'gsc/test-and-save' ),
			array( 'method' => 'GET', 'path' => 'gmb/config-status' ),
			array( 'method' => 'GET', 'path' => 'gmb/authorize' ),
			array( 'method' => 'POST', 'path' => 'gmb/performance' ),
			array( 'method' => 'POST', 'path' => 'knowledge-model/auto-graph' ),
			array( 'method' => 'POST', 'path' => 'site-scraper/scrape' ),
			array( 'method' => 'POST', 'path' => 'video/render' ),
			array( 'method' => 'POST', 'path' => 'video/render/{id}/frame' ),
			array( 'method' => 'POST', 'path' => 'video/render/{id}/start' ),
			array( 'method' => 'GET', 'path' => 'video/render/{id}' ),
			array( 'method' => 'POST', 'path' => 'video/brainstorm/frames' ),
			array( 'method' => 'POST', 'path' => 'video/brainstorm/{id}/beats' ),
		);
	}

	/**
	 * @return array<int,array{method:string,path:string}>
	 */
	public static function phase1_routes(): array {
		return self::visible_tab_routes();
	}
}
