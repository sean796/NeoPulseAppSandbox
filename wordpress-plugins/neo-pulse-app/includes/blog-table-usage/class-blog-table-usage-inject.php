<?php
/**
 * Inject blog table-usage standing prompt on content harness and blog idea runs.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Blog_Table_Usage_Inject {

	const BLACKLIST_MARKER = 'WORD BLACKLIST';
	const IDEAS_MARKER     = 'BLOG_TABLE_USAGE';
	const BLOCK_OPEN       = '=== TABLE USAGE RULES (READ ONLY: when a blog post gets a table; read fully before any output) ===';
	const BLOCK_CLOSE      = '=== END TABLE USAGE RULES ===';
	const SYSTEM_OBEY      = 'Obey the TABLE USAGE RULES block in the user message before any output. Apply those article-type table rules. When the request asks for JSON only, return JSON only.';

	/**
	 * @param array<int,array<string,mixed>> $messages
	 * @return array<int,array<string,mixed>>
	 */
	public static function maybe_inject( array $messages ): array {
		if ( ! self::messages_should_inject( $messages ) ) {
			return $messages;
		}
		if ( self::messages_have_block( $messages ) ) {
			return $messages;
		}
		$live = self::live_prompt_text();
		if ( $live === '' ) {
			return $messages;
		}
		$block = self::BLOCK_OPEN . "\n" . $live . "\n" . self::BLOCK_CLOSE
			. "\n\nYou MUST read and obey the TABLE USAGE RULES above before writing anything. If this request asks for JSON only, return only that JSON.";

		$user_idx = -1;
		foreach ( $messages as $i => $message ) {
			if ( isset( $message['role'] ) && $message['role'] === 'user' ) {
				$user_idx = (int) $i;
				break;
			}
		}
		if ( $user_idx < 0 ) {
			return $messages;
		}

		// Multimodal image prompts use array content parts. Leave them alone.
		if ( ! isset( $messages[ $user_idx ]['content'] ) || ! is_string( $messages[ $user_idx ]['content'] ) ) {
			return $messages;
		}

		$content = $messages[ $user_idx ]['content'];
		$messages[ $user_idx ]['content'] = $block . "\n\n" . $content;

		foreach ( $messages as $i => $message ) {
			if ( ! isset( $message['role'] ) || $message['role'] !== 'system' ) {
				continue;
			}
			$system = isset( $message['content'] ) && is_string( $message['content'] ) ? $message['content'] : '';
			if ( strpos( $system, self::SYSTEM_OBEY ) !== false ) {
				break;
			}
			$messages[ $i ]['content'] = self::SYSTEM_OBEY . "\n\n" . $system;
			break;
		}

		return $messages;
	}

	public static function live_prompt_text(): string {
		if ( ! class_exists( 'Neo_Pulse_App_Skills_Library_Store' ) ) {
			return '';
		}
		$bundle = Neo_Pulse_App_Skills_Library_Store::get_skill(
			Neo_Pulse_App_Skills_Library_Store::SKILL_BLOG_TABLE_USAGE
		);
		if ( ! is_wp_error( $bundle ) && is_array( $bundle['prompts.json'] ?? null ) ) {
			$live = trim( (string) ( $bundle['prompts.json']['livePrompt'] ?? '' ) );
			if ( $live !== '' ) {
				return $live;
			}
		}
		return trim( Neo_Pulse_App_Skills_Library_Store::default_blog_table_usage_live_prompt() );
	}

	/**
	 * @param array<int,array<string,mixed>> $messages
	 */
	private static function messages_should_inject( array $messages ): bool {
		foreach ( $messages as $message ) {
			$content = isset( $message['content'] ) && is_string( $message['content'] ) ? $message['content'] : '';
			if ( strpos( $content, self::BLACKLIST_MARKER ) !== false ) {
				return true;
			}
			if ( strpos( $content, self::IDEAS_MARKER ) !== false ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * @param array<int,array<string,mixed>> $messages
	 */
	private static function messages_have_block( array $messages ): bool {
		foreach ( $messages as $message ) {
			$content = isset( $message['content'] ) && is_string( $message['content'] ) ? $message['content'] : '';
			if ( strpos( $content, self::BLOCK_OPEN ) !== false ) {
				return true;
			}
		}
		return false;
	}
}
