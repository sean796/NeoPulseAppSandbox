<?php
/**
 * Design surface presets, diff helper, and WCAG contrast checker.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Presets {

	/**
	 * @return array<string,array<string,mixed>>
	 */
	public static function all(): array {
		$raw = file_get_contents( __DIR__ . '/design-surface-presets.json' );
		if ( ! is_string( $raw ) ) {
			return array();
		}
		$decoded = json_decode( $raw, true );
		return is_array( $decoded ) ? $decoded : array();
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_summaries(): array {
		$out = array();
		foreach ( self::all() as $slug => $preset ) {
			$out[] = array(
				'slug'        => (string) $slug,
				'name'        => (string) ( $preset['name'] ?? $slug ),
				'description' => (string) ( $preset['description'] ?? '' ),
			);
		}
		return $out;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function get_patch( string $slug ): ?array {
		$all = self::all();
		if ( ! isset( $all[ $slug ]['patch'] ) || ! is_array( $all[ $slug ]['patch'] ) ) {
			return null;
		}
		return $all[ $slug ]['patch'];
	}

	/**
	 * Returns only groups/keys in $target that differ from $base.
	 *
	 * @param array<string,mixed> $base
	 * @param array<string,mixed> $target
	 * @return array<string,mixed>
	 */
	public static function diff( array $base, array $target ): array {
		$changes = array();
		foreach ( Neo_Pulse_App_Design_Surface_Catalog::GROUPS as $group ) {
			$b = isset( $base[ $group ] ) && is_array( $base[ $group ] ) ? $base[ $group ] : array();
			$t = isset( $target[ $group ] ) && is_array( $target[ $group ] ) ? $target[ $group ] : array();
			$group_diff = array();
			foreach ( $t as $key => $val ) {
				if ( ! array_key_exists( $key, $b ) || $b[ $key ] !== $val ) {
					$group_diff[ $key ] = array(
						'from' => $b[ $key ] ?? null,
						'to'   => $val,
					);
				}
			}
			if ( array() !== $group_diff ) {
				$changes[ $group ] = $group_diff;
			}
		}
		return $changes;
	}

	/**
	 * Checks WCAG 2.1 contrast ratios for key foreground/background pairs.
	 *
	 * @param array<string,mixed> $doc
	 * @return array<int,array<string,mixed>>
	 */
	public static function contrast_report( array $doc ): array {
		$c = isset( $doc['color'] ) && is_array( $doc['color'] ) ? $doc['color'] : array();
		$pairs = array(
			array( 'pair' => 'primaryInk on cardBg', 'fg' => 'primaryInk', 'bg' => 'cardBg', 'min' => 4.5 ),
			array( 'pair' => 'mutedText on cardBg', 'fg' => 'mutedText', 'bg' => 'cardBg', 'min' => 3.0 ),
			array( 'pair' => 'topBarInk on topBarBg', 'fg' => 'topBarInk', 'bg' => 'topBarBg', 'min' => 4.5 ),
			array( 'pair' => 'badgeInk on badgeBg', 'fg' => 'badgeInk', 'bg' => 'badgeBg', 'min' => 4.5 ),
			array( 'pair' => 'positive on cardBg', 'fg' => 'positive', 'bg' => 'cardBg', 'min' => 3.0 ),
			array( 'pair' => 'negative on cardBg', 'fg' => 'negative', 'bg' => 'cardBg', 'min' => 3.0 ),
		);
		$report = array();
		foreach ( $pairs as $p ) {
			$fg = isset( $c[ $p['fg'] ] ) && is_string( $c[ $p['fg'] ] ) ? self::parse_rgb( $c[ $p['fg'] ] ) : null;
			$bg = isset( $c[ $p['bg'] ] ) && is_string( $c[ $p['bg'] ] ) ? self::parse_rgb( $c[ $p['bg'] ] ) : null;
			if ( null === $fg || null === $bg ) {
				continue;
			}
			$ratio = self::contrast_ratio( $fg, $bg );
			$report[] = array(
				'pair'  => $p['pair'],
				'ratio' => round( $ratio, 2 ),
				'pass'  => $ratio >= $p['min'],
				'min'   => $p['min'],
			);
		}
		return $report;
	}

	/**
	 * @return array{0:int,1:int,2:int}|null
	 */
	private static function parse_rgb( string $color ): ?array {
		$color = trim( $color );
		if ( preg_match( '/^#([0-9a-f]{3})$/i', $color, $m ) ) {
			$h = $m[1];
			return array( hexdec( $h[0] . $h[0] ), hexdec( $h[1] . $h[1] ), hexdec( $h[2] . $h[2] ) );
		}
		if ( preg_match( '/^#([0-9a-f]{6})$/i', $color, $m ) ) {
			$h = $m[1];
			return array( hexdec( substr( $h, 0, 2 ) ), hexdec( substr( $h, 2, 2 ) ), hexdec( substr( $h, 4, 2 ) ) );
		}
		if ( preg_match( '/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/', $color, $m ) ) {
			return array( min( 255, (int) $m[1] ), min( 255, (int) $m[2] ), min( 255, (int) $m[3] ) );
		}
		return null;
	}

	/**
	 * @param array{0:int,1:int,2:int} $rgb
	 */
	private static function luminance( array $rgb ): float {
		$channels = array();
		foreach ( $rgb as $v ) {
			$c = $v / 255.0;
			$channels[] = $c <= 0.03928 ? $c / 12.92 : pow( ( $c + 0.055 ) / 1.055, 2.4 );
		}
		return 0.2126 * $channels[0] + 0.7152 * $channels[1] + 0.0722 * $channels[2];
	}

	/**
	 * @param array{0:int,1:int,2:int} $a
	 * @param array{0:int,1:int,2:int} $b
	 */
	private static function contrast_ratio( array $a, array $b ): float {
		$la = self::luminance( $a );
		$lb = self::luminance( $b );
		$hi = max( $la, $lb );
		$lo = min( $la, $lb );
		return ( $hi + 0.05 ) / ( $lo + 0.05 );
	}
}
