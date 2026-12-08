<?php
/**
 * Google Doc Fix Brief for AISEO Blog Audit (no email step).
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
		$label = $name . ' aiseo fix brief ' . $now->format( 'Y-m-d Hi' ) . ' run ' . $run_id;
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
				'fileName'             => 'aiseo-fix-brief',
				'content'              => $markdown,
				'folderId'             => $folder_id,
				'mime'                 => 'text/markdown',
				'convertToGoogleDoc'   => true,
				'convertToGoogleSheet' => false,
				'alsoMatchNames'       => array( 'aiseo-fix-brief.md', 'aiseo-fix-brief', 'aiseo-blog-audit' ),
			)
		);
		$body = isset( $up['body'] ) && is_array( $up['body'] ) ? $up['body'] : array();
		if ( (int) ( $up['statusCode'] ?? 500 ) !== 200 ) {
			return array( 'ok' => false, 'error' => (string) ( $body['error'] ?? 'Could not write the AISEO fix brief Google Doc' ) );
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
	 * Build a concise executive Fix Brief showing ONLY what Neo MCP changed and any remaining fails.
	 * Never dumps passing checklist rows.
	 *
	 * @param array<int,array<string,mixed>> $reports
	 */
	public static function markdown_from_reports( string $site_name, array $reports ): string {
		$name = trim( $site_name ) !== '' ? trim( $site_name ) : 'AISEO Fix Brief';
		$tz   = new DateTimeZone( Neo_Pulse_App_Aiseo_Audit_Schedule::TZ );
		$now  = new DateTime( 'now', $tz );

		$total_changes   = 0;
		$total_remaining = 0;
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$changes = isset( $report['changes'] ) && is_array( $report['changes'] ) ? $report['changes'] : array();
			$rem     = self::remaining_fails( $report );
			$total_changes   += count( $changes );
			$total_remaining += count( $rem );
		}

		$lines = array(
			'# AISEO Fix Brief: ' . $name,
			'',
			'Generated ' . $now->format( 'Y-m-d H:i' ) . ' MT | '
				. count( $reports ) . ' post(s) audited via Neo MCP | '
				. $total_changes . ' change(s) applied'
				. ( $total_remaining > 0 ? ( ' | ' . $total_remaining . ' item(s) still need attention' ) : '' ),
			'',
			'| Post | Before | After | Changes Applied | Remaining |',
			'| --- | --- | --- | --- | --- |',
		);

		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$title   = trim( (string) ( $report['title'] ?? '' ) );
			$url     = trim( (string) ( $report['url'] ?? '' ) );
			$label   = $title !== '' ? $title : $url;
			$before  = self::score_cell( $report, 'before' );
			$after   = self::score_cell( $report, 'after' );
			$changes = isset( $report['changes'] ) && is_array( $report['changes'] ) ? $report['changes'] : array();
			$fixed   = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] ) ? $report['fixedIds'] : array();
			$rem     = self::remaining_fails( $report );
			$error   = trim( (string) ( $report['error'] ?? '' ) );

			$change_cell = count( $changes ) > 0
				? ( count( $changes ) . ( $fixed !== array() ? ' (' . implode( ', ', array_map( 'strval', $fixed ) ) . ')' : '' ) )
				: ( $fixed !== array() ? implode( ', ', array_map( 'strval', $fixed ) ) : '0' );
			$rem_cell    = $error !== ''
				? ( 'error: ' . $error )
				: ( count( $rem ) > 0 ? implode( ', ', array_map( static function ( $r ) { return (string) ( $r['id'] ?? '' ); }, $rem ) ) : 'None' );

			$lines[] = '| ' . self::md_cell( $label ) . ' | ' . self::md_cell( $before ) . ' | ' . self::md_cell( $after ) . ' | ' . self::md_cell( $change_cell ) . ' | ' . self::md_cell( $rem_cell ) . ' |';
		}

		$lines[] = '';

		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$title   = trim( (string) ( $report['title'] ?? '' ) );
			$url     = trim( (string) ( $report['url'] ?? '' ) );
			$changes = isset( $report['changes'] ) && is_array( $report['changes'] ) ? $report['changes'] : array();
			$fixed   = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] ) ? $report['fixedIds'] : array();
			$rem     = self::remaining_fails( $report );
			$error   = trim( (string) ( $report['error'] ?? '' ) );

			$lines[] = '## ' . ( $title !== '' ? $title : ( 'Post ' . (int) ( $report['postId'] ?? 0 ) ) );
			if ( $url !== '' ) {
				$lines[] = '';
				$lines[] = $url;
			}
			$lines[] = '';
			$lines[] = '**Score:** ' . self::score_cell( $report, 'before' ) . ' -> ' . self::score_cell( $report, 'after' );
			if ( $error !== '' ) {
				$lines[] = '';
				$lines[] = '**Error:** ' . $error;
			}

			$lines[] = '';
			$lines[] = '### What Neo MCP Changed';
			if ( $changes !== array() ) {
				foreach ( $changes as $chg ) {
					if ( ! is_array( $chg ) ) {
						continue;
					}
					$rid     = trim( (string) ( $chg['rowId'] ?? '' ) );
					$summary = trim( (string) ( $chg['summary'] ?? 'Updated post content' ) );
					$before  = trim( (string) ( $chg['before'] ?? '' ) );
					$after   = trim( (string) ( $chg['after'] ?? '' ) );
					$prefix  = $rid !== '' ? ( '**[' . $rid . ']** ' ) : '';
					$lines[] = '- ' . $prefix . $summary;
					if ( $before !== '' && $after !== '' && $before !== $after ) {
						$lines[] = '  - Before: ' . $before;
						$lines[] = '  - After: ' . $after;
					}
				}
			} elseif ( $fixed !== array() ) {
				$lines[] = '- Fixed checklist rows via Neo MCP: ' . implode( ', ', array_map( 'strval', $fixed ) );
			} else {
				$lines[] = '- No edits needed.';
			}

			if ( $rem !== array() ) {
				$lines[] = '';
				$lines[] = '### Still Needs Attention';
				foreach ( $rem as $row ) {
					$rid      = trim( (string) ( $row['id'] ?? '' ) );
					$evidence = trim( (string) ( $row['evidence'] ?? '' ) );
					$fix      = trim( (string) ( $row['fix'] ?? '' ) );
					$detail   = $evidence;
					if ( $fix !== '' ) {
						$detail .= ( $detail !== '' ? ' -> ' : '' ) . $fix;
					}
					$lines[] = '- **[' . $rid . ']** ' . ( $detail !== '' ? $detail : 'Unresolved check' );
				}
			}
			$lines[] = '';
		}

		return implode( "\n", $lines ) . "\n";
	}

	/**
	 * @param array<string,mixed> $report
	 * @return array<int,array{id:string,evidence:string,fix:string}>
	 */
	private static function remaining_fails( array $report ): array {
		if ( isset( $report['remaining'] ) && is_array( $report['remaining'] ) ) {
			return $report['remaining'];
		}
		$out  = array();
		$rows = isset( $report['rows'] ) && is_array( $report['rows'] ) ? $report['rows'] : array();
		foreach ( $rows as $row ) {
			if ( is_array( $row ) && strtolower( trim( (string) ( $row['status'] ?? '' ) ) ) === 'fail' ) {
				$out[] = array(
					'id'       => strtoupper( trim( (string) ( $row['id'] ?? '' ) ) ),
					'evidence' => trim( (string) ( $row['evidence'] ?? '' ) ),
					'fix'      => trim( (string) ( $row['fix'] ?? '' ) ),
				);
			}
		}
		return $out;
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
}
