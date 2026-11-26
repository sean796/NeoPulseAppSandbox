<?php
/**
 * Resolve and read repo skill SKILL.md files from the plugin (junction-safe).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Skill_Markdown {

	/**
	 * Absolute skills/{folder} directory that contains SKILL.md.
	 */
	public static function dir( string $skill_folder ): string {
		$skill_folder = trim( str_replace( array( '/', '\\' ), '', $skill_folder ), '.' );
		$plugin       = rtrim( (string) NEO_PULSE_APP_PLUGIN_DIR, '/\\' );
		$starts       = array( $plugin );
		$real         = realpath( $plugin );
		if ( is_string( $real ) && $real !== '' && $real !== $plugin ) {
			$starts[] = $real;
		}

		foreach ( $starts as $start ) {
			$dir = $start;
			for ( $i = 0; $i < 8; $i++ ) {
				$candidate = $dir . DIRECTORY_SEPARATOR . 'skills' . DIRECTORY_SEPARATOR . $skill_folder;
				if ( is_readable( $candidate . DIRECTORY_SEPARATOR . 'SKILL.md' ) ) {
					return $candidate;
				}
				$parent = dirname( $dir );
				if ( $parent === $dir ) {
					break;
				}
				$dir = $parent;
			}
		}

		return dirname( $plugin, 2 ) . DIRECTORY_SEPARATOR . 'skills' . DIRECTORY_SEPARATOR . $skill_folder;
	}

	/**
	 * @return string|WP_Error
	 */
	public static function read( string $skill_folder, string $relative, string $error_code ) {
		$base = self::dir( $skill_folder );
		$path = $base . DIRECTORY_SEPARATOR . str_replace( array( '/', '\\' ), DIRECTORY_SEPARATOR, $relative );
		if ( ! is_readable( $path ) ) {
			return new WP_Error(
				$error_code,
				'Skill file missing or unreadable: ' . $skill_folder . '/' . $relative . ' (looked in ' . $base . ')'
			);
		}
		$raw = file_get_contents( $path );
		if ( ! is_string( $raw ) || trim( $raw ) === '' ) {
			return new WP_Error(
				$error_code,
				'Skill file is empty: ' . $skill_folder . '/' . $relative
			);
		}
		return self::strip_frontmatter( $raw );
	}

	private static function strip_frontmatter( string $md ): string {
		$text = ltrim( $md, "\xEF\xBB\xBF" );
		if ( strpos( $text, '---' ) !== 0 ) {
			return trim( $text );
		}
		$end = strpos( $text, "\n---", 3 );
		if ( $end === false ) {
			return trim( $text );
		}
		return trim( substr( $text, $end + 4 ) );
	}
}
