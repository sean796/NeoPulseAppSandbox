<?php
/**
 * AgentMail handoff for Originality and Authority (sean@neodigital.ca).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Originality_Authority_Mail {

	/** Website audits folder the handoffs already live in. */
	const AUDITS_PARENT_FOLDER_ID = '1-I_na_4srNZR3VthtMEcbVPhJVUzkqnZ';

	/**
	 * @return array{ok:bool,folderId?:string,folderLink?:string,error?:string}
	 */
	public static function ensure_folder( string $site_name, int $run_id ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$tz    = new DateTimeZone( Neo_Pulse_App_Originality_Authority_Schedule::TZ );
		$now   = new DateTime( 'now', $tz );
		$name  = trim( $site_name ) !== '' ? trim( $site_name ) : 'Originality and Authority';
		$label = $name . ' originality authority ' . $now->format( 'Y-m-d Hi' ) . ' run ' . $run_id;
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
	 * @param array<int,array<string,mixed>> $reviews
	 * @return array{ok:bool,sheetLink?:string,error?:string}
	 */
	public static function write_progress( string $folder_id, array $reviews ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Google_Drive_Upload' ) ) {
			return array( 'ok' => false, 'error' => 'Google Drive upload is not loaded' );
		}
		$sheet_started = microtime( true );
		$sheet         = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'             => 'originality-authority',
				'content'              => self::csv( $reviews ),
				'folderId'             => $folder_id,
				'mime'                 => 'text/csv',
				'convertToGoogleSheet' => true,
				'convertToGoogleDoc'   => false,
				'alsoMatchNames'       => array( 'originality-authority.csv' ),
				'sheetValues'          => self::reviews_matrix( $reviews ),
			)
		);
		$sheet_ms = (int) round( ( microtime( true ) - $sheet_started ) * 1000 );
		if ( class_exists( 'Neo_Pulse_App_Originality_Authority_Worker' ) ) {
			$sheet_ok = (int) ( $sheet['statusCode'] ?? 500 ) === 200;
			Neo_Pulse_App_Originality_Authority_Worker::note_api(
				array(
					'kind'    => $sheet_ok ? 'publish' : 'publish_fail',
					'url'     => 'https://www.googleapis.com/upload/drive/v3/files',
					'status'  => (int) ( $sheet['statusCode'] ?? 0 ),
					'seconds' => $sheet_ms / 1000,
					'label'   => 'Drive originality-authority sheet',
					'error'   => $sheet_ok ? '' : 'upload failed',
				)
			);
		}
		$sheet_body = isset( $sheet['body'] ) && is_array( $sheet['body'] ) ? $sheet['body'] : array();
		if ( (int) ( $sheet['statusCode'] ?? 500 ) !== 200 ) {
			return array( 'ok' => false, 'error' => (string) ( $sheet_body['error'] ?? 'Could not write the originality-authority CSV' ) );
		}
		return array(
			'ok'        => true,
			'sheetLink' => trim( (string) ( $sheet_body['webViewLink'] ?? '' ) ),
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $reviews
	 * @param array<string,mixed>            $rollup
	 * @return array<string,mixed>
	 */
	public static function send_summary(
		string $to,
		string $site_name,
		string $site_id,
		array $reviews,
		array $rollup,
		string $folder_link = ''
	): array {
		$api_key = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::agentmail_api_key() : '';
		if ( $api_key === '' ) {
			return array( 'ok' => false, 'error' => 'AgentMail API key is not configured' );
		}
		unset( $api_key );

		$tz   = new DateTimeZone( Neo_Pulse_App_Originality_Authority_Schedule::TZ );
		$now  = new DateTime( 'now', $tz );
		$date = $now->format( 'Y-m-d' );
		$when = $now->format( 'M j, Y' ) . ' at ' . $now->format( 'g:i A' ) . ' MT';
		$name = trim( $site_name ) !== '' ? trim( $site_name ) : ( $site_id !== '' ? $site_id : 'Originality and Authority' );

		$counts   = isset( $rollup['counts'] ) && is_array( $rollup['counts'] ) ? $rollup['counts'] : array();
		$subj     = self::subject_line( $name, $counts );
		$overview = trim( (string) ( $rollup['summary'] ?? '' ) );
		if ( $overview === '' ) {
			$overview = 'Reviewed ' . (int) ( $counts['pageCount'] ?? count( $reviews ) ) . ' pages.';
		}
		$drive_line = trim( $folder_link ) !== '' ? ( "Drive folder: " . trim( $folder_link ) . "\n\n" ) : '';
		$text = $name . "\n" . $overview . "\n\n"
			. $drive_line
			. self::plain_sections( $rollup )
			. "\nThe CSV of statements is attached.\n";

		$attachments = array(
			array(
				'fileName' => 'originality-authority-' . $date . '.csv',
				'mime'     => 'text/csv',
				'content'  => self::csv( $reviews ),
			),
		);

		return Neo_Pulse_App_Mail::send(
			$to,
			$subj,
			$text,
			$attachments,
			self::html( $name, $when, $overview, $counts, $folder_link, $rollup )
		);
	}

	/**
	 * @param array<string,mixed> $counts
	 */
	private static function subject_line( string $site_name, array $counts ): string {
		$statements = (int) ( $counts['statementCount'] ?? 0 );
		$major      = (int) ( $counts['major'] ?? 0 );
		$tail       = $statements > 0
			? ( $statements . ' statements (' . $major . ' major)' )
			: 'no pages reviewed';
		$subj = $site_name . ': originality ' . $tail;
		if ( function_exists( 'mb_substr' ) ) {
			return mb_substr( $subj, 0, 70 );
		}
		return substr( $subj, 0, 70 );
	}

	/**
	 * @param array<string,mixed> $rollup
	 */
	private static function plain_sections( array $rollup ): string {
		$parts  = array();
		$counts = isset( $rollup['counts'] ) && is_array( $rollup['counts'] ) ? $rollup['counts'] : array();
		$score  = isset( $counts['aiseoScore'] ) ? (float) $counts['aiseoScore'] : 0.0;
		$letter = (string) ( $counts['aiseoLetter'] ?? '' );
		if ( $letter !== '' ) {
			$parts[] = 'Average overall: ' . $score . '/10 (' . $letter . ')';
		}
		$problems = isset( $rollup['mainProblems'] ) && is_array( $rollup['mainProblems'] ) ? $rollup['mainProblems'] : array();
		if ( count( $problems ) > 0 ) {
			$parts[] = "Biggest weaknesses:\n- " . implode( "\n- ", array_map( 'strval', $problems ) );
		}
		$optional = isset( $rollup['optionalImprovements'] ) && is_array( $rollup['optionalImprovements'] ) ? $rollup['optionalImprovements'] : array();
		if ( count( $optional ) > 0 ) {
			$parts[] = "Biggest opportunities:\n- " . implode( "\n- ", array_map( 'strval', $optional ) );
		}
		$next = isset( $rollup['nextSteps'] ) && is_array( $rollup['nextSteps'] ) ? $rollup['nextSteps'] : array();
		if ( count( $next ) > 0 ) {
			$parts[] = "What needs to happen:\n- " . implode( "\n- ", array_map( 'strval', $next ) );
		}
		return implode( "\n\n", $parts );
	}

	/**
	 * @param array<string,mixed> $counts
	 * @param array<string,mixed> $rollup
	 */
	private static function html(
		string $site_name,
		string $when,
		string $overview,
		array $counts,
		string $folder_link = '',
		array $rollup = array()
	): string {
		$body = '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#202124;">'
			. '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#202124;padding:32px 16px;">'
			. '<tr><td align="center">'
			. '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#303134;border-radius:8px;padding:32px 32px 24px;">'
			. '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;letter-spacing:0.08em;text-transform:uppercase;color:#9aa0a6;">NEO Pulse</td></tr>'
			. '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:28px;color:#e8eaed;padding-top:12px;">' . esc_html( $site_name ) . '</td></tr>'
			. '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#e8eaed;padding-top:16px;">' . esc_html( $overview ) . '</td></tr>'
			. '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;color:#9aa0a6;padding-top:12px;">Originality and Authority, ' . esc_html( $when ) . '</td></tr>'
			. '<tr><td style="padding-top:24px;">'
			. '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
			. self::stat_cell( (string) (int) ( $counts['pagesAudited'] ?? 0 ), 'Pages', '#e8eaed' )
			. self::stat_cell( (string) (int) ( $counts['statementCount'] ?? 0 ), 'Statements', '#fdd663' )
			. self::stat_cell( (string) (int) ( $counts['major'] ?? 0 ), 'Major', '#f28b82' )
			. '</tr></table></td></tr>';

		$body .= self::html_list_section( 'Biggest weaknesses', isset( $rollup['mainProblems'] ) && is_array( $rollup['mainProblems'] ) ? $rollup['mainProblems'] : array() );
		$body .= self::html_list_section( 'Biggest opportunities', isset( $rollup['optionalImprovements'] ) && is_array( $rollup['optionalImprovements'] ) ? $rollup['optionalImprovements'] : array() );

		$folder_link = trim( $folder_link );
		if ( $folder_link !== '' ) {
			$body .= '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;padding-top:20px;"><a href="' . esc_url( $folder_link ) . '" style="color:#8ab4f8;">Open the Drive folder</a></td></tr>';
		}
		$body .= '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;color:#9aa0a6;padding-top:24px;">The CSV of page reviews is attached.</td></tr>'
			. '</table>'
			. '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;color:#9aa0a6;padding:16px 8px 0;">NEO Digital</td></tr></table>'
			. '</td></tr></table></body></html>';
		return $body;
	}

	/**
	 * @param array<int,mixed> $items
	 */
	private static function html_list_section( string $heading, array $items ): string {
		if ( count( $items ) === 0 ) {
			return '';
		}
		$lis = '';
		foreach ( $items as $item ) {
			$text = trim( (string) $item );
			if ( $text === '' ) {
				continue;
			}
			$lis .= '<li style="margin:0 0 8px 0;">' . esc_html( $text ) . '</li>';
		}
		if ( $lis === '' ) {
			return '';
		}
		return '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#e8eaed;padding-top:16px;">'
			. '<strong>' . esc_html( $heading ) . '</strong>'
			. '<ul style="margin:8px 0 0 18px;padding:0;color:#e8eaed;">' . $lis . '</ul>'
			. '</td></tr>';
	}

	private static function stat_cell( string $value, string $label, string $color ): string {
		return '<td width="33%" align="center" style="padding:8px;">'
			. '<div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:32px;color:' . esc_attr( $color ) . ';">' . esc_html( $value ) . '</div>'
			. '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;color:#9aa0a6;padding-top:4px;">' . esc_html( $label ) . '</div>'
			. '</td>';
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array<int,array<int,string>>
	 */
	private static function reviews_matrix( array $rows ): array {
		$matrix   = array();
		$matrix[] = array(
			'Page title',
			'Page URL',
			'Passage',
			'Change to',
		);
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			if ( (string) ( $row['rowKind'] ?? '' ) === 'assessment' ) {
				continue;
			}
			$matrix[] = array(
				(string) ( $row['title'] ?? '' ),
				(string) ( $row['url'] ?? '' ),
				(string) ( $row['quote'] ?? '' ),
				(string) ( $row['suggestedWording'] ?? '' ),
			);
		}
		return $matrix;
	}

	/**
	 * @param array<string,mixed> $block
	 */
	/**
	 * @param mixed $value
	 */
	private static function num_cell( $value ): string {
		if ( ! is_numeric( $value ) ) {
			return '';
		}
		return (string) (float) $value;
	}

	/**
	 * @param array<string,mixed> $block
	 */
	private static function score_cell( array $block, string $key ): string {
		if ( ! array_key_exists( $key, $block ) || ! is_numeric( $block[ $key ] ) ) {
			return '';
		}
		return (string) (float) $block[ $key ];
	}

	/**
	 * @param mixed $list
	 */
	private static function join_list( $list ): string {
		if ( ! is_array( $list ) ) {
			return '';
		}
		$parts = array();
		foreach ( $list as $item ) {
			$text = trim( (string) $item );
			if ( $text !== '' ) {
				$parts[] = $text;
			}
		}
		return implode( "\n", $parts );
	}

	/**
	 * @param mixed $list
	 */
	private static function join_generic( $list ): string {
		if ( ! is_array( $list ) ) {
			return '';
		}
		$parts = array();
		foreach ( $list as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$quote = trim( (string) ( $row['quote'] ?? '' ) );
			$why   = trim( (string) ( $row['why'] ?? '' ) );
			if ( $quote === '' && $why === '' ) {
				continue;
			}
			$parts[] = $quote . ( $why !== '' ? ( ' | ' . $why ) : '' );
		}
		return implode( "\n", $parts );
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function csv( array $rows ): string {
		$matrix = self::reviews_matrix( $rows );
		$lines  = array();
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
			$col   = str_replace( '"', '""', $col );
			$out[] = '"' . $col . '"';
		}
		return implode( ',', $out );
	}
}
