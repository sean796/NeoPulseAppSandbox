<?php
/**
 * Shared DataForSEO Google Organic SERP evidence for OpenRouter grounding (no :online).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Dataforseo_Google_Search_Evidence {

	/**
	 * @param array<int,string>   $queries
	 * @param array<string,mixed> $opts location_name?, location_code?, language_code?, max_results?, exclude_host?, depth?
	 * @return array{results:array<int,array<string,mixed>>,urls:array<int,string>,formattedBlock:string}|WP_Error
	 */
	public static function fetch_queries( array $queries, array $opts = array() ) {
		if ( ! class_exists( 'Neo_Pulse_App_Dataforseo_Client' ) ) {
			return new WP_Error( 'neo-pulse_dfs_missing', 'DataForSEO client is not loaded.' );
		}
		if ( ! Neo_Pulse_App_Dataforseo_Client::has_credentials() ) {
			return new WP_Error( 'neo-pulse_dfs_missing', 'DataForSEO credentials are not configured.' );
		}

		$clean = array();
		$seen  = array();
		foreach ( $queries as $q ) {
			$query = trim( (string) $q );
			if ( $query === '' ) {
				continue;
			}
			$key = strtolower( $query );
			if ( isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;
			$clean[]      = $query;
		}
		if ( $clean === array() ) {
			return array(
				'results'        => array(),
				'urls'           => array(),
				'formattedBlock' => '',
			);
		}

		$max_results   = isset( $opts['max_results'] ) ? max( 1, min( 20, (int) $opts['max_results'] ) ) : 8;
		$exclude_host  = self::normalize_host( (string) ( $opts['exclude_host'] ?? '' ) );
		$language_code = Neo_Pulse_App_Dataforseo_Client::ensure_language_code( $opts['language_code'] ?? 'en' );
		$location_code = isset( $opts['location_code'] ) && is_numeric( $opts['location_code'] )
			? (int) $opts['location_code']
			: Neo_Pulse_App_Dataforseo_Client::location_code_from_name( isset( $opts['location_name'] ) ? (string) $opts['location_name'] : '' );
		$depth = isset( $opts['depth'] ) ? max( 10, min( 100, (int) $opts['depth'] ) ) : 20;

		$results = array();
		$urls    = array();
		$blocks  = array();

		foreach ( $clean as $query ) {
			$task = array(
				'keyword'       => $query,
				'location_code' => $location_code,
				'language_code' => $language_code,
				'depth'         => $depth,
			);
			$res = Neo_Pulse_App_Dataforseo_Client::post( 'serp/google/organic/live/advanced', array( $task ), array( 'timeout' => 90000 ) );
			if ( is_wp_error( $res ) ) {
				return $res;
			}
			$extracted = self::extract_items( $res, $max_results, $exclude_host );
			$item_urls = array();
			foreach ( $extracted['items'] as $item ) {
				if ( ! empty( $item['url'] ) ) {
					$item_urls[] = (string) $item['url'];
					$urls[]      = (string) $item['url'];
				}
			}
			foreach ( $extracted['paa'] as $paa ) {
				if ( ! empty( $paa['url'] ) ) {
					$item_urls[] = (string) $paa['url'];
					$urls[]      = (string) $paa['url'];
				}
			}
			$block = '';
			if ( $extracted['items'] !== array() || $extracted['paa'] !== array() || $extracted['featuredSnippet'] !== null ) {
				$block = self::format_block( $query, $extracted );
				$blocks[] = $block;
			}
			$results[] = array(
				'query'            => $query,
				'items'            => $extracted['items'],
				'paa'              => $extracted['paa'],
				'featuredSnippet'  => $extracted['featuredSnippet'],
				'urls'             => array_values( array_unique( $item_urls ) ),
				'formattedBlock'   => $block,
			);
		}

		$formatted = $blocks === array()
			? ''
			: ( "DATAFORSEO GOOGLE SEARCH EVIDENCE:\n\n" . implode( "\n\n", $blocks ) );

		return array(
			'results'        => $results,
			'urls'           => array_values( array_unique( $urls ) ),
			'formattedBlock' => $formatted,
		);
	}

	/**
	 * @param array<int,string> $quotes
	 * @param array<string,mixed> $opts keyword?, city?, max_queries?, latest_year?
	 * @return array<int,string>
	 */
	public static function build_queries_from_claims( array $quotes, array $opts = array() ): array {
		$max_queries = isset( $opts['max_queries'] ) ? max( 1, min( 8, (int) $opts['max_queries'] ) ) : 4;
		$keyword     = trim( (string) ( $opts['keyword'] ?? '' ) );
		$city        = trim( (string) ( $opts['city'] ?? '' ) );
		$year        = isset( $opts['latest_year'] ) ? (int) $opts['latest_year'] : 0;
		$year_str    = $year > 0 ? (string) $year : '';

		$stop = array(
			'the' => true, 'a' => true, 'an' => true, 'and' => true, 'or' => true, 'for' => true, 'of' => true,
			'to' => true, 'in' => true, 'on' => true, 'with' => true, 'that' => true, 'this' => true, 'are' => true,
			'is' => true, 'be' => true, 'can' => true, 'will' => true, 'your' => true, 'our' => true, 'you' => true,
			'we' => true, 'their' => true, 'from' => true, 'into' => true, 'when' => true, 'where' => true,
			'how' => true, 'what' => true, 'which' => true, 'about' => true, 'more' => true, 'most' => true,
			'also' => true, 'very' => true, 'just' => true,
		);

		$with_year = static function ( string $q ) use ( $year_str ): string {
			if ( $year_str === '' ) {
				return $q;
			}
			if ( preg_match( '/\b' . preg_quote( $year_str, '/' ) . '\b/', $q ) ) {
				return $q;
			}
			return trim( $q . ' ' . $year_str );
		};

		$seen    = array();
		$queries = array();
		foreach ( $quotes as $raw ) {
			$cleaned = preg_replace( '/<[^>]+>/', ' ', (string) $raw );
			$cleaned = preg_replace( '/[^a-zA-Z0-9\s.\'%-]/', ' ', (string) $cleaned );
			$cleaned = trim( preg_replace( '/\s+/', ' ', (string) $cleaned ) );
			if ( $cleaned === '' ) {
				continue;
			}
			$tokens = array();
			foreach ( preg_split( '/\s+/', $cleaned ) as $w ) {
				$w = (string) $w;
				if ( strlen( $w ) < 2 ) {
					continue;
				}
				if ( isset( $stop[ strtolower( $w ) ] ) ) {
					continue;
				}
				$tokens[] = $w;
				if ( count( $tokens ) >= 9 ) {
					break;
				}
			}
			$core = trim( implode( ' ', $tokens ) );
			if ( $core === '' ) {
				continue;
			}
			$query = strlen( $core ) < 24 && $keyword !== '' ? trim( $core . ' ' . $keyword ) : $core;
			$query = $with_year( $query );
			$key   = strtolower( $query );
			if ( isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;
			$queries[]    = $query;
			if ( count( $queries ) >= $max_queries ) {
				break;
			}
		}

		if ( $queries === array() && $keyword !== '' ) {
			$queries[] = $with_year( $city !== '' ? ( $keyword . ' ' . $city ) : $keyword );
		}
		return $queries;
	}

	/**
	 * @param mixed $serp_dump
	 * @return array{items:array<int,array<string,mixed>>,paa:array<int,array<string,mixed>>,featuredSnippet:?string}
	 */
	public static function extract_items( $serp_dump, int $max_results = 8, string $exclude_host = '' ): array {
		$items            = array();
		$paa              = array();
		$featured_snippet = null;
		$seen_urls        = array();

		$root    = is_array( $serp_dump ) ? $serp_dump : array();
		$tasks   = isset( $root['tasks'] ) && is_array( $root['tasks'] ) ? $root['tasks'] : array();
		$task0   = isset( $tasks[0] ) && is_array( $tasks[0] ) ? $tasks[0] : array();
		$results = isset( $task0['result'] ) && is_array( $task0['result'] ) ? $task0['result'] : array();
		$result0 = isset( $results[0] ) && is_array( $results[0] ) ? $results[0] : array();
		$raw     = isset( $result0['items'] ) && is_array( $result0['items'] ) ? $result0['items'] : array();

		foreach ( $raw as $rec ) {
			if ( ! is_array( $rec ) ) {
				continue;
			}
			$type = strtolower( trim( (string) ( $rec['type'] ?? '' ) ) );

			if ( $type === 'featured_snippet' || $type === 'ai_overview' ) {
				$desc = trim( (string) ( $rec['description'] ?? '' ) );
				if ( $desc === '' ) {
					$desc = trim( (string) ( $rec['text'] ?? '' ) );
				}
				if ( $desc !== '' && $featured_snippet === null ) {
					$featured_snippet = substr( $desc, 0, 600 );
				}
				continue;
			}

			if ( $type === 'people_also_ask' ) {
				$sub_items = isset( $rec['items'] ) && is_array( $rec['items'] ) ? $rec['items'] : array();
				foreach ( $sub_items as $sub ) {
					if ( ! is_array( $sub ) ) {
						continue;
					}
					$q = trim( (string) ( $sub['title'] ?? '' ) );
					if ( $q === '' ) {
						continue;
					}
					$expanded = isset( $sub['expanded_element'][0] ) && is_array( $sub['expanded_element'][0] )
						? $sub['expanded_element'][0]
						: array();
					$answer = trim( (string) ( $expanded['description'] ?? $sub['description'] ?? '' ) );
					$url    = trim( (string) ( $expanded['url'] ?? $sub['url'] ?? '' ) );
					if ( count( $paa ) < 5 ) {
						$paa[] = array(
							'question' => $q,
							'answer'   => substr( $answer, 0, 320 ),
							'url'      => $url !== '' ? $url : null,
						);
					}
				}
				continue;
			}

			if ( $type !== 'organic' ) {
				continue;
			}
			$url = trim( (string) ( $rec['url'] ?? '' ) );
			if ( $url === '' || ! preg_match( '#^https?://#i', $url ) ) {
				continue;
			}
			$host = self::normalize_host( $url );
			if ( $exclude_host !== '' && $host === $exclude_host ) {
				continue;
			}
			$norm_url = strtolower( rtrim( $url, '/' ) );
			if ( isset( $seen_urls[ $norm_url ] ) ) {
				continue;
			}
			$seen_urls[ $norm_url ] = true;
			$title = trim( (string) ( $rec['title'] ?? '' ) );
			$desc  = trim( (string) ( $rec['description'] ?? '' ) );
			$rank  = isset( $rec['rank_group'] ) && is_numeric( $rec['rank_group'] )
				? (int) $rec['rank_group']
				: ( isset( $rec['rank_absolute'] ) && is_numeric( $rec['rank_absolute'] ) ? (int) $rec['rank_absolute'] : ( count( $items ) + 1 ) );
			$items[] = array(
				'rank'        => $rank,
				'title'       => $title !== '' ? $title : ( $host !== '' ? $host : $url ),
				'url'         => $url,
				'domain'      => $host,
				'description' => substr( $desc, 0, 360 ),
			);
			if ( count( $items ) >= $max_results ) {
				break;
			}
		}

		return array(
			'items'           => $items,
			'paa'             => $paa,
			'featuredSnippet' => $featured_snippet,
		);
	}

	/**
	 * @param array{items:array<int,array<string,mixed>>,paa:array<int,array<string,mixed>>,featuredSnippet:?string} $extracted
	 */
	public static function format_block( string $query, array $extracted ): string {
		$lines = array( 'QUERY: ' . $query );
		if ( ! empty( $extracted['featuredSnippet'] ) ) {
			$lines[] = 'FEATURED_SNIPPET: ' . (string) $extracted['featuredSnippet'];
		}
		if ( ! empty( $extracted['items'] ) ) {
			$lines[] = 'ORGANIC_RESULTS:';
			foreach ( $extracted['items'] as $item ) {
				$snippet = ! empty( $item['description'] ) ? ( ' — ' . (string) $item['description'] ) : '';
				$lines[] = '- [' . (int) ( $item['rank'] ?? 0 ) . '] ' . (string) ( $item['title'] ?? '' ) . ' (' . (string) ( $item['url'] ?? '' ) . ')' . $snippet;
			}
		}
		if ( ! empty( $extracted['paa'] ) ) {
			$lines[] = 'PEOPLE_ALSO_ASK:';
			foreach ( $extracted['paa'] as $p ) {
				$ans = ! empty( $p['answer'] ) ? ( ' Answer: ' . (string) $p['answer'] ) : '';
				$src = ! empty( $p['url'] ) ? ( ' (' . (string) $p['url'] . ')' ) : '';
				$lines[] = '- Q: ' . (string) ( $p['question'] ?? '' ) . $ans . $src;
			}
		}
		return implode( "\n", $lines );
	}

	private static function normalize_host( string $url_or_host ): string {
		$value = trim( $url_or_host );
		if ( $value === '' ) {
			return '';
		}
		$host = $value;
		if ( preg_match( '#^https?://#i', $value ) ) {
			$parsed = wp_parse_url( $value );
			$host   = is_array( $parsed ) ? (string) ( $parsed['host'] ?? '' ) : '';
		}
		$host = strtolower( $host );
		return preg_replace( '/^www\./i', '', $host ) ?: '';
	}
}
