<?php
/**
 * WordPress media upload and list (POST /upload-media, POST /list-media).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Wp_Media {

	/**
	 * @param array<string,mixed> $body Request body.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function upload_media( $body ) {
		$site_url      = isset( $body['siteUrl'] ) ? (string) $body['siteUrl'] : '';
		$username      = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_password  = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		$image_base64  = isset( $body['imageBase64'] ) ? (string) $body['imageBase64'] : '';
		$filename      = isset( $body['filename'] ) ? (string) $body['filename'] : '';
		$title         = isset( $body['title'] ) ? (string) $body['title'] : '';
		$alt           = isset( $body['alt'] ) ? trim( (string) $body['alt'] ) : '';
		if ( $alt === '' && isset( $body['altText'] ) ) {
			$alt = trim( (string) $body['altText'] );
		}

		if ( $site_url === '' || $username === '' || $app_password === '' || $image_base64 === '' ) {
			return array(
				400,
				array(
					'success' => false,
					'error'   => 'Missing required fields: siteUrl, username, appPassword, imageBase64',
				),
			);
		}

		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$mime_type  = 'image/png';
		$base64     = $image_base64;
		if ( strpos( $base64, ',' ) !== false ) {
			$parts = explode( ',', $base64, 2 );
			if ( preg_match( '/data:([^;]+)/', $parts[0], $m ) ) {
				$mime_type = $m[1];
			}
			$base64 = $parts[1];
		}

		$image_buffer = base64_decode( $base64, true );
		if ( $image_buffer === false ) {
			return array( 400, array( 'success' => false, 'error' => 'Invalid base64 image data' ) );
		}

		$extension = 'png';
		if ( stripos( $mime_type, 'jpeg' ) !== false || stripos( $mime_type, 'jpg' ) !== false ) {
			$extension = 'jpg';
		} elseif ( stripos( $mime_type, 'webp' ) !== false ) {
			$extension = 'webp';
		} elseif ( stripos( $mime_type, 'gif' ) !== false ) {
			$extension = 'gif';
		}

		$final_filename = $filename !== '' ? $filename : ( 'image-' . time() . '.' . $extension );
		// Attachment slug must come from the filename, not the human title.
		$media_slug  = self::slug_from_filename( $final_filename );
		$media_title = $title !== '' ? $title : $final_filename;

		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return array( 200, array( 'success' => false, 'error' => 'Neo MCP client is not loaded' ) );
		}

		$payload = array(
			// URL-safe alphabet. A raw "+" in the MCP PHP payload is decoded as a space and strict base64 fails.
			'base64'   => strtr( base64_encode( $image_buffer ), '+/', '-_' ),
			'filename' => $final_filename,
			'title'    => $media_title,
			'slug'     => $media_slug,
			'alt'      => $alt,
			'mime'     => $mime_type,
		);
		$payload_json = wp_json_encode( $payload );
		$code         = 'return (function(){ $a=json_decode(' . wp_json_encode( $payload_json ) . ', true); if(!is_array($a)){ return array("ok"=>false,"error"=>"Neo MCP media args decode failed"); } $bin=base64_decode(strtr((string)($a["base64"]??""), "-_", "+/"), true); if($bin===false || $bin===""){ return array("ok"=>false,"error"=>"Invalid image bytes"); } require_once ABSPATH."wp-admin/includes/file.php"; require_once ABSPATH."wp-admin/includes/media.php"; require_once ABSPATH."wp-admin/includes/image.php"; $up=wp_upload_bits((string)$a["filename"], null, $bin); if(!empty($up["error"])){ return array("ok"=>false,"error"=>(string)$up["error"]); } $file=(string)$up["file"]; $url=(string)$up["url"]; $type=!empty($up["type"])?(string)$up["type"]:(string)($a["mime"]??"image/png"); $attachment=array("post_mime_type"=>$type,"post_title"=>(string)$a["title"],"post_content"=>"","post_status"=>"inherit","post_name"=>(string)$a["slug"]); $id=wp_insert_attachment($attachment, $file); if(is_wp_error($id) || !(int)$id){ return array("ok"=>false,"error"=>is_wp_error($id)?$id->get_error_message():"Attachment insert failed"); } $id=(int)$id; $meta=wp_generate_attachment_metadata($id, $file); if(is_array($meta)){ wp_update_attachment_metadata($id, $meta); } $alt=trim((string)($a["alt"]??"")); if($alt!==""){ update_post_meta($id, "_wp_attachment_image_alt", $alt); } return array("ok"=>true,"mediaId"=>$id,"url"=>$url,"link"=>(string)get_attachment_link($id),"title"=>(string)get_the_title($id)); })();';

		$mcp = new Neo_Pulse_App_Neo_Mcp_Client( $normalized, $username, $app_password );
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array(
				200,
				array(
					'success' => false,
					'error'   => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP media upload failed',
				),
			);
		}

		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( ! is_array( $data ) && isset( $res['text'] ) ) {
			$decoded = json_decode( (string) $res['text'], true );
			if ( is_array( $decoded ) ) {
				$data = $decoded;
			}
		}
		if ( ! is_array( $data ) || empty( $data['ok'] ) ) {
			return array(
				200,
				array(
					'success' => false,
					'error'   => isset( $data['error'] ) ? (string) $data['error'] : 'Neo MCP media upload returned no result',
				),
			);
		}

		$media_id = (int) ( $data['mediaId'] ?? 0 );
		if ( $media_id < 1 ) {
			return array( 200, array( 'success' => false, 'error' => 'Neo MCP media upload returned no media id' ) );
		}

		$out_title = trim( (string) ( $data['title'] ?? '' ) );
		if ( $out_title === '' ) {
			$out_title = $media_title;
		}

		return array(
			200,
			array(
				'success' => true,
				'mediaId' => $media_id,
				'url'     => (string) ( $data['url'] ?? '' ),
				'link'    => (string) ( $data['link'] ?? '' ),
				'title'   => $out_title,
			),
		);
	}

	/**
	 * @param array<string,mixed> $body Request body.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function list_media( $body ) {
		$site_url     = isset( $body['siteUrl'] ) ? (string) $body['siteUrl'] : '';
		$username     = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_password = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		$max_items    = isset( $body['maxItems'] ) ? (int) $body['maxItems'] : 200;
		$max_items    = max( 1, min( 200, $max_items ) );
		$media_type   = strtolower( trim( (string) ( $body['mediaType'] ?? 'image' ) ) );
		if ( $media_type !== 'image' && $media_type !== 'video' && $media_type !== 'audio' && $media_type !== 'application' ) {
			$media_type = 'image';
		}

		if ( $site_url === '' || $username === '' || $app_password === '' ) {
			return array(
				400,
				array(
					'success' => false,
					'error'   => 'Missing required fields: siteUrl, username, appPassword',
				),
			);
		}

		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$media_id   = isset( $body['mediaId'] ) ? (int) $body['mediaId'] : 0;
		if ( $media_id > 0 ) {
			$one = Neo_Pulse_App_Wp_Rest_Client::request(
				'GET',
				$normalized . '/wp-json/wp/v2/media/' . $media_id,
				$username,
				$app_password,
				array(
					'timeout' => 20,
					'params'  => array(
						'_fields' => 'id,title,alt_text,caption,source_url',
					),
				)
			);
			if ( $one['is_wp_error'] || (int) $one['status'] !== 200 || ! is_array( $one['body'] ) ) {
				$msg = is_array( $one['body'] ) && ! empty( $one['body']['message'] ) ? (string) $one['body']['message'] : 'WordPress media lookup failed';
				return array( 502, array( 'success' => false, 'error' => $msg ) );
			}
			$source_url = (string) ( $one['body']['source_url'] ?? '' );
			if ( strpos( $source_url, 'http' ) !== 0 ) {
				return array( 404, array( 'success' => false, 'error' => 'Featured image has no URL' ) );
			}
			$item_title = Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $one['body']['title'] ?? '' );
			return array(
				200,
				array(
					'success' => true,
					'media'   => array(
						array(
							'id'        => (int) ( $one['body']['id'] ?? $media_id ),
							'title'     => trim( wp_strip_all_tags( $item_title ) ),
							'alt'       => trim( (string) ( $one['body']['alt_text'] ?? '' ) ),
							'caption'   => '',
							'sourceUrl' => $source_url,
						),
					),
					'count'   => 1,
				),
			);
		}
		$catalog    = array();
		$page       = 1;

		while ( count( $catalog ) < $max_items ) {
			$resp = Neo_Pulse_App_Wp_Rest_Client::request(
				'GET',
				$normalized . '/wp-json/wp/v2/media',
				$username,
				$app_password,
				array(
					'timeout' => 20,
					'params'  => array(
						'page'       => $page,
						'per_page'   => 100,
						'media_type' => $media_type,
						'_fields'    => 'id,title,alt_text,caption,source_url',
					),
				)
			);

			if ( $resp['is_wp_error'] || (int) $resp['status'] !== 200 || ! is_array( $resp['body'] ) ) {
				if ( $page === 1 ) {
					$msg = is_array( $resp['body'] ) && ! empty( $resp['body']['message'] ) ? (string) $resp['body']['message'] : 'WordPress media list failed';
					return array( 502, array( 'success' => false, 'error' => $msg ) );
				}
				break;
			}

			foreach ( $resp['body'] as $item ) {
				if ( count( $catalog ) >= $max_items || ! is_array( $item ) ) {
					break;
				}
				$source_url = (string) ( $item['source_url'] ?? '' );
				if ( strpos( $source_url, 'http' ) !== 0 ) {
					continue;
				}
				$item_title   = Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $item['title'] ?? '' );
				$item_caption = Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $item['caption'] ?? '' );
				$catalog[]    = array(
					'id'        => (int) ( $item['id'] ?? 0 ),
					'title'     => trim( wp_strip_all_tags( $item_title ) ),
					'alt'       => trim( (string) ( $item['alt_text'] ?? '' ) ),
					'caption'   => trim( wp_strip_all_tags( $item_caption ) ),
					'sourceUrl' => $source_url,
				);
			}

			if ( count( $resp['body'] ) < 100 ) {
				break;
			}
			++$page;
		}

		return array(
			200,
			array(
				'success' => true,
				'media'   => $catalog,
				'count'   => count( $catalog ),
			),
		);
	}

	/**
	 * Permalink slug for an uploaded file (keeps -featured / image names off post URLs).
	 *
	 * @param string $filename File name with extension.
	 * @return string
	 */
	private static function slug_from_filename( $filename ) {
		$base = preg_replace( '/\.[^.]+$/', '', (string) $filename );
		$base = strtolower( (string) $base );
		$base = preg_replace( '/[^a-z0-9-]+/', '-', $base );
		$base = trim( preg_replace( '/-+/', '-', (string) $base ), '-' );
		if ( $base === '' ) {
			return 'image-' . time();
		}
		return substr( $base, 0, 180 );
	}

}
