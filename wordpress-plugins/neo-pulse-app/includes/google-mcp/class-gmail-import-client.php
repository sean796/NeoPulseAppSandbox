<?php
/**
 * Server-side Gmail Gemini meeting-notes scanner + linked Google Doc transcript export.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Gmail_Import_Client {

	const GMAIL_LIST_URL      = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
	const GMAIL_MESSAGE_URL   = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/';
	const GMAIL_THREAD_URL    = 'https://gmail.googleapis.com/gmail/v1/users/me/threads/';
	const DRIVE_EXPORT_URL    = 'https://www.googleapis.com/drive/v3/files/';
	const GEMINI_NOTES_SENDER = 'gemini-notes@google.com';
	const OWNER_EMAIL         = 'sean@neodigital.ca';
	const OWNER_FIRST_NAME    = 'sean';
	const MAX_SCAN            = 15;
	const MAX_INBOX_BODY      = 2500;
	const MAX_TRANSCRIPT      = 120000;
	const MEETINGS_QUERY      = 'from:gemini-notes@google.com to:sean@neodigital.ca "Sean"';
	const INBOX_QUERY         = 'in:inbox to:sean@neodigital.ca -category:promotions -category:social -category:updates -from:noreply -from:no-reply -from:agentmail.to -from:gemini-notes@google.com -from:mailer-daemon -from:oddjobdigital.com -subject:"Neo Digital Weekly" -subject:"Accepted:" -subject:"Declined:" -subject:"Tentative:" -subject:"Updated invitation:" -subject:"Canceled event:" -subject:"Password Reset" -subject:"Invitation:"';

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function scan( array $body ): array {
		$access = Neo_Pulse_App_Gmail_Import_Oauth::get_valid_access_token();
		if ( is_wp_error( $access ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array( 'ok' => false, 'error' => $access->get_error_message() ),
			);
		}
		$scope = isset( $body['scope'] ) ? strtolower( trim( (string) $body['scope'] ) ) : 'meetings';
		if ( $scope !== 'inbox' && $scope !== 'meetings' ) {
			$scope = 'meetings';
		}
		$include_bodies = ! empty( $body['includeBodies'] );
		$default_max    = $scope === 'inbox' ? 10 : 15;
		$max            = isset( $body['maxResults'] ) ? (int) $body['maxResults'] : $default_max;
		if ( $max < 1 ) {
			$max = $default_max;
		}
		if ( $max > self::MAX_SCAN ) {
			$max = self::MAX_SCAN;
		}
		$query = isset( $body['query'] ) ? trim( (string) $body['query'] ) : '';
		if ( $query === '' ) {
			$query = $scope === 'inbox' ? self::INBOX_QUERY : self::MEETINGS_QUERY;
		}
		$url = add_query_arg(
			array(
				'q'          => $query,
				'maxResults' => $max,
			),
			self::GMAIL_LIST_URL
		);
		$list = self::google_get( $url, (string) $access );
		if ( is_wp_error( $list ) ) {
			return array(
				'statusCode' => 502,
				'body'       => array( 'ok' => false, 'error' => $list->get_error_message() ),
			);
		}
		$messages     = isset( $list['messages'] ) && is_array( $list['messages'] ) ? $list['messages'] : array();
		$items        = array();
		$seen_threads = array();
		foreach ( $messages as $row ) {
			$id        = isset( $row['id'] ) ? trim( (string) $row['id'] ) : '';
			$thread_id = isset( $row['threadId'] ) ? trim( (string) $row['threadId'] ) : '';
			if ( $id === '' ) {
				continue;
			}
			if ( $thread_id !== '' && isset( $seen_threads[ $thread_id ] ) ) {
				continue;
			}
			$meta = ( $include_bodies || $scope === 'meetings' )
				? self::fetch_message_with_body(
					$id,
					(string) $access,
					$scope === 'meetings' ? self::MAX_TRANSCRIPT : self::MAX_INBOX_BODY
				)
				: self::fetch_message_headers( $id, (string) $access );
			if ( is_wp_error( $meta ) ) {
				continue;
			}
			$from_lower = strtolower( (string) $meta['from'] );
			if ( $scope === 'meetings' ) {
				if ( strpos( $from_lower, self::GEMINI_NOTES_SENDER ) === false ) {
					continue;
				}
				if ( ! self::meeting_directed_at_owner( $meta ) ) {
					continue;
				}
				if ( ! $include_bodies ) {
					unset( $meta['body'] );
				}
			} else {
				if ( self::is_automated_inbox_noise( $from_lower, (string) $meta['subject'] ) ) {
					continue;
				}
			}
			if ( $thread_id !== '' ) {
				$seen_threads[ $thread_id ] = true;
			}
			$items[] = $meta;
		}
		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'       => true,
				'scope'    => $scope,
				'query'    => $query,
				'messages' => $items,
				'count'    => count( $items ),
			),
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function read( array $body ): array {
		$access = Neo_Pulse_App_Gmail_Import_Oauth::get_valid_access_token();
		if ( is_wp_error( $access ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array( 'ok' => false, 'error' => $access->get_error_message() ),
			);
		}
		$message_id = isset( $body['messageId'] ) ? preg_replace( '/[^a-zA-Z0-9_-]/', '', (string) $body['messageId'] ) : '';
		if ( $message_id === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'ok' => false, 'error' => 'messageId is required.' ),
			);
		}
		$full = self::google_get( self::GMAIL_MESSAGE_URL . rawurlencode( $message_id ) . '?format=full', (string) $access );
		if ( is_wp_error( $full ) ) {
			return array(
				'statusCode' => 502,
				'body'       => array( 'ok' => false, 'error' => $full->get_error_message() ),
			);
		}
		$headers   = self::headers_map( isset( $full['payload']['headers'] ) && is_array( $full['payload']['headers'] ) ? $full['payload']['headers'] : array() );
		$subject   = isset( $headers['subject'] ) ? (string) $headers['subject'] : '';
		$from      = isset( $headers['from'] ) ? (string) $headers['from'] : '';
		$date      = isset( $headers['date'] ) ? (string) $headers['date'] : '';
		$thread_id = isset( $full['threadId'] ) ? trim( (string) $full['threadId'] ) : '';
		$payload   = isset( $full['payload'] ) && is_array( $full['payload'] ) ? $full['payload'] : array();
		$body_text = self::extract_body_text( $payload );
		$html_body = self::collect_parts( $payload, 'text/html' );
		$snippet   = isset( $full['snippet'] ) ? (string) $full['snippet'] : '';

		// Include full thread messages for non-Gemini emails so replies have full context.
		if ( $thread_id !== '' && stripos( $from, self::GEMINI_NOTES_SENDER ) === false ) {
			$thread_body = self::fetch_thread_combined_body( $thread_id, (string) $access );
			if ( $thread_body !== '' ) {
				$body_text = $thread_body;
			}
		}
		$doc_ids   = self::extract_google_doc_ids( $body_text . "\n" . $html_body . "\n" . $snippet );
		$transcripts = array();
		foreach ( $doc_ids as $doc_id ) {
			$exported = self::export_google_doc( $doc_id, (string) $access );
			if ( is_wp_error( $exported ) ) {
				$transcripts[] = array(
					'docId'   => $doc_id,
					'ok'      => false,
					'error'   => $exported->get_error_message(),
					'content' => '',
				);
				continue;
			}
			$transcripts[] = array(
				'docId'   => $doc_id,
				'ok'      => true,
				'error'   => '',
				'content' => $exported,
			);
		}
		$combined = self::build_combined_text( $subject, $from, $date, $body_text, $transcripts );
		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'           => true,
				'messageId'    => $message_id,
				'subject'      => $subject,
				'from'         => $from,
				'date'         => $date,
				'emailBody'    => $body_text,
				'docIds'       => $doc_ids,
				'transcripts'  => $transcripts,
				'combinedText' => $combined,
				'charCount'    => strlen( $combined ),
			),
		);
	}

	/**
	 * @return array{id:string,threadId:string,subject:string,from:string,date:string,snippet:string}|WP_Error
	 */
	private static function fetch_message_headers( string $message_id, string $access_token ) {
		$url  = self::GMAIL_MESSAGE_URL . rawurlencode( $message_id ) . '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date';
		$data = self::google_get( $url, $access_token );
		if ( is_wp_error( $data ) ) {
			return $data;
		}
		$headers = self::headers_map( isset( $data['payload']['headers'] ) && is_array( $data['payload']['headers'] ) ? $data['payload']['headers'] : array() );
		return array(
			'id'       => $message_id,
			'threadId' => isset( $data['threadId'] ) ? (string) $data['threadId'] : '',
			'subject'  => isset( $headers['subject'] ) ? (string) $headers['subject'] : '',
			'from'     => isset( $headers['from'] ) ? (string) $headers['from'] : '',
			'date'     => isset( $headers['date'] ) ? (string) $headers['date'] : '',
			'snippet'  => isset( $data['snippet'] ) ? (string) $data['snippet'] : '',
		);
	}

	/**
	 * @return array{id:string,threadId:string,subject:string,from:string,date:string,snippet:string,body:string}|WP_Error
	 */
	private static function fetch_message_with_body( string $message_id, string $access_token, int $max_chars = self::MAX_INBOX_BODY ) {
		$url  = self::GMAIL_MESSAGE_URL . rawurlencode( $message_id ) . '?format=full';
		$data = self::google_get( $url, $access_token );
		if ( is_wp_error( $data ) ) {
			return $data;
		}
		$payload = isset( $data['payload'] ) && is_array( $data['payload'] ) ? $data['payload'] : array();
		$headers = self::headers_map( isset( $payload['headers'] ) && is_array( $payload['headers'] ) ? $payload['headers'] : array() );
		$body    = self::extract_body_text( $payload );
		if ( strlen( $body ) > $max_chars ) {
			$body = substr( $body, 0, $max_chars ) . "\n[truncated]";
		}
		return array(
			'id'       => $message_id,
			'threadId' => isset( $data['threadId'] ) ? (string) $data['threadId'] : '',
			'subject'  => isset( $headers['subject'] ) ? (string) $headers['subject'] : '',
			'from'     => isset( $headers['from'] ) ? (string) $headers['from'] : '',
			'date'     => isset( $headers['date'] ) ? (string) $headers['date'] : '',
			'snippet'  => isset( $data['snippet'] ) ? (string) $data['snippet'] : '',
			'body'     => $body,
		);
	}

	/**
	 * Keep only Gemini meeting notes that have action items or notes directed at Sean.
	 *
	 * @param array<string,mixed> $meta
	 */
	private static function meeting_directed_at_owner( array $meta ): bool {
		$subject = (string) ( $meta['subject'] ?? '' );
		$body    = (string) ( $meta['body'] ?? '' );
		$snippet = (string) ( $meta['snippet'] ?? '' );
		if ( stripos( $body, 'suggested next steps' ) !== false ) {
			$parts = preg_split( '/suggested next steps/i', $body, 2 );
			$tail  = isset( $parts[1] ) ? (string) $parts[1] : '';
			return preg_match( '/\bsean\b/i', $tail ) === 1;
		}
		if ( stripos( $subject, self::OWNER_FIRST_NAME ) !== false ) {
			return true;
		}
		return preg_match( '/\bsean\b/i', $body . ' ' . $snippet ) === 1;
	}

	private static function is_automated_inbox_noise( string $from_lower, string $subject ): bool {
		$blocked_senders = array(
			'gemini-notes@google.com',
			'noreply',
			'no-reply',
			'agentmail.to',
			'mailer-daemon',
			'calendar-notification@google.com',
			'notifications@',
			'oddjobdigital.com',
			'oddbot@',
		);
		foreach ( $blocked_senders as $needle ) {
			if ( strpos( $from_lower, $needle ) !== false ) {
				return true;
			}
		}
		$subject_lower = strtolower( trim( $subject ) );
		$blocked_prefixes = array(
			'accepted:',
			'declined:',
			'tentative:',
			'invitation:',
			'updated invitation:',
			'canceled event:',
			'cancelled event:',
		);
		foreach ( $blocked_prefixes as $prefix ) {
			if ( strpos( $subject_lower, $prefix ) === 0 ) {
				return true;
			}
		}
		if (
			strpos( $subject_lower, 'password reset' ) !== false
			|| strpos( $subject_lower, 'neo digital weekly' ) !== false
		) {
			return true;
		}
		return false;
	}

	/**
	 * @param array<int,array<string,mixed>> $headers
	 * @return array<string,string>
	 */
	private static function headers_map( array $headers ): array {
		$out = array();
		foreach ( $headers as $row ) {
			$name  = isset( $row['name'] ) ? strtolower( trim( (string) $row['name'] ) ) : '';
			$value = isset( $row['value'] ) ? trim( (string) $row['value'] ) : '';
			if ( $name === '' ) {
				continue;
			}
			$out[ $name ] = $value;
		}
		return $out;
	}

	private static function fetch_thread_combined_body( string $thread_id, string $access_token ): string {
		$url  = self::GMAIL_THREAD_URL . rawurlencode( $thread_id ) . '?format=full';
		$data = self::google_get( $url, $access_token );
		if ( is_wp_error( $data ) || empty( $data['messages'] ) || ! is_array( $data['messages'] ) ) {
			return '';
		}
		$parts = array();
		foreach ( $data['messages'] as $msg ) {
			if ( ! is_array( $msg ) ) {
				continue;
			}
			$payload = isset( $msg['payload'] ) && is_array( $msg['payload'] ) ? $msg['payload'] : array();
			$headers = self::headers_map( isset( $payload['headers'] ) && is_array( $payload['headers'] ) ? $payload['headers'] : array() );
			$text    = self::extract_body_text( $payload );
			if ( $text === '' ) {
				$text = isset( $msg['snippet'] ) ? trim( (string) $msg['snippet'] ) : '';
			}
			if ( $text === '' ) {
				continue;
			}
			$parts[] = implode(
				"\n",
				array(
					'From: ' . (string) ( $headers['from'] ?? '' ),
					'Date: ' . (string) ( $headers['date'] ?? '' ),
					$text,
				)
			);
		}
		return trim( implode( "\n\n---\n\n", $parts ) );
	}

	/**
	 * @param array<string,mixed> $payload
	 */
	private static function extract_body_text( array $payload ): string {
		$plain = self::collect_parts( $payload, 'text/plain' );
		$html  = self::collect_parts( $payload, 'text/html' );
		if ( $html === '' ) {
			return $plain;
		}
		$stripped = wp_strip_all_tags( html_entity_decode( $html, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		$stripped = preg_replace( "/[ \t]+/", ' ', (string) $stripped );
		$stripped = preg_replace( "/\n{3,}/", "\n\n", (string) $stripped );
		$stripped = trim( (string) $stripped );
		if ( $plain !== '' && ( strlen( $plain ) >= 80 || strlen( $stripped ) <= strlen( $plain ) + 40 ) ) {
			return $plain;
		}
		return $stripped !== '' ? $stripped : $plain;
	}

	/**
	 * @param array<string,mixed> $payload
	 */
	private static function collect_parts( array $payload, string $mime ): string {
		$chunks = array();
		self::walk_parts( $payload, $mime, $chunks );
		return trim( implode( "\n\n", $chunks ) );
	}

	/**
	 * @param array<string,mixed> $part
	 * @param array<int,string>   $chunks
	 */
	private static function walk_parts( array $part, string $mime, array &$chunks ): void {
		$part_mime = isset( $part['mimeType'] ) ? strtolower( trim( (string) $part['mimeType'] ) ) : '';
		if ( $part_mime === strtolower( $mime ) && ! empty( $part['body']['data'] ) ) {
			$decoded = self::decode_base64url( (string) $part['body']['data'] );
			if ( $decoded !== '' ) {
				$chunks[] = $decoded;
			}
		}
		if ( empty( $part['parts'] ) || ! is_array( $part['parts'] ) ) {
			return;
		}
		foreach ( $part['parts'] as $child ) {
			if ( is_array( $child ) ) {
				self::walk_parts( $child, $mime, $chunks );
			}
		}
	}

	private static function decode_base64url( string $data ): string {
		$normalized = strtr( $data, '-_', '+/' );
		$pad        = strlen( $normalized ) % 4;
		if ( $pad > 0 ) {
			$normalized .= str_repeat( '=', 4 - $pad );
		}
		$decoded = base64_decode( $normalized, true );
		return is_string( $decoded ) ? $decoded : '';
	}

	/**
	 * @return array<int,string>
	 */
	private static function extract_google_doc_ids( string $text ): array {
		$ids = array();
		if ( preg_match_all( '#docs\.google\.com/document/d/([a-zA-Z0-9_-]+)#', $text, $matches ) ) {
			foreach ( $matches[1] as $id ) {
				$id = trim( (string) $id );
				if ( $id !== '' ) {
					$ids[ $id ] = $id;
				}
			}
		}
		return array_values( $ids );
	}

	/**
	 * @return string|WP_Error
	 */
	private static function export_google_doc( string $doc_id, string $access_token ) {
		$url      = self::DRIVE_EXPORT_URL . rawurlencode( $doc_id ) . '/export?mimeType=' . rawurlencode( 'text/plain' );
		$response = wp_remote_get(
			$url,
			array(
				'timeout' => 45,
				'headers' => array(
					'Authorization' => 'Bearer ' . $access_token,
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$body = (string) wp_remote_retrieve_body( $response );
		if ( $code < 200 || $code >= 300 ) {
			$json = json_decode( $body, true );
			$msg  = is_array( $json ) && ! empty( $json['error']['message'] )
				? (string) $json['error']['message']
				: 'Could not export Google Doc ' . $doc_id . ' (HTTP ' . $code . ').';
			return new WP_Error( 'neo_pulse_gmail_import_doc', $msg );
		}
		$text = trim( $body );
		if ( strlen( $text ) > self::MAX_TRANSCRIPT ) {
			$text = substr( $text, 0, self::MAX_TRANSCRIPT ) . "\n\n[Transcript truncated at " . self::MAX_TRANSCRIPT . " characters.]";
		}
		return $text;
	}

	/**
	 * @param array<int,array{docId:string,ok:bool,error:string,content:string}> $transcripts
	 */
	private static function build_combined_text( string $subject, string $from, string $date, string $email_body, array $transcripts ): string {
		$parts   = array();
		$parts[] = 'Meeting notes email';
		$parts[] = 'Subject: ' . $subject;
		$parts[] = 'From: ' . $from;
		$parts[] = 'Date: ' . $date;
		$parts[] = '';
		$parts[] = '=== Email body / Gemini notes ===';
		$parts[] = $email_body;
		foreach ( $transcripts as $row ) {
			$parts[] = '';
			$parts[] = '=== Linked Google Doc ' . $row['docId'] . ' ===';
			if ( empty( $row['ok'] ) ) {
				$parts[] = '[Could not export: ' . (string) $row['error'] . ']';
				continue;
			}
			$parts[] = (string) $row['content'];
		}
		$combined = trim( implode( "\n", $parts ) );
		if ( strlen( $combined ) <= self::MAX_TRANSCRIPT + 20000 ) {
			return $combined;
		}
		// Keep email/summary first; truncate only the tail.
		return substr( $combined, 0, self::MAX_TRANSCRIPT + 20000 ) . "\n\n[Combined packet truncated.]";
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function google_get( string $url, string $access_token ) {
		$response = wp_remote_get(
			$url,
			array(
				'timeout' => 30,
				'headers' => array(
					'Authorization' => 'Bearer ' . $access_token,
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( $code < 200 || $code >= 300 || ! is_array( $data ) ) {
			$msg = is_array( $data ) && ! empty( $data['error']['message'] )
				? (string) $data['error']['message']
				: 'Google API request failed (HTTP ' . $code . ').';
			return new WP_Error( 'neo_pulse_gmail_import_api', $msg );
		}
		return $data;
	}
}
