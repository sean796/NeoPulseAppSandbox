<?php
/**
 * Mirror NEO Pulse Integrations sites to the private neo-pulse-data root (sites.json).
 *
 * App passwords live in sites-secrets.json (and optional NEO_PULSE_APP_SITES_JSON).
 * Public mirror APIs never return secret fields.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Sites_Sync {

	private const PRESERVED_INTEGRATION_FIELDS = array(
		'gbpLocationId',
		'ga4PropertyId',
		'googleAdsCustomerId',
		'semrushSiteAuditProjectId',
		'semrushPositionTrackingProjectId',
		'semrushPositionTrackingCampaignId',
		'wpEngineInstall',
		'wpEngineAccountId',
		'benchmarkCustomTag',
		'industryVertical',
		'clientLogoUrl',
		'clientLogoSource',
		'clientIconUrl',
		'clientLogoBoxTheme',
		'assignedAgentIds',
		'skillSchedules',
	);

	/** Fields preserved as arrays when omitted from a partial sync (not cast to string). */
	private const PRESERVED_ARRAY_FIELDS = array(
		'assignedAgentIds',
		'skillSchedules',
	);

	/**
	 * @param array<int,array<string,mixed>> $sites Site rows from browser.
	 * @param array<string,mixed>              $opts  activeSiteId optional.
	 * @return array{ok:bool,count:int}
	 */
	private const SECRET_FIELDS = array( 'appPassword', 'pluginAccessToken', 'slackIncomingWebhookUrl', 'openRouterApiKey' );

	/**
	 * Normalize a site URL to a bare host key (no www, lowercase).
	 *
	 * @param string $site_url Site URL.
	 * @return string
	 */
	public static function host_key( $site_url ) {
		$raw = trim( (string) $site_url );
		if ( $raw === '' ) {
			return '';
		}
		if ( ! preg_match( '#^https?://#i', $raw ) ) {
			$raw = 'https://' . $raw;
		}
		$host = wp_parse_url( $raw, PHP_URL_HOST );
		if ( ! is_string( $host ) || $host === '' ) {
			return '';
		}
		$host = strtolower( $host );
		return preg_replace( '/^www\./i', '', $host ) ?: $host;
	}

	/**
	 * Site credential rows from the server-only sites value.
	 *
	 * @return array<string,array<string,mixed>> keyed by site id.
	 */
	public static function env_credentials_by_id(): array {
		$raw = '';
		if ( defined( 'NEO_PULSE_APP_SITES_JSON' ) && NEO_PULSE_APP_SITES_JSON !== '' ) {
			$raw = (string) NEO_PULSE_APP_SITES_JSON;
		} else {
			$env = getenv( 'NEO_PULSE_APP_SITES_JSON' );
			$raw = is_string( $env ) ? $env : '';
		}
		if ( $raw === '' ) {
			return array();
		}
		$rows = json_decode( $raw, true );
		if ( ! is_array( $rows ) ) {
			return array();
		}
		$by_id = array();
		foreach ( $rows as $row ) {
			if ( is_array( $row ) && ! empty( $row['id'] ) ) {
				$by_id[ (string) $row['id'] ] = $row;
			}
		}
		return $by_id;
	}

	/**
	 * Server-only app passwords keyed by site id (and host index for lookup).
	 *
	 * @return array{byId:array<string,array{appPassword:string,username?:string,siteUrl?:string}>,byHost:array<string,string>}
	 */
	public static function file_secrets_index(): array {
		$by_id   = array();
		$by_host = array();
		if ( ! class_exists( 'Neo_Pulse_App_Data_Paths' ) || ! class_exists( 'Neo_Pulse_App_Json_File_Store' ) ) {
			return array( 'byId' => $by_id, 'byHost' => $by_host );
		}
		$data = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::sites_secrets_path() );
		$rows = is_array( $data ) && isset( $data['sites'] ) && is_array( $data['sites'] ) ? $data['sites'] : array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$id   = isset( $row['id'] ) ? trim( (string) $row['id'] ) : '';
			$pass = isset( $row['appPassword'] ) ? trim( (string) $row['appPassword'] ) : '';
			if ( $id === '' || $pass === '' ) {
				continue;
			}
			$entry = array( 'appPassword' => $pass );
			if ( ! empty( $row['username'] ) ) {
				$entry['username'] = trim( (string) $row['username'] );
			}
			if ( ! empty( $row['siteUrl'] ) ) {
				$entry['siteUrl'] = trim( (string) $row['siteUrl'] );
			}
			$by_id[ $id ] = $entry;
			$host         = self::host_key( $entry['siteUrl'] ?? '' );
			if ( $host !== '' && ! isset( $by_host[ $host ] ) ) {
				$by_host[ $host ] = $id;
			}
		}
		return array( 'byId' => $by_id, 'byHost' => $by_host );
	}

	/**
	 * Persist non-empty app passwords from an incoming sites payload.
	 * Blank passwords never wipe an existing stored secret.
	 *
	 * @param array<int,array<string,mixed>> $sites Incoming site rows (may include appPassword).
	 */
	public static function persist_incoming_secrets( array $sites ): void {
		if ( ! class_exists( 'Neo_Pulse_App_Data_Paths' ) || ! class_exists( 'Neo_Pulse_App_Json_File_Store' ) ) {
			return;
		}
		$index   = self::file_secrets_index();
		$by_id   = $index['byId'];
		$changed = false;
		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$id   = isset( $site['id'] ) ? trim( (string) $site['id'] ) : '';
			$pass = isset( $site['appPassword'] ) ? trim( (string) $site['appPassword'] ) : '';
			if ( $id === '' || $pass === '' ) {
				continue;
			}
			$prev = $by_id[ $id ] ?? array();
			$next = array(
				'id'          => $id,
				'appPassword' => $pass,
			);
			$user = isset( $site['username'] ) ? trim( (string) $site['username'] ) : '';
			$url  = isset( $site['siteUrl'] ) ? trim( (string) $site['siteUrl'] ) : '';
			if ( $user !== '' ) {
				$next['username'] = $user;
			} elseif ( ! empty( $prev['username'] ) ) {
				$next['username'] = (string) $prev['username'];
			}
			if ( $url !== '' ) {
				$next['siteUrl'] = $url;
			} elseif ( ! empty( $prev['siteUrl'] ) ) {
				$next['siteUrl'] = (string) $prev['siteUrl'];
			}
			$by_id[ $id ] = $next;
			$changed      = true;
		}
		if ( ! $changed ) {
			return;
		}
		$out = array();
		foreach ( $by_id as $id => $row ) {
			$out[] = array_merge( array( 'id' => (string) $id ), $row );
		}
		Neo_Pulse_App_Json_File_Store::write(
			Neo_Pulse_App_Data_Paths::sites_secrets_path(),
			array(
				'sites'     => $out,
				'updatedAt' => gmdate( 'c' ),
			)
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $sites
	 * @return array<int,array<string,mixed>>
	 */
	public static function strip_site_secrets( array $sites ): array {
		foreach ( $sites as $i => $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			foreach ( self::SECRET_FIELDS as $field ) {
				unset( $sites[ $i ][ $field ] );
			}
			unset( $sites[ $i ]['hasAppPassword'] );
		}
		return $sites;
	}

	/**
	 * Attach server-only credentials (file secrets then env). Never send to a browser.
	 *
	 * @param array<int,array<string,mixed>> $sites
	 * @return array<int,array<string,mixed>>
	 */
	public static function with_server_credentials( array $sites ): array {
		$file = self::file_secrets_index();
		foreach ( $sites as $i => $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$id   = isset( $site['id'] ) ? trim( (string) $site['id'] ) : '';
			$host = self::host_key( $site['siteUrl'] ?? '' );
			$row  = null;
			if ( $id !== '' && isset( $file['byId'][ $id ] ) ) {
				$row = $file['byId'][ $id ];
			} elseif ( $host !== '' && isset( $file['byHost'][ $host ] ) ) {
				$mapped = $file['byHost'][ $host ];
				$row    = $file['byId'][ $mapped ] ?? null;
			}
			if ( is_array( $row ) ) {
				if ( empty( $site['appPassword'] ) && ! empty( $row['appPassword'] ) ) {
					$sites[ $i ]['appPassword'] = (string) $row['appPassword'];
				}
				if ( empty( $site['username'] ) && ! empty( $row['username'] ) ) {
					$sites[ $i ]['username'] = (string) $row['username'];
				}
			}
		}

		$creds = self::env_credentials_by_id();
		if ( $creds === array() ) {
			return $sites;
		}
		foreach ( $sites as $i => $site ) {
			if ( ! is_array( $site ) || empty( $site['id'] ) ) {
				continue;
			}
			$row = $creds[ (string) $site['id'] ] ?? null;
			if ( ! is_array( $row ) ) {
				continue;
			}
			$merged = array_filter( $row, static fn( $v ) => $v !== '' && $v !== null );
			// File secrets win for appPassword when already set.
			if ( ! empty( $sites[ $i ]['appPassword'] ) ) {
				unset( $merged['appPassword'] );
			}
			$sites[ $i ] = array_merge( $site, $merged );
		}
		return $sites;
	}

	/**
	 * @param array<int,array<string,mixed>> $sites
	 * @return array<int,array<string,mixed>>
	 */
	public static function with_env_credentials( array $sites ): array {
		return self::with_server_credentials( $sites );
	}

	/**
	 * Server-only auth for skill / agent runs.
	 * Browser bodies often post empty appPassword after public mirror strip.
	 * Never let blank posted credentials overwrite sites-secrets / env.
	 *
	 * @param array<string,mixed> $posted Site row from Run body or saved plan (may lack secrets).
	 * @return array<string,mixed>
	 */
	public static function hydrate_site_for_server_run( array $posted ): array {
		$id   = isset( $posted['id'] ) ? trim( (string) $posted['id'] ) : '';
		$host = self::host_key( $posted['siteUrl'] ?? '' );

		$mirror_row = null;
		$mirror     = self::load_mirror();
		$sites      = is_array( $mirror ) && isset( $mirror['sites'] ) && is_array( $mirror['sites'] )
			? $mirror['sites']
			: array();
		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$sid = isset( $site['id'] ) ? trim( (string) $site['id'] ) : '';
			if ( $id !== '' && $sid === $id ) {
				$mirror_row = $site;
				break;
			}
		}
		if ( $mirror_row === null && $host !== '' ) {
			foreach ( $sites as $site ) {
				if ( ! is_array( $site ) ) {
					continue;
				}
				if ( self::host_key( $site['siteUrl'] ?? '' ) === $host ) {
					$mirror_row = $site;
					break;
				}
			}
		}

		if ( is_array( $mirror_row ) ) {
			$merged = array_merge( $mirror_row, $posted );
			foreach ( array( 'appPassword', 'username', 'siteUrl' ) as $field ) {
				$posted_val = trim( (string) ( $posted[ $field ] ?? '' ) );
				$mirror_val = trim( (string) ( $mirror_row[ $field ] ?? '' ) );
				if ( $posted_val === '' && $mirror_val !== '' ) {
					$merged[ $field ] = $mirror_row[ $field ];
				}
			}
			$hydrated = self::with_server_credentials( array( $merged ) );
			return $hydrated[0];
		}

		$hydrated = self::with_server_credentials( array( $posted ) );
		return $hydrated[0];
	}

	/**
	 * Whether a stored or env password exists for this public site row.
	 *
	 * @param array<string,mixed>                                                                 $site
	 * @param array{byId:array<string,array<string,mixed>>,byHost:array<string,string>}           $file
	 * @param array<string,array<string,mixed>>                                                   $env_by_id
	 */
	private static function site_has_stored_password( array $site, array $file, array $env_by_id ): bool {
		$id   = isset( $site['id'] ) ? trim( (string) $site['id'] ) : '';
		$host = self::host_key( $site['siteUrl'] ?? '' );
		if ( $id !== '' && isset( $file['byId'][ $id ] ) && ! empty( $file['byId'][ $id ]['appPassword'] ) ) {
			return true;
		}
		if ( $host !== '' && isset( $file['byHost'][ $host ] ) ) {
			$mapped = $file['byHost'][ $host ];
			if ( isset( $file['byId'][ $mapped ] ) && ! empty( $file['byId'][ $mapped ]['appPassword'] ) ) {
				return true;
			}
		}
		if ( $id !== '' && isset( $env_by_id[ $id ] ) ) {
			$pass = isset( $env_by_id[ $id ]['appPassword'] ) ? trim( (string) $env_by_id[ $id ]['appPassword'] ) : '';
			if ( $pass !== '' ) {
				return true;
			}
		}
		return false;
	}

	public static function save_mirror( array $sites, array $opts = array() ): array {
		self::persist_incoming_secrets( $sites );
		$sites = self::strip_site_secrets( $sites );
		$sites = self::merge_preserved_fields( $sites );
		$payload = array(
			'sites'        => $sites,
			'syncedAt'     => gmdate( 'c' ),
			'activeSiteId' => isset( $opts['activeSiteId'] ) ? (string) $opts['activeSiteId'] : null,
		);
		$path = Neo_Pulse_App_Data_Paths::sites_path();
		if ( ! Neo_Pulse_App_Json_File_Store::write( $path, $payload ) ) {
			throw new RuntimeException( 'Could not write sites mirror: ' . $path );
		}
		return array( 'ok' => true, 'count' => count( $sites ) );
	}

	/**
	 * Keep server-side integration ids (GBP, GA4, Google Ads, Semrush) when a browser sync omits them (stale bundle or partial payload).
	 *
	 * @param array<int,array<string,mixed>> $sites
	 * @return array<int,array<string,mixed>>
	 */
	private static function merge_preserved_fields( array $sites ): array {
		$existing = self::load_mirror();
		if ( ! is_array( $existing ) || empty( $existing['sites'] ) || ! is_array( $existing['sites'] ) ) {
			return $sites;
		}
		$by_id = array();
		foreach ( $existing['sites'] as $row ) {
			if ( ! is_array( $row ) || empty( $row['id'] ) ) {
				continue;
			}
			$by_id[ (string) $row['id'] ] = $row;
		}
		foreach ( $sites as $i => $site ) {
			if ( ! is_array( $site ) || empty( $site['id'] ) ) {
				continue;
			}
			$prev = $by_id[ (string) $site['id'] ] ?? null;
			if ( ! is_array( $prev ) ) {
				continue;
			}
			foreach ( self::PRESERVED_INTEGRATION_FIELDS as $field ) {
				if ( in_array( $field, self::PRESERVED_ARRAY_FIELDS, true ) ) {
					if ( ! array_key_exists( $field, $site ) && isset( $prev[ $field ] ) && is_array( $prev[ $field ] ) ) {
						$sites[ $i ][ $field ] = $prev[ $field ];
					}
					continue;
				}
				if ( empty( $site[ $field ] ) && ! empty( $prev[ $field ] ) ) {
					$sites[ $i ][ $field ] = (string) $prev[ $field ];
				}
			}

			$incoming_url = array_key_exists( 'entitySitemapUrl', $site )
				? trim( (string) $site['entitySitemapUrl'] )
				: '';
			$previous_url = trim( (string) ( $prev['entitySitemapUrl'] ?? '' ) );
			$cleared_url  = array_key_exists( 'entitySitemapUrl', $site ) && $incoming_url === '';
			if ( ! $cleared_url && $incoming_url === '' && $previous_url !== '' ) {
				$sites[ $i ]['entitySitemapUrl'] = $previous_url;
			}

			$kept_url = trim( (string) ( $sites[ $i ]['entitySitemapUrl'] ?? '' ) );
			if ( $kept_url !== '' ) {
				if ( ( ! isset( $site['sitemaps'] ) || ! is_array( $site['sitemaps'] ) ) && isset( $prev['sitemaps'] ) && is_array( $prev['sitemaps'] ) ) {
					$sites[ $i ]['sitemaps'] = $prev['sitemaps'];
				}
				if ( isset( $sites[ $i ]['sitemaps'] ) && is_array( $sites[ $i ]['sitemaps'] ) ) {
					$children = isset( $sites[ $i ]['sitemaps']['childSitemaps'] ) && is_array( $sites[ $i ]['sitemaps']['childSitemaps'] )
						? $sites[ $i ]['sitemaps']['childSitemaps']
						: array();
					$have_child = false;
					foreach ( $children as $child ) {
						if ( trim( (string) $child ) === $kept_url ) {
							$have_child = true;
							break;
						}
					}
					if ( ! $have_child ) {
						$children[] = $kept_url;
						$sites[ $i ]['sitemaps']['childSitemaps'] = $children;
					}
					if ( ! isset( $sites[ $i ]['sitemaps']['endpoints'] ) || ! is_array( $sites[ $i ]['sitemaps']['endpoints'] ) ) {
						$sites[ $i ]['sitemaps']['endpoints'] = array();
					}
					if ( empty( $sites[ $i ]['sitemaps']['endpoints'][ $kept_url ] ) ) {
						$sites[ $i ]['sitemaps']['endpoints'][ $kept_url ] = 'service-area';
					}
				}
			}

			$incoming_manual = array_key_exists( 'manualEndpoint', $site )
				? trim( (string) $site['manualEndpoint'] )
				: '';
			$previous_manual = trim( (string) ( $prev['manualEndpoint'] ?? '' ) );
			if ( $incoming_manual === '' && $previous_manual !== '' ) {
				$sites[ $i ]['manualEndpoint'] = $previous_manual;
			}
		}
		return $sites;
	}

	public static function save_active_site_id( ?string $active_site_id ): array {
		Neo_Pulse_App_Json_File_Store::write(
			Neo_Pulse_App_Data_Paths::active_site_path(),
			array(
				'activeSiteId' => $active_site_id,
				'updatedAt'    => gmdate( 'c' ),
			)
		);
		return array( 'ok' => true, 'activeSiteId' => $active_site_id );
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function load_mirror() {
		$data = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::sites_path() );
		if ( is_array( $data ) && isset( $data['sites'] ) && is_array( $data['sites'] ) ) {
			$data['sites'] = self::with_server_credentials( $data['sites'] );
		}
		return $data;
	}

	/**
	 * Browser-safe mirror: no credential fields, ever. Exposes hasAppPassword only.
	 */
	public static function load_public_mirror() {
		$data = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::sites_path() );
		if ( ! is_array( $data ) || ! isset( $data['sites'] ) || ! is_array( $data['sites'] ) ) {
			return $data;
		}
		$file      = self::file_secrets_index();
		$env_by_id = self::env_credentials_by_id();
		$sites     = self::strip_site_secrets( $data['sites'] );
		foreach ( $sites as $i => $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$sites[ $i ]['hasAppPassword'] = self::site_has_stored_password( $site, $file, $env_by_id );
		}
		$data['sites'] = $sites;
		return $data;
	}
}
