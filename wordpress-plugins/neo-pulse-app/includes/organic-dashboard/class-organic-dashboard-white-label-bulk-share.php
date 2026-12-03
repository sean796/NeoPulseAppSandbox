<?php
/**
 * Bulk white-label share links → Google Sheet in the NEO Pulse Drive folder.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label_Bulk_Share {

	/**
	 * Sign share links for each siteId and upload a Sheet into NEO Pulse workspace.
	 *
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function bulk_share_sheet( array $body ): array {
		$user = class_exists( 'Neo_Pulse_App_Auth_Session' ) ? Neo_Pulse_App_Auth_Session::require_user() : null;
		if ( ! is_array( $user ) || empty( $user['id'] ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Sign in to create a White Label Share Sheet.',
				),
			);
		}

		$raw_ids = isset( $body['siteIds'] ) && is_array( $body['siteIds'] ) ? $body['siteIds'] : array();
		$site_ids = array();
		foreach ( $raw_ids as $raw ) {
			$id = trim( (string) $raw );
			if ( $id !== '' && ! in_array( $id, $site_ids, true ) ) {
				$site_ids[] = $id;
			}
		}
		if ( empty( $site_ids ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array(
					'ok'    => false,
					'error' => 'siteIds is required.',
				),
			);
		}

		$start = isset( $body['startDate'] ) ? trim( (string) $body['startDate'] ) : '';
		$end   = isset( $body['endDate'] ) ? trim( (string) $body['endDate'] ) : '';

		$rows = array();
		foreach ( $site_ids as $site_id ) {
			$issue_body = array( 'siteId' => $site_id );
			if ( $start !== '' && $end !== '' ) {
				$issue_body['startDate'] = $start;
				$issue_body['endDate']   = $end;
			}
			$issued = Neo_Pulse_App_Organic_Dashboard_White_Label::issue_link( $issue_body );
			if ( (int) ( $issued['statusCode'] ?? 500 ) !== 200 ) {
				return $issued;
			}
			$issued_body = isset( $issued['body'] ) && is_array( $issued['body'] ) ? $issued['body'] : array();
			if ( empty( $issued_body['ok'] ) || empty( $issued_body['shareUrl'] ) ) {
				$error = isset( $issued_body['error'] ) ? trim( (string) $issued_body['error'] ) : '';
				return array(
					'statusCode' => 502,
					'body'       => array(
						'ok'    => false,
						'error' => $error !== '' ? $error : 'Failed to issue share link for site ' . $site_id . '.',
					),
				);
			}
			$rows[] = array(
				'client'     => (string) ( $issued_body['siteName'] ?? $site_id ),
				'siteUrl'    => (string) ( $issued_body['siteUrl'] ?? '' ),
				'shareUrl'   => (string) $issued_body['shareUrl'],
				'agencyUrl'  => (string) ( $issued_body['accountsUrl'] ?? '' ),
			);
		}

		$workspace = Neo_Pulse_App_Google_Drive_Upload::resolve_neo_pulse_workspace_folder();
		if ( (int) ( $workspace['statusCode'] ?? 500 ) !== 200 ) {
			$workspace_body = isset( $workspace['body'] ) && is_array( $workspace['body'] ) ? $workspace['body'] : array();
			$error          = isset( $workspace_body['error'] ) ? trim( (string) $workspace_body['error'] ) : '';
			return array(
				'statusCode' => (int) ( $workspace['statusCode'] ?? 502 ),
				'body'       => array(
					'ok'    => false,
					'error' => $error !== '' ? $error : 'Could not resolve NEO Pulse workspace folder.',
				),
			);
		}
		$workspace_body = isset( $workspace['body'] ) && is_array( $workspace['body'] ) ? $workspace['body'] : array();
		$folder_id      = (string) ( $workspace_body['folderId'] ?? '' );
		if ( strlen( $folder_id ) < 10 ) {
			return array(
				'statusCode' => 502,
				'body'       => array(
					'ok'    => false,
					'error' => 'Could not resolve NEO Pulse workspace folder.',
				),
			);
		}

		$csv = self::build_csv( $rows );
		$file_name = 'White Label Report Share Links - ' . gmdate( 'M Y' ) . '.csv';
		$upload    = Neo_Pulse_App_Google_Drive_Upload::upload_deliverable(
			array(
				'fileName'              => $file_name,
				'content'               => $csv,
				'folderId'              => $folder_id,
				'mime'                  => 'text/csv',
				'convertToGoogleSheet'  => true,
			)
		);
		if ( (int) ( $upload['statusCode'] ?? 500 ) !== 200 ) {
			$upload_body = isset( $upload['body'] ) && is_array( $upload['body'] ) ? $upload['body'] : array();
			$error       = isset( $upload_body['error'] ) ? trim( (string) $upload_body['error'] ) : '';
			return array(
				'statusCode' => (int) ( $upload['statusCode'] ?? 502 ),
				'body'       => array(
					'ok'    => false,
					'error' => $error !== '' ? $error : 'Google Drive upload failed.',
				),
			);
		}
		$upload_body = isset( $upload['body'] ) && is_array( $upload['body'] ) ? $upload['body'] : array();
		$file_id     = (string) ( $upload_body['fileId'] ?? '' );
		$link        = (string) ( $upload_body['webViewLink'] ?? '' );
		if ( $link === '' && $file_id !== '' ) {
			$link = 'https://docs.google.com/spreadsheets/d/' . rawurlencode( $file_id ) . '/edit';
		}
		if ( $link === '' ) {
			return array(
				'statusCode' => 502,
				'body'       => array(
					'ok'    => false,
					'error' => 'Google Drive upload returned no Sheet link.',
				),
			);
		}

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'          => true,
				'webViewLink' => $link,
				'fileId'      => $file_id,
				'rowCount'    => count( $rows ),
				'folderId'    => $folder_id,
			),
		);
	}

	/**
	 * @param array<int,array{client:string,siteUrl:string,shareUrl:string,agencyUrl:string}> $rows
	 */
	private static function build_csv( array $rows ): string {
		$lines = array( self::csv_line( array( 'Client', 'Site URL', 'Share URL', 'Agency URL' ) ) );
		foreach ( $rows as $row ) {
			$lines[] = self::csv_line(
				array(
					$row['client'],
					$row['siteUrl'],
					$row['shareUrl'],
					$row['agencyUrl'],
				)
			);
		}
		return implode( "\r\n", $lines ) . "\r\n";
	}

	/**
	 * @param array<int,string> $fields
	 */
	private static function csv_line( array $fields ): string {
		$out = array();
		foreach ( $fields as $field ) {
			$out[] = '"' . str_replace( '"', '""', (string) $field ) . '"';
		}
		return implode( ',', $out );
	}
}
