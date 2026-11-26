<?php
/**
 * NAP contact link check: scan entire site content, normalize tel/mailto, apply via WP REST.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline {

	/** Technical / non-visitor REST types skipped on whole-site scan. */
	private const SKIP_TYPES = array(
		'attachment',
		'revision',
		'nav_menu_item',
		'custom_css',
		'customize_changeset',
		'oembed_cache',
		'user_request',
		'wp_block',
		'wp_template',
		'wp_template_part',
		'wp_global_styles',
		'wp_navigation',
		'wp_font_family',
		'wp_font_face',
		'elementor_library',
		'e-floating-buttons',
		'e-landing-page',
	);

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>|WP_Error
	 */
	public static function run( array $site ) {
		$posts = self::fetch_published_content( $site );
		if ( is_wp_error( $posts ) ) {
			return $posts;
		}
		$profile = self::build_profile( $site );
		if ( $profile['phones'] === array() && $profile['emails'] === array() ) {
			return new WP_Error( 'neo-pulse_nap_links_nap', 'Site is missing NAP phones and emails' );
		}

		$applied = array();
		$failed  = array();
		$scanned = 0;
		$issues  = 0;

		foreach ( $posts as $post ) {
			++$scanned;
			$content = (string) ( $post['content'] ?? '' );
			$fixed   = self::fix_content( $content, $profile );
			if ( empty( $fixed['issues'] ) || $fixed['html'] === $content ) {
				continue;
			}
			$issues += count( $fixed['issues'] );
			$write   = self::update_post_content( $site, $post, $fixed['html'] );
			if ( is_wp_error( $write ) ) {
				$failed[] = array(
					'postId' => (int) ( $post['id'] ?? 0 ),
					'url'    => (string) ( $post['url'] ?? '' ),
					'error'  => $write->get_error_message(),
				);
				continue;
			}
			$applied[] = array(
				'postId'     => (int) ( $post['id'] ?? 0 ),
				'url'        => (string) ( $post['url'] ?? '' ),
				'title'      => (string) ( $post['title'] ?? '' ),
				'issueCount' => count( $fixed['issues'] ),
				'issues'     => $fixed['issues'],
			);
		}

		return array(
			'siteId'     => (string) ( $site['id'] ?? '' ),
			'postCount'  => count( $posts ),
			'scanned'    => $scanned,
			'issueCount' => $issues,
			'applied'    => $applied,
			'failed'     => $failed,
			// Clean when nothing failed (already good, or all fixes wrote).
			'goalMet'    => $failed === array(),
		);
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array{phones:array<string,string>,emails:array<string,true>}
	 */
	public static function build_profile( array $site ): array {
		$phones = array();
		$emails = array();
		$locs   = array();
		if ( isset( $site['locations'] ) && is_array( $site['locations'] ) ) {
			$locs = array_merge( $locs, $site['locations'] );
		}
		$nap = isset( $site['napInfo'] ) && is_array( $site['napInfo'] ) ? $site['napInfo'] : array();
		if ( isset( $nap['locations'] ) && is_array( $nap['locations'] ) ) {
			$locs = array_merge( $locs, $nap['locations'] );
		}
		foreach ( $locs as $loc ) {
			if ( ! is_array( $loc ) ) {
				continue;
			}
			$phone = trim( (string) ( $loc['phone'] ?? '' ) );
			$email = strtolower( trim( (string) ( $loc['email'] ?? '' ) ) );
			$e164  = self::to_e164_tel( $phone );
			if ( $e164 ) {
				$key = self::phone_digits( $e164 );
				if ( $key !== '' && ! isset( $phones[ $key ] ) ) {
					$phones[ $key ] = $phone !== '' ? $phone : substr( $e164, 4 );
				}
			}
			if ( $email !== '' && str_contains( $email, '@' ) ) {
				$emails[ $email ] = true;
			}
		}
		return array(
			'phones' => $phones,
			'emails' => $emails,
		);
	}

	/**
	 * @param array{phones:array<string,string>,emails:array<string,true>} $profile
	 * @return array{html:string,issues:array<int,array<string,string>>}
	 */
	public static function fix_content( string $html, array $profile ): array {
		$issues = array();
		if ( $html === '' ) {
			return array( 'html' => $html, 'issues' => $issues );
		}

		$html = (string) preg_replace_callback(
			'/href=(["\'])(tel:[^"\']+)\1/i',
			static function ( $m ) use ( $profile, &$issues ) {
				$href = $m[2];
				$e164 = self::to_e164_tel( $href );
				if ( ! $e164 ) {
					return $m[0];
				}
				$key = self::phone_digits( $e164 );
				if ( ! isset( $profile['phones'][ $key ] ) ) {
					return $m[0];
				}
				if ( $href === $e164 ) {
					return $m[0];
				}
				$issues[] = array(
					'type'  => 'bad_tel_href',
					'found' => $href,
					'want'  => $e164,
				);
				return 'href=' . $m[1] . $e164 . $m[1];
			},
			$html
		);

		$parts = preg_split( '/(<a\b[^>]*>[\s\S]*?<\/a>)/i', $html, -1, PREG_SPLIT_DELIM_CAPTURE );
		if ( ! is_array( $parts ) ) {
			return array( 'html' => $html, 'issues' => $issues );
		}
		$out = '';
		foreach ( $parts as $part ) {
			if ( $part === '' ) {
				continue;
			}
			if ( preg_match( '/^<a\b/i', $part ) ) {
				$out .= $part;
				continue;
			}
			$chunk = (string) preg_replace_callback(
				'/(?:\+?1[\s.\-]?)?(?:\(?\d{3}\)?[\s.\-]?)\d{3}[\s.\-]?\d{4}\b/',
				static function ( $m ) use ( $profile, &$issues ) {
					$raw  = $m[0];
					$e164 = self::to_e164_tel( $raw );
					if ( ! $e164 ) {
						return $raw;
					}
					$key = self::phone_digits( $e164 );
					if ( ! isset( $profile['phones'][ $key ] ) ) {
						return $raw;
					}
					$display  = $profile['phones'][ $key ];
					$issues[] = array(
						'type'  => 'bare_phone',
						'found' => $raw,
						'want'  => $e164,
					);
					return '<a href="' . esc_attr( $e164 ) . '">' . esc_html( $display ) . '</a>';
				},
				$part
			);
			$chunk = (string) preg_replace_callback(
				'/\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/',
				static function ( $m ) use ( &$issues ) {
					$email    = $m[0];
					$want     = 'mailto:' . $email;
					$issues[] = array(
						'type'  => 'bare_email',
						'found' => $email,
						'want'  => $want,
					);
					return '<a href="' . esc_attr( $want ) . '">' . esc_html( $email ) . '</a>';
				},
				$chunk
			);
			$out .= $chunk;
		}

		return array( 'html' => $out, 'issues' => $issues );
	}

	/**
	 * Published visitor content across posts, pages, and public CPTs.
	 *
	 * @param array<string,mixed> $site
	 * @return array<int,array{id:int,url:string,title:string,content:string,status:string,type:string,restBase:string}>|WP_Error
	 */
	private static function fetch_published_content( array $site ) {
		$site_url     = trim( (string) ( $site['siteUrl'] ?? '' ) );
		$username     = trim( (string) ( $site['username'] ?? '' ) );
		$app_password = (string) ( $site['appPassword'] ?? '' );
		if ( $site_url === '' || $username === '' || $app_password === '' ) {
			return new WP_Error( 'neo-pulse_nap_links_auth', 'Site is missing WordPress credentials' );
		}
		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$types      = self::list_content_types( $normalized, $username, $app_password );
		if ( is_wp_error( $types ) ) {
			return $types;
		}
		$out = array();
		foreach ( $types as $type_row ) {
			$name      = (string) ( $type_row['name'] ?? '' );
			$rest_base = (string) ( $type_row['restBase'] ?? '' );
			if ( $name === '' || $rest_base === '' ) {
				continue;
			}
			$batch = self::fetch_collection( $normalized, $username, $app_password, $name, $rest_base );
			if ( is_wp_error( $batch ) ) {
				return $batch;
			}
			foreach ( $batch as $row ) {
				$out[] = $row;
			}
		}
		return $out;
	}

	/**
	 * @return array<int,array{name:string,restBase:string}>|WP_Error
	 */
	private static function list_content_types( string $normalized, string $username, string $app_password ) {
		$res = Neo_Pulse_App_Wp_Rest_Client::request(
			'GET',
			$normalized . '/wp-json/wp/v2/types',
			$username,
			$app_password,
			array( 'timeout' => 30 )
		);
		if ( ! empty( $res['is_wp_error'] ) ) {
			return new WP_Error( 'neo-pulse_nap_links_fetch', (string) ( $res['error'] ?? 'WordPress types request failed' ) );
		}
		$status = (int) ( $res['status'] ?? 0 );
		if ( $status < 200 || $status >= 300 || ! is_array( $res['body'] ) ) {
			return array(
				array(
					'name'     => 'post',
					'restBase' => 'posts',
				),
				array(
					'name'     => 'page',
					'restBase' => 'pages',
				),
			);
		}
		$out = array();
		foreach ( $res['body'] as $name => $info ) {
			$name = (string) $name;
			if ( $name === '' || in_array( $name, self::SKIP_TYPES, true ) ) {
				continue;
			}
			$rest_base = is_array( $info ) && ! empty( $info['rest_base'] ) ? (string) $info['rest_base'] : $name;
			if ( $rest_base === '' || strpos( $rest_base, '(' ) !== false || strpos( $rest_base, '?P<' ) !== false ) {
				continue;
			}
			$out[] = array(
				'name'     => $name,
				'restBase' => $rest_base,
			);
		}
		if ( $out === array() ) {
			return array(
				array(
					'name'     => 'post',
					'restBase' => 'posts',
				),
				array(
					'name'     => 'page',
					'restBase' => 'pages',
				),
			);
		}
		return $out;
	}

	/**
	 * @return array<int,array{id:int,url:string,title:string,content:string,status:string,type:string,restBase:string}>|WP_Error
	 */
	private static function fetch_collection( string $normalized, string $username, string $app_password, string $type_name, string $rest_base ) {
		$page = 1;
		$out  = array();
		while ( $page <= 50 ) {
			$url = $normalized . '/wp-json/wp/v2/' . rawurlencode( $rest_base ) . '?status=publish&per_page=50&page=' . $page . '&context=edit&_fields=id,link,title,content,status,type';
			$res = Neo_Pulse_App_Wp_Rest_Client::request( 'GET', $url, $username, $app_password, array( 'timeout' => 60 ) );
			if ( ! empty( $res['is_wp_error'] ) ) {
				return new WP_Error( 'neo-pulse_nap_links_fetch', (string) ( $res['error'] ?? 'WordPress request failed' ) );
			}
			$status = (int) ( $res['status'] ?? 0 );
			if ( $status === 400 || $status === 401 || $status === 403 || $status === 404 ) {
				break;
			}
			if ( $status < 200 || $status >= 300 ) {
				return new WP_Error( 'neo-pulse_nap_links_fetch', 'WordPress ' . $rest_base . ' request failed (HTTP ' . $status . ')' );
			}
			$body = $res['body'];
			if ( ! is_array( $body ) || $body === array() ) {
				break;
			}
			foreach ( $body as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$id = (int) ( $row['id'] ?? 0 );
				if ( $id <= 0 ) {
					continue;
				}
				$title = '';
				if ( isset( $row['title'] ) && is_array( $row['title'] ) ) {
					$title = (string) ( $row['title']['rendered'] ?? '' );
				} elseif ( isset( $row['title'] ) ) {
					$title = (string) $row['title'];
				}
				$content = '';
				if ( isset( $row['content'] ) && is_array( $row['content'] ) ) {
					$content = (string) ( $row['content']['raw'] ?? $row['content']['rendered'] ?? '' );
				} elseif ( isset( $row['content'] ) ) {
					$content = (string) $row['content'];
				}
				$out[] = array(
					'id'       => $id,
					'url'      => (string) ( $row['link'] ?? '' ),
					'title'    => wp_strip_all_tags( $title ),
					'content'  => $content,
					'status'   => (string) ( $row['status'] ?? 'publish' ),
					'type'     => (string) ( $row['type'] ?? $type_name ),
					'restBase' => $rest_base,
				);
			}
			if ( count( $body ) < 50 ) {
				break;
			}
			++$page;
		}
		return $out;
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $post
	 * @return true|WP_Error
	 */
	private static function update_post_content( array $site, array $post, string $content ) {
		$site_url     = trim( (string) ( $site['siteUrl'] ?? '' ) );
		$username     = trim( (string) ( $site['username'] ?? '' ) );
		$app_password = (string) ( $site['appPassword'] ?? '' );
		$post_id      = (int) ( $post['id'] ?? 0 );
		$title        = (string) ( $post['title'] ?? '' );
		$post_type    = (string) ( $post['type'] ?? 'post' );
		$rest_base    = (string) ( $post['restBase'] ?? '' );
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_nap_links_update', 'Missing post id' );
		}
		if ( $post_type === '' ) {
			$post_type = 'post';
		}
		$payload = array(
			'siteUrl'     => $site_url,
			'username'    => $username,
			'appPassword' => $app_password,
			'postId'      => $post_id,
			'title'       => $title !== '' ? $title : ( $post_type . ' ' . $post_id ),
			'content'     => $content,
			'postType'    => $post_type,
		);
		if ( $rest_base !== '' ) {
			$payload['postTypeEndpoint'] = $rest_base;
		}
		$result = Neo_Pulse_App_Wp_Post_Crud::update_post( $payload );
		$code   = (int) ( $result[0] ?? 500 );
		$body   = is_array( $result[1] ?? null ) ? $result[1] : array();
		if ( $code < 200 || $code >= 300 || empty( $body['success'] ) ) {
			$err = (string) ( $body['error'] ?? ( 'WordPress update failed (HTTP ' . $code . ')' ) );
			return new WP_Error( 'neo-pulse_nap_links_update', $err );
		}
		return true;
	}

	public static function phone_digits( string $value ): string {
		return preg_replace( '/\D+/', '', $value ) ?? '';
	}

	public static function to_e164_tel( string $value ): ?string {
		$digits = self::phone_digits( $value );
		if ( strlen( $digits ) === 10 ) {
			$digits = '1' . $digits;
		}
		if ( strlen( $digits ) === 11 && str_starts_with( $digits, '1' ) ) {
			return 'tel:+' . $digits;
		}
		return null;
	}
}
