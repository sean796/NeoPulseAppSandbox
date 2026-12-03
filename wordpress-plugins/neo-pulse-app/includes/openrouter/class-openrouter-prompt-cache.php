<?php
/**
 * OpenRouter ephemeral prompt caching for Gemini / Anthropic models.
 *
 * Marks the first large system message with cache_control so repeated
 * harness section calls pay cache-read rates on the shared prefix.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Openrouter_Prompt_Cache {

	/** Minimum system prompt chars before attaching a cache breakpoint. */
	const MIN_SYSTEM_CHARS = 1024;

	/**
	 * True when the model supports OpenRouter ephemeral prompt caching.
	 *
	 * @param string $model OpenRouter model id.
	 */
	public static function model_supports_cache( string $model ): bool {
		$model = strtolower( trim( $model ) );
		if ( $model === '' ) {
			return false;
		}
		return str_starts_with( $model, 'google/gemini-' )
			|| str_starts_with( $model, 'anthropic/' );
	}

	/**
	 * Attach cache_control to the first system message when eligible.
	 *
	 * @param array<int,array<string,mixed>> $messages OpenRouter messages.
	 * @param string                         $model    Model id.
	 * @return array<int,array<string,mixed>>
	 */
	public static function apply( array $messages, string $model ): array {
		if ( ! self::model_supports_cache( $model ) || count( $messages ) === 0 ) {
			return $messages;
		}

		foreach ( $messages as $i => $msg ) {
			if ( ! is_array( $msg ) ) {
				continue;
			}
			$role = isset( $msg['role'] ) ? (string) $msg['role'] : '';
			if ( $role !== 'system' ) {
				continue;
			}
			$content = $msg['content'] ?? null;
			$text    = '';
			if ( is_string( $content ) ) {
				$text = $content;
			} elseif ( is_array( $content ) ) {
				foreach ( $content as $part ) {
					if ( is_array( $part ) && isset( $part['text'] ) && is_string( $part['text'] ) ) {
						$text .= $part['text'];
					}
				}
			}
			if ( strlen( $text ) < self::MIN_SYSTEM_CHARS ) {
				return $messages;
			}
			$messages[ $i ] = self::with_cache_control( $msg, $text, $content );
			return $messages;
		}

		return $messages;
	}

	/**
	 * @param array<string,mixed> $msg     Original system message.
	 * @param string              $text    Flattened system text.
	 * @param mixed               $content Original content (string or parts).
	 * @return array<string,mixed>
	 */
	private static function with_cache_control( array $msg, string $text, $content ): array {
		if ( is_array( $content ) ) {
			$parts = array();
			foreach ( $content as $part ) {
				if ( ! is_array( $part ) ) {
					continue;
				}
				$parts[] = $part;
			}
			if ( count( $parts ) === 0 ) {
				$parts[] = array(
					'type' => 'text',
					'text' => $text,
				);
			}
			$last                      = count( $parts ) - 1;
			$parts[ $last ]['cache_control'] = array( 'type' => 'ephemeral' );
			$msg['content']            = array_values( $parts );
			return $msg;
		}

		$msg['content'] = array(
			array(
				'type'          => 'text',
				'text'          => $text,
				'cache_control' => array( 'type' => 'ephemeral' ),
			),
		);
		return $msg;
	}
}
