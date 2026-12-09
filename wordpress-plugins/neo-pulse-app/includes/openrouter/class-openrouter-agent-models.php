<?php
/**
 * Centralized OpenRouter pipeline agent category models for PHP backend handlers.
 *
 * Sole authority: Manager cloud settings file keys (neo-pulse-agent-*-model).
 * Client-sent model is ignored when agentCategory is present on chat-completion.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Openrouter_Agent_Models {

	const CATEGORY_RESEARCH  = 'research';
	const CATEGORY_BLOG      = 'blog';
	const CATEGORY_IMAGE     = 'image';
	const CATEGORY_META      = 'meta';
	const CATEGORY_REPORT    = 'report';
	const CATEGORY_ADS       = 'ads';
	const CATEGORY_VIDEO     = 'video';
	const CATEGORY_DECISION  = 'decision';

	const DEFAULT_RESEARCH_MODEL = 'deepseek/deepseek-v4.1-flash';
	const DEFAULT_BLOG_MODEL     = 'google/gemini-4-hydrogen';
	const DEFAULT_IMAGE_MODEL    = 'google/gemini-3.1-flash-image';
	const DEFAULT_META_MODEL     = 'google/gemini-4-hydrogen';
	const DEFAULT_REPORT_MODEL   = 'deepseek/deepseek-v4.1-flash';
	const DEFAULT_ADS_MODEL      = 'deepseek/deepseek-v4.1-flash';
	const DEFAULT_VIDEO_MODEL    = 'heygen/video-1';
	const DEFAULT_DECISION_MODEL = 'google/gemini-4-hydrogen';

	const KEY_RESEARCH = 'neo-pulse-agent-research-model';
	const KEY_BLOG     = 'neo-pulse-agent-blog-model';
	const KEY_IMAGE    = 'neo-pulse-agent-image-model';
	const KEY_META     = 'neo-pulse-agent-meta-model';
	const KEY_REPORT   = 'neo-pulse-agent-report-model';
	const KEY_ADS      = 'neo-pulse-agent-ads-model';
	const KEY_VIDEO    = 'neo-pulse-agent-video-model-v3';
	const KEY_DECISION = 'neo-pulse-agent-decision-model';
	const KEY_LLM_ALIAS = 'neo-pulse-llm-selected-model';

	/**
	 * Hard kill switch: retired OpenRouter ids remap to the listed replacement.
	 *
	 * @param string $model_id Raw model id.
	 * @return string
	 */
	public static function coerce_model_id( string $model_id ): string {
		$id = trim( $model_id );
		$retired = array(
			'google/gemini-4-neon'  => self::DEFAULT_BLOG_MODEL,
			'google/gemini-4-argon' => self::DEFAULT_BLOG_MODEL,
			'liquid/d1.1'           => self::DEFAULT_DECISION_MODEL,
			'liquid/lfm-2.5-2.6b'   => self::DEFAULT_DECISION_MODEL,
			'liquid/lfm-2.5-2.6b:free' => self::DEFAULT_DECISION_MODEL,
		);
		if ( isset( $retired[ $id ] ) ) {
			return $retired[ $id ];
		}
		return $id;
	}

	/**
	 * Read Manager cloud settings snapshot keys from the file store.
	 *
	 * @return array<string,string>
	 */
	private static function manager_keys(): array {
		if ( ! class_exists( 'Neo_Pulse_App_Json_File_Store' ) || ! class_exists( 'Neo_Pulse_App_Data_Paths' ) ) {
			return array();
		}
		$data = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::manager_settings_path() );
		if ( ! is_array( $data ) || ! isset( $data['snapshot'] ) || ! is_array( $data['snapshot'] ) ) {
			return array();
		}
		$snapshot = $data['snapshot'];
		if ( ! isset( $snapshot['keys'] ) || ! is_array( $snapshot['keys'] ) ) {
			return array();
		}
		$out = array();
		foreach ( $snapshot['keys'] as $k => $v ) {
			if ( is_string( $k ) && is_string( $v ) && trim( $v ) !== '' ) {
				$out[ $k ] = trim( $v );
			}
		}
		return $out;
	}

	/**
	 * @param array<string,string> $keys Manager keys.
	 * @param string               $key  Snapshot key.
	 * @param string               $default Fallback model.
	 * @return string
	 */
	private static function key_or_default( array $keys, string $key, string $default ): string {
		if ( isset( $keys[ $key ] ) && strpos( $keys[ $key ], '/' ) !== false ) {
			return self::coerce_model_id( $keys[ $key ] );
		}
		return self::coerce_model_id( $default );
	}

	/**
	 * Resolve the OpenRouter model id for a pipeline agent category from Manager settings only.
	 * Client override is ignored: Manager cloud settings (or PHP defaults) win.
	 *
	 * @param string $category One of research, blog, image, meta, report, ads, video, decision.
	 * @param string $override Ignored when category is known (kept for call-site compatibility).
	 * @return string
	 */
	public static function resolve( string $category, string $override = '' ): string {
		unset( $override );
		$keys = self::manager_keys();
		$cat  = strtolower( trim( $category ) );

		switch ( $cat ) {
			case self::CATEGORY_RESEARCH:
				return self::key_or_default( $keys, self::KEY_RESEARCH, self::DEFAULT_RESEARCH_MODEL );
			case self::CATEGORY_BLOG:
				$from_blog = isset( $keys[ self::KEY_BLOG ] ) ? $keys[ self::KEY_BLOG ] : '';
				$from_alias = isset( $keys[ self::KEY_LLM_ALIAS ] ) ? $keys[ self::KEY_LLM_ALIAS ] : '';
				$raw = $from_blog !== '' ? $from_blog : $from_alias;
				if ( $raw !== '' && strpos( $raw, '/' ) !== false ) {
					return self::coerce_model_id( $raw );
				}
				return self::DEFAULT_BLOG_MODEL;
			case self::CATEGORY_IMAGE:
				return self::key_or_default( $keys, self::KEY_IMAGE, self::DEFAULT_IMAGE_MODEL );
			case self::CATEGORY_META:
				return self::key_or_default( $keys, self::KEY_META, self::DEFAULT_META_MODEL );
			case self::CATEGORY_REPORT:
				return self::key_or_default( $keys, self::KEY_REPORT, self::DEFAULT_REPORT_MODEL );
			case self::CATEGORY_ADS:
				return self::key_or_default( $keys, self::KEY_ADS, self::DEFAULT_ADS_MODEL );
			case self::CATEGORY_VIDEO:
				return self::key_or_default( $keys, self::KEY_VIDEO, self::DEFAULT_VIDEO_MODEL );
			case self::CATEGORY_DECISION:
				return self::key_or_default( $keys, self::KEY_DECISION, self::DEFAULT_DECISION_MODEL );
			default:
				return self::DEFAULT_BLOG_MODEL;
		}
	}
}
