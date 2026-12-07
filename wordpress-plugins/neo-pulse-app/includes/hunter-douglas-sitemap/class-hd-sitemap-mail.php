<?php
/**
 * Google Doc report + AgentMail summary for the Hunter Douglas.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Mail {

	const PARENT_FOLDER_ID = '1-I_na_4srNZR3VthtMEcbVPhJVUzkqnZ';

	/**
	 * @param array<int,array<string,mixed>> $reports
	 * @return array{ok:bool,email:bool,docLink:string,error?:string}
	 */
	public static function deliver( string $to, string $site_name, string $region, int $run_id, array $reports ): array {
		$now      = new DateTime( 'now', new DateTimeZone( Neo_Pulse_App_Hd_Sitemap_Runner::TZ ) );
		$markdown = self::markdown( $site_name, $region, $now, $reports );
		$folder   = Neo_Pulse_App_Google_Drive_Upload::ensure_child_folder(
			self::PARENT_FOLDER_ID,
			$site_name . ' hunter douglas sitemap ' . $now->format( 'Y-m-d Hi' ) . ' run ' . $run_id
		);
		$folder_id = (string) ( $folder['body']['folderId'] ?? '' );
		if ( (int) ( $folder['statusCode'] ?? 500 ) !== 200 || $folder_id === '' ) {
			return array( 'ok' => false, 'email' => false, 'docLink' => '', 'error' => (string) ( $folder['body']['error'] ?? 'Could not create the Google Drive folder' ) );
		}
		$up   = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'             => 'hunter-douglas-sitemap-optimizer',
				'content'              => $markdown,
				'folderId'             => $folder_id,
				'mime'                 => 'text/markdown',
				'convertToGoogleDoc'   => true,
				'convertToGoogleSheet' => false,
				'alsoMatchNames'       => array( 'hunter-douglas-sitemap-optimizer.md', 'hunter-douglas-sitemap-optimizer' ),
			)
		);
		$link = (string) ( $up['body']['webViewLink'] ?? '' );
		if ( (int) ( $up['statusCode'] ?? 500 ) !== 200 || $link === '' ) {
			return array( 'ok' => false, 'email' => false, 'docLink' => '', 'error' => (string) ( $up['body']['error'] ?? 'Could not write the Google Doc' ) );
		}
		if ( Neo_Pulse_App_Secrets::agentmail_api_key() === '' ) {
			return array( 'ok' => false, 'email' => false, 'docLink' => $link, 'error' => 'AgentMail API key is not configured' );
		}
		$counts  = array_count_values( array_map( static fn( $r ) => (string) $r['status'], $reports ) );
		$summary = sprintf(
			'%d pages: %d updated, %d unchanged, %d errors.',
			count( $reports ),
			(int) ( $counts['updated'] ?? 0 ),
			(int) ( $counts['unchanged'] ?? 0 ),
			(int) ( $counts['error'] ?? 0 )
		);
		$subject = substr( $site_name . ': Hunter Douglas sitemap ' . (int) ( $counts['updated'] ?? 0 ) . ' updated', 0, 70 );
		$text    = $site_name . "\n" . $summary . "\n\nGoogle Doc: " . $link . "\n";
		$html    = '<p>' . esc_html( $site_name ) . '</p><p>' . esc_html( $summary ) . '</p><p><a href="' . esc_url( $link ) . '">Open the Hunter Douglas sitemap report</a></p>';
		$sent    = Neo_Pulse_App_Mail::send( $to, $subject, $text, array(), $html );
		if ( empty( $sent['ok'] ) ) {
			return array( 'ok' => false, 'email' => false, 'docLink' => $link, 'error' => (string) ( $sent['error'] ?? 'AgentMail send failed' ) );
		}
		return array( 'ok' => true, 'email' => true, 'docLink' => $link );
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 */
	public static function markdown( string $site_name, string $region, DateTime $now, array $reports ): string {
		$lines = array(
			'# Hunter Douglas: ' . $site_name,
			'',
			'Region ' . ( $region === 'CA' ? 'Canada' : 'United States' ) . '. Generated ' . $now->format( 'Y-m-d H:i' ) . ' MT.',
			'',
			'| Page | Type | Status | Edits | Media | Summary |',
			'| --- | --- | --- | --- | --- | --- |',
		);
		foreach ( $reports as $r ) {
			$edits  = implode( ', ', array_map( static fn( $e ) => (string) $e['ruleId'], $r['edits'] ) );
			$photos = implode( ', ', array_map( static fn( $p ) => $p['photoId'] . ' ' . $p['placement'], $r['photos'] ) );
			$lines[] = '| ' . self::cell( '[' . $r['title'] . '](' . $r['url'] . ')' ) . ' | ' . self::cell( (string) $r['postType'] ) . ' | '
				. self::cell( (string) $r['status'] ) . ' | ' . self::cell( $edits ) . ' | ' . self::cell( $photos ) . ' | ' . self::cell( (string) $r['summary'] ) . ' |';
		}
		$lines[] = '';
		foreach ( $reports as $r ) {
			if ( $r['edits'] === array() && $r['photos'] === array() ) {
				continue;
			}
			$lines[] = '## ' . $r['title'];
			$lines[] = '';
			$lines[] = (string) $r['url'];
			$lines[] = '';
			foreach ( $r['edits'] as $e ) {
				$lines[] = '- ' . $e['ruleId'] . ': ' . $e['reason'];
			}
			foreach ( $r['photos'] as $p ) {
				$lines[] = '- ' . $p['photoId'] . ' (' . $p['placement'] . '): ' . $p['path'];
			}
			$lines[] = '';
		}
		return implode( "\n", $lines ) . "\n";
	}

	private static function cell( string $value ): string {
		$value = trim( str_replace( array( '|', "\r", "\n" ), array( '/', ' ', ' ' ), $value ) );
		return $value !== '' ? $value : '-';
	}
}
