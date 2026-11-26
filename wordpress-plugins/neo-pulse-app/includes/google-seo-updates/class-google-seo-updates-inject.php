<?php
/**
 * Inject Google SEO livePrompt on content harness messages.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Google_Seo_Updates_Inject {

	const SEO_OPEN    = '=== GOOGLE SEO RULES (READ ONLY: standing post rules with sources; read fully before any output) ===';
	const SEO_CLOSE   = '=== END GOOGLE SEO RULES ===';
	const SYSTEM_OBEY = 'Obey the GOOGLE SEO RULES block in the user message before any output. Apply those standing post-writing rules with their cited sources.';

	/**
	 * @param array<int,array<string,mixed>> $messages
	 * @return array<int,array<string,mixed>>
	 */
	public static function maybe_inject( array $messages ) {
		if ( self::messages_have_seo_block( $messages ) ) {
			return $messages;
		}
		$live = self::live_prompt_text();
		$block = self::SEO_OPEN . "\n" . $live . "\n" . self::SEO_CLOSE
			. "\n\nYou MUST read and obey the GOOGLE SEO RULES above before writing anything.";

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

		// Multimodal image prompts use array content parts. Never coerce them
		// into a string of SEO rules (that wipes the real image prompt).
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

	private static function live_prompt_text(): string {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Seo_Updates_Runner' ) ) {
			return '';
		}
		$state   = Neo_Pulse_App_Google_Seo_Updates_Runner::load_state();
		$entries = isset( $state['entries'] ) && is_array( $state['entries'] ) ? $state['entries'] : array();
		$cutoff  = gmdate( 'Y-m-d', strtotime( '-1 year' ) );
		$blocks  = array();
		$seen    = array();
		foreach ( $entries as $entry ) {
			if ( ! is_array( $entry ) ) {
				continue;
			}
			$date = (string) ( $entry['date'] ?? '' );
			if ( $date !== '' && $date < $cutoff ) {
				continue;
			}
			$items = isset( $entry['items'] ) && is_array( $entry['items'] ) ? $entry['items'] : array();
			foreach ( $items as $item ) {
				if ( ! is_array( $item ) ) {
					continue;
				}
				$title = trim( (string) ( $item['title'] ?? '' ) );
				$body  = trim( (string) ( $item['whatChanged'] ?? '' ) );
				$rule  = trim( (string) ( $item['postRule'] ?? '' ) );
				if ( $title === '' || $body === '' ) {
					continue;
				}
				$key = strtolower( $title );
				if ( isset( $seen[ $key ] ) ) {
					continue;
				}
				$seen[ $key ] = true;
				$blocks[] = trim( $date . ' ' . $title ) . "\n\n" . $body . ( $rule !== '' ? "\n\n" . $rule : '' );
			}
		}
		return trim( implode( "\n\n", $blocks ) );
	}

	/**
	 * @param array<int,array<string,mixed>> $messages
	 */
	private static function messages_have_seo_block( array $messages ): bool {
		foreach ( $messages as $message ) {
			$content = isset( $message['content'] ) && is_string( $message['content'] ) ? $message['content'] : '';
			if ( strpos( $content, self::SEO_OPEN ) !== false ) {
				return true;
			}
		}
		return false;
	}
}
