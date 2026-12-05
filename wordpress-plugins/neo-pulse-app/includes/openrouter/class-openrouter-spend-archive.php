<?php
/**
 * Hourly: snapshot each client's dedicated OpenRouter key usage into
 * neo-pulse-seo-data clients/{slug}/openrouter/spend.jsonl (one row per UTC day).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Openrouter_Spend_Archive {

	const HOOK = 'neo_pulse_app_openrouter_spend_archive';

	public static function init(): void {
		add_action( self::HOOK, array( __CLASS__, 'run' ) );
		add_action( 'init', array( __CLASS__, 'maybe_schedule' ) );
	}

	public static function maybe_schedule(): void {
		if ( ! wp_next_scheduled( self::HOOK ) ) {
			wp_schedule_event( time() + 120, 'hourly', self::HOOK );
		}
	}

	public static function deactivate(): void {
		$ts = wp_next_scheduled( self::HOOK );
		if ( $ts ) {
			wp_unschedule_event( $ts, self::HOOK );
		}
	}

	public static function path_for_slug( string $slug ): string {
		return 'clients/' . $slug . '/openrouter/spend.jsonl';
	}

	/**
	 * @return array{changed:int,clients:int,errors:array<string,string>,commitSha:string}
	 */
	public static function run(): array {
		$today  = gmdate( 'Y-m-d' );
		$files  = array();
		$errors = array();
		$count  = 0;
		foreach ( array_keys( Neo_Pulse_App_Site_Openrouter_Keys::load()['keys'] ) as $site_id ) {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( (string) $site_id );
			$site   = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, (string) $site_id, null );
			if ( ! is_array( $client ) || ! is_array( $site ) || (string) ( $client['slug'] ?? '' ) === '' ) {
				continue;
			}
			$spend = Neo_Pulse_App_Openrouter_Site_Spend::for_site( $site );
			if ( ! empty( $spend['error'] ) ) {
				$errors[ (string) $client['slug'] ] = (string) $spend['error'];
				continue;
			}
			++$count;
			$path = self::path_for_slug( (string) $client['slug'] );
			$rows = array();
			foreach ( Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path ) as $row ) {
				if ( (string) ( $row['date'] ?? '' ) !== $today ) {
					$rows[] = $row;
				}
			}
			$rows[] = array(
				'date'              => $today,
				'keyHint'           => $spend['keyHint'],
				'usageLifetimeUsd'  => $spend['usageLifetimeUsd'],
				'usageDailyUsd'     => $spend['usageDailyUsd'],
				'usageWeeklyUsd'    => $spend['usageWeeklyUsd'],
				'usageMonthlyUsd'   => $spend['usageMonthlyUsd'],
				'limitUsd'          => $spend['limitUsd'],
				'limitRemainingUsd' => $spend['limitRemainingUsd'],
				'fetchedAt'         => $spend['fetchedAt'],
			);
			$lines = '';
			foreach ( $rows as $row ) {
				$lines .= wp_json_encode( $row, JSON_UNESCAPED_SLASHES ) . "\n";
			}
			$files[ $path ] = $lines;
		}
		$commit = Neo_Pulse_App_Github_Seo_Data::commit_files( $files, 'chore: OpenRouter client key spend ' . $today );
		return array(
			'changed'   => (int) $commit['changed'],
			'clients'   => $count,
			'errors'    => $errors,
			'commitSha' => (string) $commit['commitSha'],
		);
	}
}
