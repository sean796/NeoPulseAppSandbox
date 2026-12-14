<?php
/**
 * Daily cron: zip archived tasks older than 1 year.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Archive_Cron {

	const HOOK = 'neo_pulse_app_task_archive_compact';

	public static function init(): void {
		add_action( self::HOOK, array( __CLASS__, 'run' ) );
		add_action( 'init', array( __CLASS__, 'maybe_schedule' ) );
	}

	public static function activate(): void {
		if ( ! wp_next_scheduled( self::HOOK ) ) {
			wp_schedule_event( time() + 240, 'daily', self::HOOK );
		}
	}

	public static function deactivate(): void {
		$ts = wp_next_scheduled( self::HOOK );
		if ( $ts ) {
			wp_unschedule_event( $ts, self::HOOK );
		}
	}

	public static function maybe_schedule(): void {
		if ( ! wp_next_scheduled( self::HOOK ) ) {
			wp_schedule_event( time() + 240, 'daily', self::HOOK );
		}
	}

	public static function run(): void {
		if ( ! class_exists( 'Neo_Pulse_App_Task_Archive_Store' ) ) {
			return;
		}
		Neo_Pulse_App_Task_Archive_Store::install_tables();
		Neo_Pulse_App_Task_Archive_Store::archive_completed_all_teams();
		Neo_Pulse_App_Task_Archive_Zip::compact_all_teams();
	}
}
