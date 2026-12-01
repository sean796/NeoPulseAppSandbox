<?php
/**
 * Server-only per-site OpenRouter API keys (neo-pulse-data/site-openrouter-keys.json).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Site_Openrouter_Keys {

	/**
	 * @return array{keys:array<string,array{apiKey:string,updatedAt:string,keyHint:string}>}
	 */
	public static function load(): array {
		$data = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::site_openrouter_keys_path() );
		$keys = is_array( $data ) && isset( $data['keys'] ) && is_array( $data['keys'] ) ? $data['keys'] : array();
		$out  = array();
		foreach ( $keys as $site_id => $row ) {
			if ( ! is_string( $site_id ) || $site_id === '' || ! is_array( $row ) ) {
				continue;
			}
			$api_key = isset( $row['apiKey'] ) ? trim( (string) $row['apiKey'] ) : '';
			if ( $api_key === '' ) {
				continue;
			}
			$out[ $site_id ] = array(
				'apiKey'    => $api_key,
				'updatedAt' => isset( $row['updatedAt'] ) ? (string) $row['updatedAt'] : '',
				'keyHint'   => isset( $row['keyHint'] ) && is_string( $row['keyHint'] ) && $row['keyHint'] !== ''
					? (string) $row['keyHint']
					: self::mask( $api_key ),
			);
		}
		return array( 'keys' => $out );
	}

	/**
	 * @param array{keys:array<string,array{apiKey:string,updatedAt?:string,keyHint?:string}>} $data
	 */
	public static function save_store( array $data ): void {
		Neo_Pulse_App_Json_File_Store::write(
			Neo_Pulse_App_Data_Paths::site_openrouter_keys_path(),
			array(
				'keys'      => isset( $data['keys'] ) && is_array( $data['keys'] ) ? $data['keys'] : array(),
				'updatedAt' => gmdate( 'c' ),
			)
		);
	}

	public static function api_key_for_site_id( string $site_id ): string {
		$site_id = trim( $site_id );
		if ( $site_id === '' ) {
			return '';
		}
		$store = self::load();
		$row   = $store['keys'][ $site_id ] ?? null;
		if ( ! is_array( $row ) ) {
			return '';
		}
		return trim( (string) ( $row['apiKey'] ?? '' ) );
	}

	/**
	 * @param array<string,mixed>|null $site
	 */
	public static function api_key_for_site( $site ): string {
		if ( ! is_array( $site ) ) {
			return '';
		}
		$id = isset( $site['id'] ) ? trim( (string) $site['id'] ) : '';
		return self::api_key_for_site_id( $id );
	}

	/**
	 * @return array{configured:bool,keyHint:string,updatedAt:string}
	 */
	public static function status_for_site_id( string $site_id ): array {
		$site_id = trim( $site_id );
		$store   = self::load();
		$row     = $site_id !== '' ? ( $store['keys'][ $site_id ] ?? null ) : null;
		if ( ! is_array( $row ) || trim( (string) ( $row['apiKey'] ?? '' ) ) === '' ) {
			return array(
				'configured' => false,
				'keyHint'    => '',
				'updatedAt'  => '',
			);
		}
		$api_key = trim( (string) $row['apiKey'] );
		return array(
			'configured' => true,
			'keyHint'    => isset( $row['keyHint'] ) && is_string( $row['keyHint'] ) && $row['keyHint'] !== ''
				? (string) $row['keyHint']
				: self::mask( $api_key ),
			'updatedAt'  => isset( $row['updatedAt'] ) ? (string) $row['updatedAt'] : '',
		);
	}

	public static function save_site_key( string $site_id, string $api_key ): array {
		$site_id = trim( $site_id );
		$api_key = trim( $api_key );
		if ( $site_id === '' ) {
			throw new Exception( 'siteId is required.' );
		}
		if ( $api_key === '' ) {
			throw new Exception( 'OpenRouter API key is empty.' );
		}
		Neo_Pulse_App_Secrets::verify_openrouter_api_key( $api_key );
		$store = self::load();
		$store['keys'][ $site_id ] = array(
			'apiKey'    => $api_key,
			'updatedAt' => gmdate( 'c' ),
			'keyHint'   => self::mask( $api_key ),
		);
		self::save_store( $store );
		return self::status_for_site_id( $site_id );
	}

	public static function clear_site_key( string $site_id ): array {
		$site_id = trim( $site_id );
		if ( $site_id === '' ) {
			throw new Exception( 'siteId is required.' );
		}
		$store = self::load();
		unset( $store['keys'][ $site_id ] );
		self::save_store( $store );
		return self::status_for_site_id( $site_id );
	}

	public static function mask( string $api_key ): string {
		$key = trim( $api_key );
		if ( $key === '' ) {
			return '';
		}
		if ( strlen( $key ) <= 16 ) {
			return substr( $key, 0, 4 ) . '...';
		}
		return substr( $key, 0, 12 ) . '...' . substr( $key, -4 );
	}
}
