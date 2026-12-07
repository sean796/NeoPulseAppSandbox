<?php
/**
 * One page: OpenRouter page plan, validate, apply surgical edits, Hunter Douglas photos, videos, and spec guide PDF links over REST.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Worker {

	/**
	 * Region context shared by every page in a run.
	 *
	 * @return array<string,mixed>|WP_Error
	 */
	public static function context( string $region ) {
		$catalog = Neo_Pulse_App_Hd_Sitemap_Catalog::catalog( $region );
		if ( is_wp_error( $catalog ) ) {
			return $catalog;
		}
		$photos = Neo_Pulse_App_Hd_Sitemap_Catalog::photos( $region );
		if ( is_wp_error( $photos ) ) {
			return $photos;
		}
		$ref = Neo_Pulse_App_Hd_Sitemap_Catalog::photo_ref();
		if ( $photos === array() || $ref === '' ) {
			return new WP_Error( 'neo-pulse_hd_catalog', 'Hunter Douglas photo index has no ' . $region . ' photos' );
		}
		$folder = Neo_Pulse_App_Hd_Sitemap_Catalog::SKILL_FOLDER;
		$rules  = Neo_Pulse_App_Skill_Markdown::read( $folder, 'references/optimization-rules.md', 'neo-pulse_hd_rules' );
		if ( is_wp_error( $rules ) ) {
			return $rules;
		}
		$schema = Neo_Pulse_App_Skill_Markdown::read( $folder, 'assets/page-plan.schema.json', 'neo-pulse_hd_rules' );
		if ( is_wp_error( $schema ) ) {
			return $schema;
		}
		$videos = Neo_Pulse_App_Hd_Sitemap_Catalog::videos( $region );
		if ( is_wp_error( $videos ) ) {
			return $videos;
		}
		$by_id = array();
		$lines = array();
		foreach ( $photos as $photo ) {
			$by_id[ (string) $photo['id'] ] = $photo;
			$lines[] = $photo['id'] . ' | ' . $photo['category'] . ' / ' . $photo['product'] . ' | ' . $photo['label'];
		}
		$video_by_id = array();
		$video_lines = array();
		foreach ( $videos as $video ) {
			$video_by_id[ (string) $video['id'] ] = $video;
			$video_lines[] = $video['id'] . ' | ' . $video['product'] . ' | ' . $video['label'];
		}
		$guide_by_id = array();
		foreach ( (array) ( $catalog['guides'] ?? array() ) as $guide ) {
			$guide_by_id[ (string) $guide['id'] ] = array(
				'path'  => (string) $guide['path'],
				'label' => pathinfo( (string) $guide['file'], PATHINFO_FILENAME ),
			);
		}
		$system = "You optimize live Hunter Douglas dealer pages with surgical edits, photo and video placements, and spec guide PDF links.\n\n"
			. Neo_Pulse_App_Window_Treatments_Vertical_Inject::live_prompt_text() . "\n\n"
			. $rules . "\n\nReturn only one JSON object matching this schema:\n" . $schema;
		return array(
			'region'    => $region,
			'ref'       => $ref,
			'photos'    => $by_id,
			'videos'    => $video_by_id,
			'guides'    => $guide_by_id,
			'system'    => $system,
			'catalog'   => wp_json_encode( $catalog['guides'] ?? array() ),
			'list'      => implode( "\n", $lines ),
			'videoList' => implode( "\n", $video_lines ),
		);
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $page Inventory row.
	 * @param array<string,mixed> $ctx  From context().
	 * @return array<string,mixed> Report row.
	 */
	public static function optimize_page( array $site, array $page, array $ctx ): array {
		$row  = array(
			'url'      => (string) $page['url'],
			'title'    => (string) $page['title'],
			'postType' => (string) $page['postType'],
			'status'   => 'error',
			'edits'    => array(),
			'photos'   => array(),
			'summary'  => '',
		);
		if ( (int) $page['postId'] <= 0 ) {
			$row['summary'] = 'No published ' . $page['postType'] . ' on the site has this sitemap URL';
			return $row;
		}
		$live = Neo_Pulse_App_Hd_Sitemap_Wp::read_page( $site, (string) $page['restBase'], (int) $page['postId'] );
		if ( is_wp_error( $live ) ) {
			$row['summary'] = $live->get_error_message();
			return $row;
		}
		$html = $live['content'];
		$plan = self::plan( $site, $page, $html, $ctx );
		if ( is_wp_error( $plan ) ) {
			$row['summary'] = $plan->get_error_message();
			return $row;
		}
		$errors = self::validate_plan( $plan, $ctx );
		if ( $errors !== array() ) {
			$row['summary'] = 'Plan rejected: ' . implode( '; ', $errors );
			return $row;
		}
		$row['summary'] = (string) $plan['summary'];
		foreach ( $plan['edits'] as $edit ) {
			$at = strpos( $html, (string) $edit['find'] );
			if ( $at !== false ) {
				$html = substr_replace( $html, (string) $edit['replace'], $at, strlen( (string) $edit['find'] ) );
			}
			$row['edits'][] = array( 'ruleId' => (string) $edit['ruleId'], 'reason' => (string) $edit['reason'] );
		}
		$fields = array();
		$photo_url = '';
		foreach ( $plan['photoPlacements'] as $placement ) {
			$photo = $ctx['photos'][ (string) $placement['photoId'] ];
			$media = Neo_Pulse_App_Hd_Sitemap_Wp::ensure_media( $site, $photo, (string) $ctx['ref'], (string) $placement['altText'], (string) $placement['caption'] );
			if ( is_wp_error( $media ) ) {
				$row['summary'] = $media->get_error_message();
				return $row;
			}
			if ( $photo_url === '' && ! empty( $media['url'] ) ) {
				$photo_url = (string) $media['url'];
			}
			if ( $placement['placement'] === 'featured' ) {
				$fields['featured_media'] = $media['id'];
			} else {
				$html = self::insert_after_h2( $html, (string) $placement['targetHeading'], self::figure( $html, $media, $placement ) );
			}
			$row['photos'][] = array( 'photoId' => (string) $placement['photoId'], 'placement' => (string) $placement['placement'], 'path' => (string) $photo['path'] );
		}
		foreach ( $plan['videoPlacements'] as $placement ) {
			$video = $ctx['videos'][ (string) $placement['videoId'] ];
			$media = Neo_Pulse_App_Hd_Sitemap_Wp::ensure_media( $site, $video, (string) $ctx['ref'], '', (string) $placement['caption'] );
			if ( is_wp_error( $media ) ) {
				$row['summary'] = $media->get_error_message();
				return $row;
			}
			$html            = self::insert_after_h2( $html, (string) $placement['targetHeading'], self::video( $html, $media, (string) $placement['caption'], $site, $video, $photo_url ) );
			$row['photos'][] = array( 'photoId' => (string) $placement['videoId'], 'placement' => 'video', 'path' => (string) $video['path'] );
		}
		foreach ( $plan['pdfLinks'] as $link ) {
			$guide = $ctx['guides'][ (string) $link['guideId'] ];
			$media = Neo_Pulse_App_Hd_Sitemap_Wp::ensure_media( $site, $guide, (string) $ctx['ref'], '', '' );
			if ( is_wp_error( $media ) ) {
				$row['summary'] = $media->get_error_message();
				return $row;
			}
			$anchor          = '<p><a href="' . esc_url( $media['url'] ) . '" target="_blank" rel="noopener">' . esc_html( (string) $link['linkText'] ) . '</a></p>';
			$anchor          = strpos( $html, '<!-- wp:' ) === false ? $anchor : "<!-- wp:paragraph -->\n" . $anchor . "\n<!-- /wp:paragraph -->";
			$html            = self::insert_after_h2( $html, (string) $link['targetHeading'], $anchor );
			$row['photos'][] = array( 'photoId' => (string) $link['guideId'], 'placement' => 'pdf', 'path' => (string) $guide['path'] );
		}
		if ( $html !== $live['content'] ) {
			$fields['content'] = $html;
		}
		if ( $fields === array() ) {
			$row['status'] = 'unchanged';
			return $row;
		}
		$saved = Neo_Pulse_App_Hd_Sitemap_Wp::update_page( $site, (string) $page['restBase'], (int) $page['postId'], $fields );
		if ( is_wp_error( $saved ) ) {
			$row['summary'] = $saved->get_error_message();
			return $row;
		}
		$row['status'] = 'updated';
		return $row;
	}

	/**
	 * Mirrors skills/hunter-douglas-sitemap-optimizer/scripts/lib/validate-plan.mjs.
	 *
	 * @param array<string,mixed> $plan
	 * @param array<string,mixed> $ctx
	 * @return array<int,string>
	 */
	public static function validate_plan( array $plan, array $ctx ): array {
		$lists  = array(
			'photoPlacements' => array( 'photoId', 'photos', 'photo' ),
			'videoPlacements' => array( 'videoId', 'videos', 'video' ),
			'pdfLinks'        => array( 'guideId', 'guides', 'spec guide' ),
		);
		$errors = array();
		if ( ! isset( $plan['edits'] ) || ! is_array( $plan['edits'] ) ) {
			$errors[] = 'edits must be an array';
		}
		foreach ( array_keys( $lists ) as $list ) {
			if ( ! isset( $plan[ $list ] ) || ! is_array( $plan[ $list ] ) ) {
				$errors[] = $list . ' must be an array';
			}
		}
		if ( ! isset( $plan['summary'] ) || ! is_string( $plan['summary'] ) ) {
			$errors[] = 'summary must be a string';
		}
		if ( $errors !== array() ) {
			return $errors;
		}
		foreach ( $lists as $list => list( $key, $index, $noun ) ) {
			foreach ( $plan[ $list ] as $i => $item ) {
				if ( ! isset( $ctx[ $index ][ (string) ( $item[ $key ] ?? '' ) ] ) ) {
					$errors[] = "{$list}[$i].$key is not a {$ctx['region']} $noun in the index";
				}
			}
		}
		return $errors;
	}

	/**
	 * Insert markup after the H2 containing $heading, else after the first H2, else at the top.
	 */
	public static function insert_after_h2( string $html, string $heading, string $markup ): string {
		$at    = $heading !== '' ? strpos( $html, $heading ) : false;
		$open  = $at !== false ? strripos( substr( $html, 0, $at ), '<h2' ) : false;
		$close = $at !== false ? stripos( $html, '</h2>', $at ) : false;
		if ( $open === false || $close === false || stripos( substr( $html, $open, $at - $open ), '</h2>' ) !== false ) {
			$close = stripos( $html, '</h2>' );
		}
		if ( $close === false ) {
			return $markup . "\n" . $html;
		}
		$end   = $close + 5;
		$block = '<!-- /wp:heading -->';
		$rest  = ltrim( substr( $html, $end ) );
		if ( strpos( $rest, $block ) === 0 ) {
			$end = strpos( $html, $block, $end ) + strlen( $block );
		}
		return substr( $html, 0, $end ) . "\n" . $markup . "\n" . substr( $html, $end );
	}

	/**
	 * @param array{id:int,url:string} $media
	 * @param array<string,mixed>      $placement
	 */
	private static function figure( string $html, array $media, array $placement ): string {
		$caption = trim( (string) $placement['caption'] );
		$figure  = '<figure class="wp-block-image size-large"><img src="' . esc_url( $media['url'] ) . '" alt="' . esc_attr( (string) $placement['altText'] ) . '" class="wp-image-' . (int) $media['id'] . '"/>'
			. ( $caption !== '' ? '<figcaption class="wp-element-caption">' . esc_html( $caption ) . '</figcaption>' : '' ) . '</figure>';
		if ( strpos( $html, '<!-- wp:' ) === false ) {
			return $figure;
		}
		return '<!-- wp:image {"id":' . (int) $media['id'] . ',"sizeSlug":"large"} -->' . "\n" . $figure . "\n" . '<!-- /wp:image -->';
	}

	/**
	 * @param array{id:int,url:string} $media
	 * @param array<string,mixed>      $site
	 * @param array<string,mixed>      $video
	 */
	private static function video( string $html, array $media, string $caption, array $site = array(), array $video = array(), string $thumbnail_url = '' ): string {
		$caption = trim( $caption );
		$figure  = '<figure class="wp-block-video"><video controls preload="metadata" style="max-height:540px;width:auto;max-width:100%;margin:0 auto;display:block;" src="' . esc_url( $media['url'] ) . '"></video>'
			. ( $caption !== '' ? '<figcaption class="wp-element-caption">' . esc_html( $caption ) . '</figcaption>' : '' ) . '</figure>';
		$schema_obj = array(
			'@context'    => 'https://schema.org',
			'@type'       => 'VideoObject',
			'name'        => trim( (string) ( $video['label'] ?? '' ) ) !== '' ? (string) $video['label'] : ( $caption !== '' ? $caption : 'Hunter Douglas Product Video' ),
			'description' => $caption !== '' ? $caption : (string) ( $video['label'] ?? 'Hunter Douglas product demonstration video.' ),
			'contentUrl'  => (string) $media['url'],
			'uploadDate'  => gmdate( 'Y-m-d' ),
			'publisher'   => array(
				'@type' => 'Organization',
				'name'  => (string) ( $site['name'] ?? '' ),
				'url'   => (string) ( $site['siteUrl'] ?? '' ),
			),
		);
		if ( $thumbnail_url !== '' ) {
			$schema_obj['thumbnailUrl'] = $thumbnail_url;
		}
		$schema = '<script type="application/ld+json">' . wp_json_encode( $schema_obj, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) . '</script>';
		if ( strpos( $html, '<!-- wp:' ) === false ) {
			return $figure . "\n" . $schema;
		}
		return '<!-- wp:video {"id":' . (int) $media['id'] . '} -->' . "\n" . $figure . "\n" . '<!-- /wp:video -->' . "\n" . '<!-- wp:html -->' . "\n" . $schema . "\n" . '<!-- /wp:html -->';
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $page
	 * @param array<string,mixed> $ctx
	 * @return array<string,mixed>|WP_Error
	 */
	private static function plan( array $site, array $page, string $html, array $ctx ) {
		$country = $ctx['region'] === 'CA' ? 'Canada' : 'United States';
		$user    = 'DEALER: ' . (string) ( $site['name'] ?? '' ) . ' (' . (string) ( $site['siteUrl'] ?? '' ) . '), ' . $country . "\n"
			. 'REGION CATALOG (' . $ctx['region'] . ' 2026 specification guides):' . "\n" . $ctx['catalog'] . "\n\n"
			. 'REGION PHOTOS (id | category / product | label):' . "\n" . $ctx['list'] . "\n\n"
			. 'REGION VIDEOS (id | product | label):' . "\n" . $ctx['videoList'] . "\n\n"
			. 'PAGE: ' . $page['postType'] . ' | ' . $page['url'] . ' | ' . $page['title'] . "\n"
			. "LIVE HTML (find strings are exact substrings of this):\n" . $html . "\n\n"
			. 'TASK: Return the page plan JSON. Pick one ' . $ctx['region'] . ' photo (placement: "after_h2") and one ' . $ctx['region'] . ' video (prefer horizontal/landscape 16:9 over vertical 9x16 reels) that suit this page reasonably well, and place them under two DIFFERENT H2 sections. Add a spec guide PDF link (catalog guide id) only when this page is about that exact product (PD1); otherwise pdfLinks is empty. Use ' . $ctx['region'] . ' catalog facts. Cite a rule id on every edit.';
		return self::openrouter_json( $ctx['system'], $user );
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function openrouter_json( string $system, string $user ) {
		$key = Neo_Pulse_App_Secrets::openrouter_api_key();
		if ( $key === '' ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter API key is not configured on the server' );
		}
		$res = wp_remote_post(
			'https://openrouter.ai/api/v1/chat/completions',
			array(
				'timeout' => 180,
				'headers' => Neo_Pulse_App_Openrouter_Attribution::request_headers( $key ),
				'body'    => wp_json_encode(
					array(
						'model'           => Neo_Pulse_App_Openrouter_Agent_Models::resolve( 'blog' ),
						'temperature'     => 0,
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
		return is_array( $json ) ? $json : new WP_Error( 'neo-pulse_hd_plan_json', 'OpenRouter page plan was not valid JSON' );
	}
}
