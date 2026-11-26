<?php
/**
 * AgentMail + Drive sheet for HTML Proof.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Html_Proof_Mail {

	const AUDITS_PARENT_FOLDER_ID = '1-I_na_4srNZR3VthtMEcbVPhJVUzkqnZ';

	/**
	 * @return array{ok:bool,folderId?:string,folderLink?:string,error?:string}
	 */
	public static function ensure_folder( string $site_name, int $run_id ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$tz    = new DateTimeZone( Neo_Pulse_App_Html_Proof_Schedule::TZ );
		$now   = new DateTime( 'now', $tz );
		$name  = trim( $site_name ) !== '' ? trim( $site_name ) : 'HTML Proof';
		$label = $name . ' html proof ' . $now->format( 'Y-m-d Hi' ) . ' run ' . $run_id;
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

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array{ok:bool,sheetLink?:string,error?:string}
	 */
	public static function write_progress( string $folder_id, array $rows ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$matrix = self::matrix( $rows );
		$sheet  = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'             => 'html-proof',
				'content'              => self::csv( $matrix ),
				'folderId'             => $folder_id,
				'mime'                 => 'text/csv',
				'convertToGoogleSheet' => true,
				'convertToGoogleDoc'   => false,
				'alsoMatchNames'       => array( 'html-proof.csv' ),
				'sheetValues'          => $matrix,
			)
		);
		$body = isset( $sheet['body'] ) && is_array( $sheet['body'] ) ? $sheet['body'] : array();
		if ( (int) ( $sheet['statusCode'] ?? 500 ) !== 200 ) {
			return array( 'ok' => false, 'error' => (string) ( $body['error'] ?? 'Could not write the html-proof CSV' ) );
		}
		return array(
			'ok'        => true,
			'sheetLink' => trim( (string) ( $body['webViewLink'] ?? '' ) ),
		);
	}

	/**
	 * Upload one headless row-clip PNG into the run Drive folder.
	 *
	 * @return array{ok:bool,link?:string,error?:string}
	 */
	public static function upload_snap( string $folder_id, string $png_path, string $label = '' ): array {
		$folder_id = trim( $folder_id );
		$png_path  = trim( $png_path );
		if ( $folder_id === '' || $png_path === '' || ! is_readable( $png_path ) ) {
			return array( 'ok' => false, 'error' => 'Snap file missing' );
		}
		$bytes = file_get_contents( $png_path );
		if ( ! is_string( $bytes ) || $bytes === '' ) {
			return array( 'ok' => false, 'error' => 'Snap file empty' );
		}
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$slug = preg_replace( '/[^a-z0-9]+/i', '-', strtolower( $label ) );
		$slug = is_string( $slug ) ? trim( $slug, '-' ) : '';
		if ( $slug === '' ) {
			$slug = pathinfo( $png_path, PATHINFO_FILENAME );
		}
		$slug = substr( (string) $slug, 0, 60 );
		$name = 'snap-' . $slug . '-' . substr( md5( $png_path ), 0, 8 ) . '.png';
		$up   = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'           => $name,
				'content'            => $bytes,
				'folderId'           => $folder_id,
				'mime'               => 'image/png',
				'convertToGoogleDoc' => false,
				'convertToGoogleSheet' => false,
				'alsoMatchNames'     => array( $name ),
			)
		);
		$body = isset( $up['body'] ) && is_array( $up['body'] ) ? $up['body'] : array();
		if ( (int) ( $up['statusCode'] ?? 500 ) !== 200 ) {
			return array( 'ok' => false, 'error' => (string) ( $body['error'] ?? 'Snap upload failed' ) );
		}
		$link = trim( (string) ( $body['webViewLink'] ?? '' ) );
		if ( $link === '' ) {
			$id = trim( (string) ( $body['fileId'] ?? '' ) );
			$link = $id !== '' ? ( 'https://drive.google.com/file/d/' . rawurlencode( $id ) . '/view' ) : '';
		}
		if ( $link === '' ) {
			return array( 'ok' => false, 'error' => 'Snap uploaded without a link' );
		}
		return array( 'ok' => true, 'link' => $link );
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @param array<string,mixed>            $rollup
	 * @return array<string,mixed>
	 */
	public static function send_summary(
		string $to,
		string $site_name,
		string $site_id,
		array $rows,
		array $rollup,
		string $folder_link = ''
	): array {
		$api_key = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::agentmail_api_key() : '';
		if ( $api_key === '' ) {
			return array( 'ok' => false, 'error' => 'AgentMail API key is not configured' );
		}
		unset( $api_key );

		$tz   = new DateTimeZone( Neo_Pulse_App_Html_Proof_Schedule::TZ );
		$now  = new DateTime( 'now', $tz );
		$date = $now->format( 'Y-m-d' );
		$name = trim( $site_name ) !== '' ? trim( $site_name ) : ( $site_id !== '' ? $site_id : 'HTML Proof' );
		$counts   = isset( $rollup['counts'] ) && is_array( $rollup['counts'] ) ? $rollup['counts'] : array();
		$overview = trim( (string) ( $rollup['summary'] ?? '' ) );
		if ( $overview === '' ) {
			$overview = 'Proofed ' . (int) ( $counts['pagesAudited'] ?? 0 ) . ' pages.';
		}
		$subj       = $name . ' HTML Proof — ' . (int) ( $counts['fixesApplied'] ?? 0 ) . ' fixes';
		$drive_line = trim( $folder_link ) !== '' ? ( "Drive folder: " . trim( $folder_link ) . "\n\n" ) : '';
		$text       = $name . "\n" . $overview . "\n\n" . $drive_line . "The CSV of fixes is attached.\n";
		$matrix     = self::matrix( $rows );

		return Neo_Pulse_App_Mail::send(
			$to,
			$subj,
			$text,
			array(
				array(
					'fileName' => 'html-proof-' . $date . '.csv',
					'mime'     => 'text/csv',
					'content'  => self::csv( $matrix ),
				),
			),
			'<p>' . esc_html( $name ) . '</p><p>' . esc_html( $overview ) . '</p>'
			. ( $folder_link !== '' ? ( '<p><a href="' . esc_url( $folder_link ) . '">Drive folder</a></p>' ) : '' )
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array<int,array<int,string>>
	 */
	public static function matrix( array $rows ): array {
		$matrix = array(
			array( 'Page title', 'Page URL', 'Issue', 'Action', 'Before', 'After', 'Snap' ),
		);
		$by_url = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$url = (string) ( $row['url'] ?? '' );
			$key = $url !== '' ? $url : ( 'title:' . (string) ( $row['title'] ?? '' ) );
			if ( ! isset( $by_url[ $key ] ) ) {
				$by_url[ $key ] = array(
					'title'  => (string) ( $row['title'] ?? '' ),
					'url'    => $url,
					'action' => 'clean',
					'before' => array(),
					'after'  => array(),
					'snap'   => array(),
				);
			}
			if ( $by_url[ $key ]['title'] === '' && (string) ( $row['title'] ?? '' ) !== '' ) {
				$by_url[ $key ]['title'] = (string) $row['title'];
			}
			$action = strtolower( trim( (string) ( $row['action'] ?? '' ) ) );
			if ( $action === 'error' ) {
				$by_url[ $key ]['action'] = 'error';
			} elseif ( $action === 'fixed' && $by_url[ $key ]['action'] !== 'error' ) {
				$by_url[ $key ]['action'] = 'fixed';
			}
			$before = trim( (string) ( $row['before'] ?? '' ) );
			$after  = trim( (string) ( $row['after'] ?? '' ) );
			$snap   = trim( (string) ( $row['snap'] ?? '' ) );
			if ( $before !== '' && $before !== 'No errors' ) {
				$by_url[ $key ]['before'][] = $before;
			}
			if ( $after !== '' && $after !== 'No errors' ) {
				$by_url[ $key ]['after'][] = $after;
			}
			if ( $snap !== '' ) {
				foreach ( preg_split( '/\r\n|\n|\r/', $snap ) as $line ) {
					$line = trim( (string) $line );
					if ( $line !== '' ) {
						$by_url[ $key ]['snap'][] = $line;
					}
				}
			}
		}
		foreach ( $by_url as $page ) {
			$before = array_values( array_unique( $page['before'] ) );
			$after  = array_values( array_unique( $page['after'] ) );
			$snaps  = array_values( array_unique( $page['snap'] ) );
			$action = (string) $page['action'];
			if ( $action === 'clean' && ( $before !== array() || $after !== array() ) ) {
				$action = 'fixed';
			}
			if ( $action === 'fixed' && $before !== array() && $after === array() ) {
				$action = 'error';
			}
			$matrix[] = array(
				$page['title'],
				$page['url'],
				'html',
				$action,
				$action === 'clean' ? '' : implode( "\n", $before ),
				$action === 'clean' ? 'No errors' : implode( "\n", $after ),
				implode( "\n", $snaps ),
			);
		}
		if ( count( $matrix ) === 1 ) {
			$matrix[] = array( '', '', 'html', 'clean', '', 'No errors', '' );
		}
		return $matrix;
	}

	/**
	 * @param array<int,array<int,string>> $matrix
	 */
	private static function csv( array $matrix ): string {
		$lines = array();
		foreach ( $matrix as $cols ) {
			$out = array();
			foreach ( $cols as $col ) {
				$out[] = '"' . str_replace( '"', '""', (string) $col ) . '"';
			}
			$lines[] = implode( ',', $out );
		}
		return implode( "\n", $lines ) . "\n";
	}
}
