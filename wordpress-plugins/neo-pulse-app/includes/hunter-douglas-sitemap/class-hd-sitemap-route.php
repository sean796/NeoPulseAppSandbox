<?php
/**
 * POST /api/hunter-douglas-sitemap-optimizer/run: property Skills Run for one blinds site.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Route {

	/**
	 * @param array<string,mixed> $body JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Unauthorized' ), 401 );
			return;
		}
		if ( trim( $subpath, '/' ) === 'catalog' && strtoupper( $method ) === 'GET' ) {
			self::send_catalog_prompt_block();
			return;
		}
		if ( trim( $subpath, '/' ) === 'place-section-media' && strtoupper( $method ) === 'POST' ) {
			self::place_section_media( $body );
			return;
		}
		if ( trim( $subpath, '/' ) !== 'run' || strtoupper( $method ) !== 'POST' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Not found' ), 404 );
			return;
		}
		$site_id = trim( (string) ( $body['siteId'] ?? '' ) );
		$site    = array(
			'id'               => $site_id,
			'name'             => trim( (string) ( $body['siteName'] ?? '' ) ),
			'siteUrl'          => trim( (string) ( $body['siteUrl'] ?? '' ) ),
					'serviceCountry'   => trim( (string) ( $body['serviceCountry'] ?? '' ) ),
			'entitySitemapUrl' => trim( (string) ( $body['entitySitemapUrl'] ?? '' ) ),
			'locations'        => isset( $body['locations'] ) && is_array( $body['locations'] ) ? $body['locations'] : array(),
		);
		$post_id = (int) ( $body['postId'] ?? 0 );
		if ( $post_id > 0 ) {
			self::optimize_single_post( $site, $post_id, $body );
			return;
		}
		$started = Neo_Pulse_App_Hd_Sitemap_Runner::start(
			array(
				'source' => 'pulse_assist',
				'siteId' => $site_id,
				'teamId' => (int) ( $body['teamId'] ?? 0 ),
				'userId' => (int) ( $user['id'] ?? 0 ),
				'site'   => $site,
			)
		);
		if ( empty( $started['ok'] ) || empty( $started['runId'] ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( $started, 500 );
			return;
		}
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'             => true,
				'started'        => true,
				'alreadyRunning' => ! empty( $started['alreadyRunning'] ),
				'runId'          => (int) $started['runId'],
				'runIds'         => array( (int) $started['runId'] ),
			),
			202
		);
		if ( ! empty( $started['alreadyRunning'] ) ) {
			return;
		}
		if ( function_exists( 'fastcgi_finish_request' ) ) {
			fastcgi_finish_request();
		}
		if ( function_exists( 'ignore_user_abort' ) ) {
			ignore_user_abort( true );
		}
		@set_time_limit( 900 );
		Neo_Pulse_App_Hd_Sitemap_Runner::finish( $started );
	}

	/**
	 * Single-post mode for POST /api/hunter-douglas-sitemap-optimizer/run when postId is provided.
	 *
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $body
	 */
	private static function optimize_single_post( array $site, int $post_id, array $body ): void {
		$site   = self::hydrate_site_credentials( $site );
		$region = Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( $site );
		if ( $region === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Set Canada or United States on the dealer profile before running Hunter Douglas media' ), 400 );
			return;
		}
		$ctx = Neo_Pulse_App_Hd_Sitemap_Worker::context( $region );
		if ( is_wp_error( $ctx ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => $ctx->get_error_message() ), 500 );
			return;
		}
		$rest_base = trim( (string) ( $body['restBase'] ?? '' ) );
		if ( $rest_base === '' ) {
			$rest_base = 'posts';
		}
		$post_type = trim( (string) ( $body['postType'] ?? '' ) );
		if ( $post_type === '' ) {
			$post_type = $rest_base === 'posts' ? 'post' : $rest_base;
		}
		$page = array(
			'postId'   => $post_id,
			'restBase' => $rest_base,
			'postType' => $post_type,
			'url'      => trim( (string) ( $body['url'] ?? '' ) ),
			'title'    => trim( (string) ( $body['title'] ?? '' ) ),
		);
		@set_time_limit( 300 );
		Neo_Pulse_App_Openrouter_Attribution::push_site( $site );
		try {
			$row = Neo_Pulse_App_Hd_Sitemap_Worker::optimize_page( $site, $page, $ctx );
		} finally {
			Neo_Pulse_App_Openrouter_Attribution::pop_site();
		}
		$ok = (string) ( $row['status'] ?? 'error' ) !== 'error';
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'     => $ok,
				'report' => $row,
				'error'  => $ok ? '' : (string) ( $row['summary'] ?? 'Hunter Douglas media pass failed' ),
			),
			$ok ? 200 : 500
		);
	}

	/**
	 * Merge saved WordPress credentials and profile fields from the Integrations mirror.
	 *
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>
	 */
	private static function hydrate_site_credentials( array $site ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Sites_Sync' ) ) {
			return $site;
		}
		$mirror   = Neo_Pulse_App_Sites_Sync::load_mirror();
		$site_id  = trim( (string) ( $site['id'] ?? '' ) );
		$site_url = rtrim( strtolower( trim( (string) ( $site['siteUrl'] ?? '' ) ) ), '/' );
		foreach ( (array) ( $mirror['sites'] ?? array() ) as $saved ) {
			if ( ! is_array( $saved ) ) {
				continue;
			}
			$saved_id  = trim( (string) ( $saved['id'] ?? '' ) );
			$saved_url = rtrim( strtolower( trim( (string) ( $saved['siteUrl'] ?? '' ) ) ), '/' );
			if ( ( $site_id !== '' && $saved_id === $site_id ) || ( $site_url !== '' && $saved_url === $site_url ) ) {
				$merged = $saved;
				foreach ( $site as $k => $v ) {
					if ( is_string( $v ) && trim( $v ) !== '' ) {
						$merged[ $k ] = $v;
					} elseif ( is_array( $v ) && $v !== array() ) {
						$merged[ $k ] = $v;
					}
				}
				return $merged;
			}
		}
		return $site;
	}

	/**
	 * POST /api/hunter-douglas-sitemap-optimizer/place-section-media
	 * Pick one Hunter Douglas repo photo or video for a section H2 and upload it to the dealer WP media library.
	 *
	 * @param array<string,mixed> $body
	 */
	private static function place_section_media( array $body ): void {
		$kind = strtolower( trim( (string) ( $body['kind'] ?? '' ) ) );
		if ( $kind !== 'photo' && $kind !== 'video' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'kind must be photo or video' ), 400 );
			return;
		}
		$section_title = trim( (string) ( $body['sectionTitle'] ?? '' ) );
		$section_html  = trim( (string) ( $body['sectionHtml'] ?? '' ) );
		if ( $section_title === '' && $section_html === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'sectionTitle or sectionHtml is required' ), 400 );
			return;
		}
		$site = self::hydrate_site_credentials(
			array(
				'id'             => trim( (string) ( $body['siteId'] ?? '' ) ),
				'name'           => trim( (string) ( $body['siteName'] ?? '' ) ),
				'siteUrl'        => trim( (string) ( $body['siteUrl'] ?? '' ) ),
				'serviceCountry' => trim( (string) ( $body['serviceCountry'] ?? '' ) ),
				'locations'      => isset( $body['locations'] ) && is_array( $body['locations'] ) ? $body['locations'] : array(),
				'username'       => trim( (string) ( $body['username'] ?? '' ) ),
				'appPassword'    => trim( (string) ( $body['appPassword'] ?? '' ) ),
			)
		);
		if ( trim( (string) ( $site['siteUrl'] ?? '' ) ) === '' || trim( (string) ( $site['username'] ?? '' ) ) === '' || trim( (string) ( $site['appPassword'] ?? '' ) ) === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'WordPress credentials missing for this site' ), 400 );
			return;
		}
		$focus_keyword = trim( (string) ( $body['focusKeyword'] ?? '' ) );
		$article_title = trim( (string) ( $body['articleTitle'] ?? '' ) );
		$query           = strtolower( $section_title . ' ' . wp_strip_all_tags( $section_html ) . ' ' . $focus_keyword . ' ' . $article_title );
		$prefer_vertical = (bool) preg_match( '/\bvertical\b|\bvertiglide\b|\bskyline\b|\bsliding\s+panel\b|\bgliding\b/', $query );

		$region = Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( $site );
		$ctx    = $region !== '' ? Neo_Pulse_App_Hd_Sitemap_Worker::context( $region ) : null;
		$pool   = null;
		$ref    = '';
		if ( ! is_wp_error( $ctx ) && is_array( $ctx ) ) {
			$pool = $kind === 'photo' ? ( $ctx['photos'] ?? null ) : ( $ctx['videos'] ?? null );
			$ref  = (string) ( $ctx['ref'] ?? '' );
		}
		if ( is_array( $pool ) && $pool !== array() ) {
			$lines = array();
			foreach ( $pool as $id => $item ) {
				if ( ! is_array( $item ) ) {
					continue;
				}
				$sub  = strtolower( (string) ( $item['subcategory'] ?? '' ) );
				$prod = strtolower( (string) ( $item['product'] ?? '' ) );
				$path = strtolower( (string) ( $item['path'] ?? '' ) );
				$lab  = strtolower( (string) ( $item['label'] ?? '' ) );
				// Photos: optional vertical preference filter. Videos: keep the full
				// Hunter Douglas repo (including 9x16) so OpenRouter can match leniently.
				if ( $prefer_vertical && $kind === 'photo' && $sub !== 'vertical' && ! str_contains( $prod, 'vertical' ) && ! str_contains( $path, '/vertical/' ) ) {
					continue;
				}
				$tag = '';
				if ( $kind === 'video' && ( str_contains( $path, '9x16' ) || str_contains( $lab, '9x16' ) || str_contains( $lab, 'social reel' ) ) ) {
					$tag = ' [9x16-reel]';
				}
				$lines[] = (string) $id . ' | ' . (string) ( $item['product'] ?? '' ) . ' | ' . (string) ( $item['label'] ?? '' ) . $tag;
			}
			if ( $lines === array() ) {
				foreach ( $pool as $id => $item ) {
					if ( ! is_array( $item ) ) {
						continue;
					}
					$path = strtolower( (string) ( $item['path'] ?? '' ) );
					$lab  = strtolower( (string) ( $item['label'] ?? '' ) );
					$tag  = '';
					if ( $kind === 'video' && ( str_contains( $path, '9x16' ) || str_contains( $lab, '9x16' ) || str_contains( $lab, 'social reel' ) ) ) {
						$tag = ' [9x16-reel]';
					}
					$lines[] = (string) $id . ' | ' . (string) ( $item['product'] ?? '' ) . ' | ' . (string) ( $item['label'] ?? '' ) . $tag;
				}
			}
			$picked_id = self::pick_catalog_id_for_section(
				$kind,
				$region !== '' ? $region : 'site',
				$section_title,
				$section_html,
				$focus_keyword,
				$article_title,
				$lines,
				$prefer_vertical
			);
			if ( is_wp_error( $picked_id ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => $picked_id->get_error_message() ), 500 );
				return;
			}
			$asset = $pool[ (string) $picked_id ] ?? null;
			if ( ! is_array( $asset ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Picked catalog id was not in the region pool' ), 500 );
				return;
			}
			$alt     = $section_title !== '' ? $section_title : (string) ( $asset['label'] ?? 'Hunter Douglas' );
			$caption = (string) ( $asset['label'] ?? '' );
			Neo_Pulse_App_Openrouter_Attribution::push_site( $site );
			try {
				$media = Neo_Pulse_App_Hd_Sitemap_Wp::ensure_media( $site, $asset, $ref, $alt, $caption );
			} finally {
				Neo_Pulse_App_Openrouter_Attribution::pop_site();
			}
			if ( is_wp_error( $media ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => $media->get_error_message() ), 500 );
				return;
			}
			$markup = $kind === 'photo'
				? self::section_photo_markup( $media, $alt, $caption )
				: self::section_video_markup( $media, $caption, $site, $asset );
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'        => true,
					'kind'      => $kind,
					'source'    => 'hunter-douglas',
					'mediaId'   => (int) ( $media['id'] ?? 0 ),
					'mediaUrl'  => (string) ( $media['url'] ?? '' ),
					'catalogId' => (string) $picked_id,
					'label'     => (string) ( $asset['label'] ?? '' ),
					'markup'    => $markup,
				)
			);
			return;
		}

		self::place_section_media_from_site_library(
			$site,
			$kind,
			$section_title,
			$section_html,
			$focus_keyword,
			$article_title,
			$prefer_vertical
		);
	}

	/**
	 * Fallback: pick one attachment already on the dealer site (internal only).
	 *
	 * @param array<string,mixed> $site
	 */
	private static function place_section_media_from_site_library(
		array $site,
		string $kind,
		string $section_title,
		string $section_html,
		string $focus_keyword,
		string $article_title,
		bool $prefer_vertical
	): void {
		$media_type = $kind === 'video' ? 'video' : 'image';
		$list       = Neo_Pulse_App_Wp_Media::list_media(
			array(
				'siteUrl'     => (string) ( $site['siteUrl'] ?? '' ),
				'username'    => (string) ( $site['username'] ?? '' ),
				'appPassword' => (string) ( $site['appPassword'] ?? '' ),
				'maxItems'    => 120,
				'mediaType'   => $media_type,
			)
		);
		if ( (int) ( $list[0] ?? 0 ) !== 200 || empty( $list[1]['success'] ) || empty( $list[1]['media'] ) || ! is_array( $list[1]['media'] ) ) {
			$err = is_array( $list[1] ?? null ) ? (string) ( $list[1]['error'] ?? '' ) : '';
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => $err !== '' ? $err : ( 'No internal ' . $kind . ' media found on this site (and Hunter Douglas catalog unavailable)' ),
				),
				500
			);
			return;
		}
		$lines = array();
		$by_id = array();
		foreach ( $list[1]['media'] as $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			$id = (string) (int) ( $item['id'] ?? 0 );
			if ( $id === '0' ) {
				continue;
			}
			$by_id[ $id ] = $item;
			$lines[]      = $id . ' | ' . (string) ( $item['title'] ?? '' ) . ' | ' . (string) ( $item['alt'] ?? $item['caption'] ?? '' );
		}
		if ( $lines === array() ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Site media library returned no usable ' . $kind . ' items' ), 500 );
			return;
		}
		$picked_id = self::pick_catalog_id_for_section(
			$kind,
			'site-library',
			$section_title,
			$section_html,
			$focus_keyword,
			$article_title,
			$lines,
			$prefer_vertical
		);
		if ( is_wp_error( $picked_id ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => $picked_id->get_error_message() ), 500 );
			return;
		}
		$item = $by_id[ (string) $picked_id ] ?? null;
		if ( ! is_array( $item ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Picked media id was not in the site library list' ), 500 );
			return;
		}
		$media = array(
			'id'  => (int) ( $item['id'] ?? 0 ),
			'url' => (string) ( $item['sourceUrl'] ?? '' ),
		);
		if ( $media['id'] < 1 || $media['url'] === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Picked site media is missing id or url' ), 500 );
			return;
		}
		$alt     = $section_title !== '' ? $section_title : (string) ( $item['alt'] ?? $item['title'] ?? 'Site media' );
		$caption = (string) ( $item['caption'] ?? $item['title'] ?? '' );
		$markup  = $kind === 'photo'
			? self::section_photo_markup( $media, $alt, $caption )
			: self::section_video_markup(
				$media,
				$caption,
				$site,
				array( 'label' => (string) ( $item['title'] ?? $caption ) )
			);
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'        => true,
				'kind'      => $kind,
				'source'    => 'site-library',
				'mediaId'   => $media['id'],
				'mediaUrl'  => $media['url'],
				'catalogId' => (string) $picked_id,
				'label'     => (string) ( $item['title'] ?? '' ),
				'markup'    => $markup,
			)
		);
	}

	/**
	 * OpenRouter pick of one catalog / site-library media id for a section.
	 * Videos use a lenient semantic match against the full Hunter Douglas repo list.
	 *
	 * @param list<string> $lines
	 * @return string|WP_Error catalog id
	 */
	private static function pick_catalog_id_for_section(
		string $kind,
		string $region,
		string $section_title,
		string $section_html,
		string $focus_keyword,
		string $article_title,
		array $lines,
		bool $prefer_vertical
	) {
		$key = Neo_Pulse_App_Secrets::openrouter_api_key();
		if ( $key === '' ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter API key is not configured on the server' );
		}
		$allowed = array();
		foreach ( $lines as $line ) {
			$parts = explode( '|', (string) $line, 2 );
			$cid   = trim( (string) ( $parts[0] ?? '' ) );
			if ( $cid !== '' ) {
				$allowed[ $cid ] = true;
			}
		}
		if ( $allowed === array() ) {
			return new WP_Error( 'neo-pulse_hd_pick', 'Catalog list is empty' );
		}

		$from_site = $region === 'site-library';
		$limit     = $kind === 'video' ? 280 : 180;
		$catalog   = implode( "\n", array_slice( $lines, 0, $limit ) );
		if ( $kind === 'video' ) {
			$system = $from_site
				? 'You match one internal WordPress site-library video to a blog section with intelligent, LENIENT semantic fit.'
				: 'You match one Hunter Douglas catalog video to a blog section with intelligent, LENIENT semantic fit. Use the full dealer video repo.';
			$system .= ' Always pick exactly one id from the catalog. Never invent an id. Never refuse and never return an empty id.'
				. ' Good enough beats perfect: same product family, window-treatment type, room, feature (motorization, skylight, blackout, cordless, sheer), or topic adjacency is enough.'
				. ' Prefer landscape / non-[9x16-reel] when several are close; a [9x16-reel] is still valid when it is the best topical match.'
				. ' Return JSON only: {"id":"CATALOG_ID","reason":"short"}';
		} else {
			$system = $from_site
				? 'You pick one internal site-library photo already hosted on the dealer WordPress media library for a single blog section. Never invent an id. Prefer product and topic fit to the section.'
				: 'You pick one Hunter Douglas photo from the dealer catalog for a single blog section. Internal catalog assets only. Never invent an id. Prefer product fit to the section topic.';
			$system .= ( $prefer_vertical ? ' Prefer Vertical blinds / Skyline / Vertiglide / vertical panel products when they appear in the list.' : '' )
				. ' Return JSON only: {"id":"CATALOG_ID","reason":"short"}';
		}
		$user = 'REGION: ' . $region . "\n"
			. 'ARTICLE: ' . ( $article_title !== '' ? $article_title : '(untitled)' ) . "\n"
			. 'FOCUS KEYWORD: ' . ( $focus_keyword !== '' ? $focus_keyword : '(none)' ) . "\n"
			. 'SECTION H2: ' . ( $section_title !== '' ? $section_title : '(none)' ) . "\n"
			. "SECTION HTML:\n" . mb_substr( $section_html, 0, 4000 ) . "\n\n"
			. 'CATALOG (id | product | label):' . "\n" . $catalog . "\n\n"
			. 'Pick exactly one id from the catalog list.';

		// Videos need semantic ranking (research); photos stay on the image category model.
		$model_category = $kind === 'video'
			? Neo_Pulse_App_Openrouter_Agent_Models::CATEGORY_RESEARCH
			: Neo_Pulse_App_Openrouter_Agent_Models::CATEGORY_IMAGE;
		$id             = self::openrouter_pick_catalog_id( $key, $model_category, $system, $user );
		if ( is_wp_error( $id ) ) {
			return $id;
		}
		if ( isset( $allowed[ $id ] ) ) {
			return $id;
		}

		// Repair pass: force an exact id from the allowed set (no invented tokens).
		$allowed_ids = array_keys( $allowed );
		$repair_sys  = 'You must return JSON {"id":"EXACT_ID"} where EXACT_ID is copied verbatim from the allowed id list. Never invent. Never empty.';
		$repair_user = 'SECTION H2: ' . ( $section_title !== '' ? $section_title : '(none)' ) . "\n"
			. 'FOCUS KEYWORD: ' . ( $focus_keyword !== '' ? $focus_keyword : '(none)' ) . "\n"
			. "Prior pick was invalid. Choose the closest topical id from this allowed list:\n"
			. implode( "\n", array_slice( $allowed_ids, 0, $limit ) );
		$repaired = self::openrouter_pick_catalog_id( $key, $model_category, $repair_sys, $repair_user );
		if ( is_wp_error( $repaired ) ) {
			return $repaired;
		}
		if ( ! isset( $allowed[ $repaired ] ) ) {
			return new WP_Error( 'neo-pulse_hd_pick', 'OpenRouter returned a catalog id that is not in the video/photo list' );
		}
		return $repaired;
	}

	/**
	 * @return string|WP_Error
	 */
	private static function openrouter_pick_catalog_id(
		string $api_key,
		string $model_category,
		string $system,
		string $user
	) {
		$res = wp_remote_post(
			'https://openrouter.ai/api/v1/chat/completions',
			array(
				'timeout' => 120,
				'headers' => Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key ),
				'body'    => wp_json_encode(
					array(
						'model'           => Neo_Pulse_App_Openrouter_Agent_Models::resolve( $model_category ),
						'temperature'     => $model_category === Neo_Pulse_App_Openrouter_Agent_Models::CATEGORY_RESEARCH ? 0.2 : 0,
						'response_format' => array( 'type' => 'json_object' ),
						'messages'        => array(
							array( 'role' => 'system', 'content' => $system ),
							array( 'role' => 'user', 'content' => $user ),
						),
					)
				),
			)
		);
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		if ( $code < 200 || $code >= 300 ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter HTTP ' . $code );
		}
		$decoded = json_decode( (string) wp_remote_retrieve_body( $res ), true );
		$json    = json_decode( (string) ( $decoded['choices'][0]['message']['content'] ?? '' ), true );
		$id      = is_array( $json ) ? trim( (string) ( $json['id'] ?? '' ) ) : '';
		if ( $id === '' ) {
			return new WP_Error( 'neo-pulse_hd_pick', 'OpenRouter did not return a catalog id' );
		}
		return $id;
	}

	/**
	 * @param array{id:int,url:string} $media
	 */
	private static function section_photo_markup( array $media, string $alt, string $caption ): string {
		$caption = trim( $caption );
		$figure  = '<figure class="wp-block-image size-large"><img src="' . esc_url( $media['url'] ) . '" alt="' . esc_attr( $alt ) . '" class="wp-image-' . (int) $media['id'] . '"/>'
			. ( $caption !== '' ? '<figcaption class="wp-element-caption">' . esc_html( $caption ) . '</figcaption>' : '' ) . '</figure>';
		return '<!-- wp:image {"id":' . (int) $media['id'] . ',"sizeSlug":"large"} -->' . "\n" . $figure . "\n" . '<!-- /wp:image -->';
	}

	/**
	 * @param array{id:int,url:string} $media
	 * @param array<string,mixed>      $site
	 * @param array<string,mixed>      $video
	 */
	private static function section_video_markup( array $media, string $caption, array $site, array $video ): string {
		$caption = trim( $caption );
		$figure  = '<figure class="wp-block-video"><video controls preload="metadata" style="max-height:540px;width:auto;max-width:100%;margin:0 auto;display:block;" src="' . esc_url( $media['url'] ) . '"></video>'
			. ( $caption !== '' ? '<figcaption class="wp-element-caption">' . esc_html( $caption ) . '</figcaption>' : '' ) . '</figure>';
		$schema  = array(
			'@context'    => 'https://schema.org',
			'@type'       => 'VideoObject',
			'name'        => (string) ( $video['label'] ?? ( $caption !== '' ? $caption : 'Hunter Douglas Product Video' ) ),
			'description' => $caption !== '' ? $caption : (string) ( $video['label'] ?? 'Hunter Douglas product demonstration video.' ),
			'contentUrl'  => (string) $media['url'],
			'uploadDate'  => gmdate( 'Y-m-d' ),
			'publisher'   => array(
				'@type' => 'Organization',
				'name'  => (string) ( $site['name'] ?? '' ),
				'url'   => (string) ( $site['siteUrl'] ?? '' ),
			),
		);
		$json = '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) . '</script>';
		return '<!-- wp:video {"id":' . (int) $media['id'] . '} -->' . "\n" . $figure . "\n" . '<!-- /wp:video -->' . "\n" . '<!-- wp:html -->' . "\n" . $json . "\n" . '<!-- /wp:html -->';
	}

	/** GET /api/hunter-douglas-sitemap-optimizer/catalog?country=Canada|United States */
	private static function send_catalog_prompt_block(): void {
		$country = isset( $_GET['country'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['country'] ) ) : '';
		$region  = Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( array( 'serviceCountry' => $country ) );
		if ( $region === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Hunter Douglas catalog needs country Canada or United States.' ), 400 );
			return;
		}
		$block = Neo_Pulse_App_Hd_Sitemap_Catalog::prompt_block( $region );
		if ( is_wp_error( $block ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => $block->get_error_message() ), 500 );
			return;
		}
		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'region' => $region, 'block' => $block ) );
	}
}
