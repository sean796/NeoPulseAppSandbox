<?php
/**
 * Google Sheet of NAP contact link results: page URL and what changed.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Nap_Contact_Link_Check_Sheet {

	/** Website audits folder the other skill handoffs already use. */
	const AUDITS_PARENT_FOLDER_ID = '1-I_na_4srNZR3VthtMEcbVPhJVUzkqnZ';

	/**
	 * @param array<string,mixed> $result Pipeline result.
	 * @return array{ok:bool,sheetLink?:string,folderLink?:string,error?:string}
	 */
	public static function write( string $site_name, int $run_id, array $result ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$folder = self::ensure_folder( $site_name, $run_id );
		if ( empty( $folder['ok'] ) ) {
			return array( 'ok' => false, 'error' => (string) ( $folder['error'] ?? 'Could not create the results folder' ) );
		}
		$matrix = self::matrix( $site_name, $result );
		$sheet  = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'             => 'NAP contact links',
				'content'              => self::csv( $matrix ),
				'folderId'             => (string) $folder['folderId'],
				'mime'                 => 'text/csv',
				'convertToGoogleSheet' => true,
				'convertToGoogleDoc'   => false,
				'alsoMatchNames'       => array( 'nap-contact-links.csv' ),
				'sheetValues'          => $matrix,
			)
		);
		$body = isset( $sheet['body'] ) && is_array( $sheet['body'] ) ? $sheet['body'] : array();
		if ( (int) ( $sheet['statusCode'] ?? 500 ) !== 200 ) {
			return array(
				'ok'    => false,
				'error' => (string) ( $body['error'] ?? 'Could not write the results spreadsheet' ),
			);
		}
		return array(
			'ok'         => true,
			'sheetLink'  => trim( (string) ( $body['webViewLink'] ?? '' ) ),
			'folderLink' => (string) ( $folder['folderLink'] ?? '' ),
		);
	}

	/**
	 * One row per link change. A run that writes nothing still gets one row that says so.
	 *
	 * @param array<string,mixed> $result
	 * @return array<int,array<int,string>>
	 */
	public static function matrix( string $site_name, array $result ): array {
		$site    = trim( $site_name ) !== '' ? trim( $site_name ) : 'Site';
		$scanned = (int) ( $result['postCount'] ?? 0 );
		$matrix  = array(
			array( 'Site', 'Page URL', 'Post ID', 'Title', 'Changed', 'What changed', 'Before', 'After', 'Write status', 'Note' ),
		);
		$applied = isset( $result['applied'] ) && is_array( $result['applied'] ) ? $result['applied'] : array();
		$failed  = isset( $result['failed'] ) && is_array( $result['failed'] ) ? $result['failed'] : array();

		foreach ( $applied as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$issues = isset( $page['issues'] ) && is_array( $page['issues'] ) ? $page['issues'] : array();
			if ( $issues === array() ) {
				$matrix[] = array(
					$site,
					(string) ( $page['url'] ?? '' ),
					(string) (int) ( $page['postId'] ?? 0 ),
					(string) ( $page['title'] ?? '' ),
					'Yes',
					'Content updated',
					'',
					'',
					'Written',
					'',
				);
				continue;
			}
			foreach ( $issues as $issue ) {
				if ( ! is_array( $issue ) ) {
					continue;
				}
				$matrix[] = array(
					$site,
					(string) ( $page['url'] ?? '' ),
					(string) (int) ( $page['postId'] ?? 0 ),
					(string) ( $page['title'] ?? '' ),
					'Yes',
					self::issue_label( (string) ( $issue['type'] ?? '' ) ),
					(string) ( $issue['found'] ?? '' ),
					(string) ( $issue['want'] ?? '' ),
					'Written',
					'',
				);
			}
		}

		foreach ( $failed as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$matrix[] = array(
				$site,
				(string) ( $page['url'] ?? '' ),
				(string) (int) ( $page['postId'] ?? 0 ),
				'',
				'No',
				'',
				'',
				'',
				'Failed',
				(string) ( $page['error'] ?? 'WordPress update failed' ),
			);
		}

		if ( count( $matrix ) === 1 ) {
			$matrix[] = array(
				$site,
				'',
				'',
				'',
				'No',
				'Nothing',
				'',
				'',
				'No change',
				'Scanned ' . $scanned . ' published items. No phone or email was rewritten.',
			);
		}

		return $matrix;
	}

	/**
	 * @return array{ok:bool,folderId?:string,folderLink?:string,error?:string}
	 */
	private static function ensure_folder( string $site_name, int $run_id ): array {
		$tz    = new DateTimeZone( Neo_Pulse_App_Nap_Contact_Link_Check_Schedule::TZ );
		$now   = new DateTime( 'now', $tz );
		$name  = trim( $site_name ) !== '' ? trim( $site_name ) : 'NAP contact links';
		$label = $name . ' NAP contact links ' . $now->format( 'Y-m-d Hi' ) . ' run ' . $run_id;
		$made  = Neo_Pulse_App_Google_Drive_Upload::ensure_child_folder( self::AUDITS_PARENT_FOLDER_ID, $label );
		$body  = isset( $made['body'] ) && is_array( $made['body'] ) ? $made['body'] : array();
		$id    = trim( (string) ( $body['folderId'] ?? '' ) );
		if ( (int) ( $made['statusCode'] ?? 500 ) !== 200 || $id === '' ) {
			return array(
				'ok'    => false,
				'error' => (string) ( $body['error'] ?? 'Could not create the Google Drive folder' ),
			);
		}
		return array(
			'ok'         => true,
			'folderId'   => $id,
			'folderLink' => 'https://drive.google.com/drive/folders/' . rawurlencode( $id ),
		);
	}

	private static function issue_label( string $type ): string {
		if ( $type === 'bare_phone' ) {
			return 'Bare phone wrapped';
		}
		if ( $type === 'bad_tel_href' ) {
			return 'Phone link set to E.164';
		}
		if ( $type === 'bare_email' ) {
			return 'Bare email wrapped';
		}
		return $type !== '' ? $type : 'Contact link';
	}

	/**
	 * @param array<int,array<int,string>> $matrix
	 */
	private static function csv( array $matrix ): string {
		$lines = array();
		foreach ( $matrix as $cols ) {
			$lines[] = self::csv_line( $cols );
		}
		return implode( "\n", $lines ) . "\n";
	}

	/**
	 * @param array<int,string> $cols
	 */
	private static function csv_line( array $cols ): string {
		$out = array();
		foreach ( $cols as $col ) {
			$out[] = '"' . str_replace( '"', '""', (string) $col ) . '"';
		}
		return implode( ',', $out );
	}
}
