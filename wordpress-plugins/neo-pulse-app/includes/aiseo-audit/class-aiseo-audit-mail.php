<?php
/**
 * AgentMail + Google Doc for AISEO Blog Audit.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Aiseo_Audit_Mail {

	const AUDITS_PARENT_FOLDER_ID = '1-I_na_4srNZR3VthtMEcbVPhJVUzkqnZ';

	/**
	 * @return array{ok:bool,folderId?:string,folderLink?:string,error?:string}
	 */
	public static function ensure_folder( string $site_name, int $run_id ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$tz    = new DateTimeZone( Neo_Pulse_App_Aiseo_Audit_Schedule::TZ );
		$now   = new DateTime( 'now', $tz );
		$name  = trim( $site_name ) !== '' ? trim( $site_name ) : 'AISEO Blog Audit';
		$label = $name . ' aiseo blog audit ' . $now->format( 'Y-m-d Hi' ) . ' run ' . $run_id;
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
	 * @return array{ok:bool,docLink?:string,error?:string}
	 */
	public static function write_report( string $folder_id, string $markdown ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$up = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'             => 'aiseo-blog-audit',
				'content'              => $markdown,
				'folderId'             => $folder_id,
				'mime'                 => 'text/markdown',
				'convertToGoogleDoc'   => true,
				'convertToGoogleSheet' => false,
				'alsoMatchNames'       => array( 'aiseo-blog-audit.md', 'aiseo-blog-audit' ),
			)
		);
		$body = isset( $up['body'] ) && is_array( $up['body'] ) ? $up['body'] : array();
		if ( (int) ( $up['statusCode'] ?? 500 ) !== 200 ) {
			return array( 'ok' => false, 'error' => (string) ( $body['error'] ?? 'Could not write the AISEO audit Google Doc' ) );
		}
		$link = trim( (string) ( $body['webViewLink'] ?? '' ) );
		if ( $link === '' ) {
			$file_id = trim( (string) ( $body['fileId'] ?? '' ) );
			$link    = $file_id !== '' ? ( 'https://docs.google.com/document/d/' . rawurlencode( $file_id ) . '/edit' ) : '';
		}
		if ( $link === '' ) {
			return array( 'ok' => false, 'error' => 'Google Doc uploaded without a link' );
		}
		return array( 'ok' => true, 'docLink' => $link );
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 */
	public static function markdown_from_reports( string $site_name, array $reports ): string {
		$name = trim( $site_name ) !== '' ? trim( $site_name ) : 'AISEO Blog Audit';
		$tz   = new DateTimeZone( Neo_Pulse_App_Aiseo_Audit_Schedule::TZ );
		$now  = new DateTime( 'now', $tz );
		$lines = array(
			'# AISEO Blog Audit: ' . $name,
			'',
			'Generated ' . $now->format( 'Y-m-d H:i' ) . ' MT',
			'',
		);
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$label   = trim( (string) ( $report['title'] ?? '' ) );
			$label   = $label !== '' ? $label : trim( (string) ( $report['url'] ?? '' ) );
			$lines[] = '- **Score: ' . self::score_cell( $report, 'before' ) . ' -> ' . self::score_cell( $report, 'after' ) . '** ' . $label;
		}
		array_push(
			$lines,
			'',
			'| Post | Pre | After | Fixed | Status |',
			'| --- | --- | --- | --- | --- |'
		);
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$title  = trim( (string) ( $report['title'] ?? '' ) );
			$url    = trim( (string) ( $report['url'] ?? '' ) );
			$label  = $title !== '' ? $title : $url;
			$before = self::score_cell( $report, 'before' );
			$after  = self::score_cell( $report, 'after' );
			$fixed  = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] )
				? implode( ', ', array_map( 'strval', $report['fixedIds'] ) )
				: '';
			$error  = trim( (string) ( $report['error'] ?? '' ) );
			$status = $error !== '' ? ( 'error: ' . $error ) : 'ok';
			$lines[] = '| ' . self::md_cell( $label ) . ' | ' . self::md_cell( $before ) . ' | ' . self::md_cell( $after ) . ' | ' . self::md_cell( $fixed ) . ' | ' . self::md_cell( $status ) . ' |';
		}
		$lines[] = '';
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$title = trim( (string) ( $report['title'] ?? '' ) );
			$url   = trim( (string) ( $report['url'] ?? '' ) );
			$lines[] = '## ' . ( $title !== '' ? $title : ( 'Post ' . (int) ( $report['postId'] ?? 0 ) ) );
			if ( $url !== '' ) {
				$lines[] = '';
				$lines[] = $url;
			}
			$lines[] = '';
			$lines[] = '- Pre: ' . self::score_cell( $report, 'before' );
			$lines[] = '- After: ' . self::score_cell( $report, 'after' );
			$fixed   = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] ) ? $report['fixedIds'] : array();
			if ( $fixed !== array() ) {
				$lines[] = '- Fixed: ' . implode( ', ', array_map( 'strval', $fixed ) );
			}
			$error = trim( (string) ( $report['error'] ?? '' ) );
			if ( $error !== '' ) {
				$lines[] = '- Error: ' . $error;
			}
			$rows = isset( $report['rows'] ) && is_array( $report['rows'] ) ? $report['rows'] : array();
			if ( $rows !== array() ) {
				$lines[] = '';
				$lines[] = '| ID | Status | Evidence |';
				$lines[] = '| --- | --- | --- |';
				foreach ( $rows as $row ) {
					if ( ! is_array( $row ) ) {
						continue;
					}
					$lines[] = '| ' . self::md_cell( (string) ( $row['id'] ?? '' ) )
						. ' | ' . self::md_cell( (string) ( $row['status'] ?? '' ) )
						. ' | ' . self::md_cell( (string) ( $row['evidence'] ?? '' ) ) . ' |';
				}
			}
			$lines[] = '';
		}
		return implode( "\n", $lines ) . "\n";
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 * @param array<string,mixed>            $rollup
	 * @return array<string,mixed>
	 */
	public static function send_summary(
		string $to,
		string $site_name,
		string $site_id,
		array $reports,
		array $rollup,
		string $doc_link = ''
	): array {
		$api_key = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::agentmail_api_key() : '';
		if ( $api_key === '' ) {
			return array( 'ok' => false, 'error' => 'AgentMail API key is not configured' );
		}
		unset( $api_key );

		$tz   = new DateTimeZone( Neo_Pulse_App_Aiseo_Audit_Schedule::TZ );
		$now  = new DateTime( 'now', $tz );
		$when = $now->format( 'M j, Y' ) . ' at ' . $now->format( 'g:i A' ) . ' MT';
		$name = trim( $site_name ) !== '' ? trim( $site_name ) : ( $site_id !== '' ? $site_id : 'AISEO Blog Audit' );
		$counts   = isset( $rollup['counts'] ) && is_array( $rollup['counts'] ) ? $rollup['counts'] : array();
		$overview = trim( (string) ( $rollup['summary'] ?? '' ) );
		if ( $overview === '' ) {
			$overview = 'Audited ' . (int) ( $counts['postsAudited'] ?? count( $reports ) ) . ' posts.';
		}
		$subj = $name . ': AISEO audit ' . (int) ( $counts['postsAudited'] ?? count( $reports ) ) . ' posts';
		if ( function_exists( 'mb_substr' ) ) {
			$subj = mb_substr( $subj, 0, 70 );
		} else {
			$subj = substr( $subj, 0, 70 );
		}
		$doc_line = trim( $doc_link ) !== '' ? ( "Google Doc: " . trim( $doc_link ) . "\n\n" ) : '';
		$text     = $name . "\n" . $overview . "\n\n" . $doc_line . self::plain_score_table( $reports );
		$html     = '<p>' . esc_html( $name ) . '</p>'
			. '<p>' . esc_html( $overview ) . '</p>'
			. '<p>' . esc_html( $when ) . '</p>'
			. ( $doc_link !== '' ? ( '<p><a href="' . esc_url( $doc_link ) . '">Open AISEO audit Google Doc</a></p>' ) : '' )
			. self::html_score_table( $reports );

		return Neo_Pulse_App_Mail::send( $to, $subj, $text, array(), $html );
	}

	/**
	 * @param array<string,mixed> $report
	 */
	private static function score_cell( array $report, string $phase ): string {
		$score  = isset( $report[ $phase . 'Score' ] ) ? (float) $report[ $phase . 'Score' ] : null;
		$letter = trim( (string) ( $report[ $phase . 'Letter' ] ?? '' ) );
		if ( $score === null && $letter === '' ) {
			return '-';
		}
		$num = ( $score === null ? '?' : (string) round( $score ) ) . '/100';
		return $letter !== '' ? ( $num . ' (' . $letter . ')' ) : $num;
	}

	private static function md_cell( string $value ): string {
		$value = str_replace( array( '|', "\r", "\n" ), array( '/', ' ', ' ' ), $value );
		return trim( $value ) !== '' ? trim( $value ) : '-';
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 */
	private static function plain_score_table( array $reports ): string {
		$lines = array( 'Post | Pre | After | Fixed' );
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$title = trim( (string) ( $report['title'] ?? $report['url'] ?? '' ) );
			$fixed = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] )
				? implode( ',', array_map( 'strval', $report['fixedIds'] ) )
				: '';
			$lines[] = $title . ' | ' . self::score_cell( $report, 'before' ) . ' | ' . self::score_cell( $report, 'after' ) . ' | ' . $fixed;
		}
		return implode( "\n", $lines ) . "\n";
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 */
	private static function html_score_table( array $reports ): string {
		$rows = '';
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$title = trim( (string) ( $report['title'] ?? $report['url'] ?? '' ) );
			$fixed = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] )
				? implode( ', ', array_map( 'strval', $report['fixedIds'] ) )
				: '';
			$rows .= '<tr>'
				. '<td>' . esc_html( $title ) . '</td>'
				. '<td>' . esc_html( self::score_cell( $report, 'before' ) ) . '</td>'
				. '<td>' . esc_html( self::score_cell( $report, 'after' ) ) . '</td>'
				. '<td>' . esc_html( $fixed ) . '</td>'
				. '</tr>';
		}
		return '<table><thead><tr><th>Post</th><th>Pre</th><th>After</th><th>Fixed</th></tr></thead><tbody>'
			. $rows
			. '</tbody></table>';
	}
}
