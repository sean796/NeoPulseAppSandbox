<?php
/**
 * WordPress post CRUD (create, update, delete).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Wp_Post_Crud {

	/**
	 * @param array<string,mixed> $body Request body.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function create_post( $body ) {
		$site_url     = isset( $body['siteUrl'] ) ? (string) $body['siteUrl'] : '';
		$username     = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_password = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		$title        = isset( $body['title'] ) ? (string) $body['title'] : '';
		$content      = isset( $body['content'] ) ? (string) $body['content'] : '';

		if ( $site_url === '' || $username === '' || $app_password === '' || $title === '' || $content === '' ) {
			return array( 400, array( 'success' => false, 'error' => 'Missing required fields: siteUrl, username, appPassword, title, content' ) );
		}

		$normalized   = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$post_slug_ep = ! empty( $body['postTypeEndpoint'] ) ? (string) $body['postTypeEndpoint'] : 'posts';
		$post_type    = self::post_type_from_endpoint( $post_slug_ep );

		$slug = isset( $body['slug'] ) ? (string) $body['slug'] : '';
		$slug = self::normalize_slug( $slug );
		if ( $slug !== '' ) {
			$existing = self::find_post_by_slug( $normalized, $username, $app_password, $post_slug_ep, $slug );
			if ( $existing ) {
				$body['postId']           = (int) $existing['id'];
				$body['postTypeEndpoint'] = $post_slug_ep;
				$body['slug']             = $slug;
				return self::update_post( $body );
			}
		}

		$status = isset( $body['status'] ) ? (string) $body['status'] : 'draft';
		$date_gmt = ! empty( $body['date_gmt'] ) ? (string) $body['date_gmt'] : '';
		if ( $date_gmt !== '' && $status !== 'draft' && strtotime( $date_gmt . ' UTC' ) > time() ) {
			$status = 'future';
		}

		$author_res = self::resolve_author_via_neo_mcp( $normalized, $username, $app_password, $post_slug_ep );
		if ( empty( $author_res['ok'] ) ) {
			return array(
				400,
				array(
					'success' => false,
					'error'   => isset( $author_res['error'] ) ? (string) $author_res['error'] : 'Neo MCP did not return a post author',
				),
			);
		}

		$insert = array(
			'post_title'   => Neo_Pulse_App_Wp_Url_Normalize::clean_placeholders_and_markdown( $title ),
			'post_content' => Neo_Pulse_App_Wp_Url_Normalize::clean_placeholders_and_markdown( $content ),
			'post_status'  => $status,
			'post_author'  => (int) $author_res['authorId'],
			'post_type'    => $post_type,
		);
		if ( $slug !== '' ) {
			$insert['post_name'] = $slug;
		}
		if ( ! empty( $body['excerpt'] ) ) {
			$insert['post_excerpt'] = Neo_Pulse_App_Wp_Url_Normalize::clean_placeholders_and_markdown( (string) $body['excerpt'] );
		}
		if ( $date_gmt !== '' ) {
			$insert['post_date_gmt'] = $date_gmt;
		}

		$featured_id = ! empty( $body['featuredImageId'] ) ? (int) $body['featuredImageId'] : 0;
		$categories  = ! empty( $body['categories'] ) && is_array( $body['categories'] ) ? array_map( 'intval', $body['categories'] ) : array();
		$tags        = ! empty( $body['tags'] ) && is_array( $body['tags'] ) ? array_map( 'intval', $body['tags'] ) : array();

		$write = self::write_post_via_neo_mcp(
			$normalized,
			$username,
			$app_password,
			$insert,
			0,
			$featured_id,
			$categories,
			$tags,
			$slug
		);
		if ( empty( $write['ok'] ) ) {
			return array(
				400,
				array(
					'success' => false,
					'error'   => isset( $write['error'] ) ? (string) $write['error'] : 'Neo MCP create post failed',
				),
			);
		}

		$archive_sync = Neo_Pulse_App_Site_Archive_Write_Hook::after_write(
			array(
				'siteUrl'       => $normalized,
				'username'      => $username,
				'appPassword'   => $app_password,
				'siteId'        => isset( $body['siteId'] ) ? (string) $body['siteId'] : '',
				'postId'        => (int) $write['postId'],
				'createdPostId' => (int) $write['postId'],
				'action'        => 'create',
				'actor'         => 'pulse_create_post',
			)
		);

		return array(
			200,
			array(
				'success'     => true,
				'postId'      => (int) $write['postId'],
				'link'        => (string) ( $write['link'] ?? '' ),
				'status'      => (string) ( $write['status'] ?? $status ),
				'date'        => (string) ( $write['date'] ?? $date_gmt ),
				'title'       => (string) ( $write['title'] ?? $title ),
				'archiveSync' => $archive_sync,
			),
		);
	}

	/**
	 * @param array<string,mixed> $body Request body.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function update_post( $body ) {
		$site_url     = isset( $body['siteUrl'] ) ? (string) $body['siteUrl'] : '';
		$username     = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_password = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		$post_id      = Neo_Pulse_App_Wp_Url_Normalize::normalize_post_id( isset( $body['postId'] ) ? $body['postId'] : null );
		$title        = isset( $body['title'] ) ? (string) $body['title'] : '';
		$content      = isset( $body['content'] ) ? (string) $body['content'] : '';
		$post_type    = isset( $body['postType'] ) ? (string) $body['postType'] : 'post';

		if ( $site_url === '' || $username === '' || $app_password === '' || $post_id === null || $title === '' || $content === '' ) {
			return array( 400, array( 'success' => false, 'error' => 'Missing required fields for update' ) );
		}

		if ( ! empty( $body['existingPost'] ) && is_array( $body['existingPost'] ) ) {
			$existing = $body['existingPost'];
			if ( ! empty( $existing['parent'] ) && (int) $existing['parent'] > 0 ) {
				return array( 200, array( 'success' => false, 'error' => 'Cannot update revision. Use canonical post ID.' ) );
			}
			if ( ( $existing['type'] ?? '' ) === 'revision' || ( $existing['post_type'] ?? '' ) === 'revision' ) {
				return array( 200, array( 'success' => false, 'error' => 'Cannot update revision.' ) );
			}
		}

		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$endpoint   = ! empty( $body['postTypeEndpoint'] )
			? Neo_Pulse_App_Wp_Url_Normalize::resolve_wp_v2_collection_endpoint( $body['postTypeEndpoint'], $post_type )
			: Neo_Pulse_App_Wp_Url_Normalize::resolve_wp_v2_collection_endpoint( null, $post_type );
		$wp_type    = self::post_type_from_endpoint( $endpoint );

		$update = array(
			'ID'           => $post_id,
			'post_title'   => Neo_Pulse_App_Wp_Url_Normalize::clean_placeholders_and_markdown( $title ),
			'post_content' => Neo_Pulse_App_Wp_Url_Normalize::clean_placeholders_and_markdown( $content ),
			'post_type'    => $wp_type,
		);
		if ( ! empty( $body['excerpt'] ) ) {
			$update['post_excerpt'] = Neo_Pulse_App_Wp_Url_Normalize::clean_placeholders_and_markdown( (string) $body['excerpt'] );
		}
		$status = ! empty( $body['status'] ) ? (string) $body['status'] : '';
		if ( ! empty( $body['date_gmt'] ) ) {
			$update['post_date_gmt'] = (string) $body['date_gmt'];
			if ( strtotime( $update['post_date_gmt'] . ' UTC' ) > time() ) {
				$status = 'future';
			}
		}
		if ( $status !== '' ) {
			$update['post_status'] = $status;
		}
		$wanted_slug = '';
		if ( array_key_exists( 'slug', $body ) ) {
			$wanted_slug         = self::normalize_slug( (string) $body['slug'] );
			$update['post_name'] = $wanted_slug;
		}

		$featured_id = array_key_exists( 'featuredImageId', $body ) ? (int) $body['featuredImageId'] : -1;
		$categories  = array_key_exists( 'categories', $body ) && is_array( $body['categories'] ) ? array_map( 'intval', $body['categories'] ) : null;
		$tags        = array_key_exists( 'tags', $body ) && is_array( $body['tags'] ) ? array_map( 'intval', $body['tags'] ) : null;

		$before = Neo_Pulse_App_Site_Archive_Write_Hook::capture_before(
			array(
				'siteUrl' => $normalized,
				'siteId'  => isset( $body['siteId'] ) ? (string) $body['siteId'] : '',
				'postId'  => $post_id,
			)
		);

		$write = self::write_post_via_neo_mcp(
			$normalized,
			$username,
			$app_password,
			$update,
			$post_id,
			$featured_id,
			$categories,
			$tags,
			$wanted_slug
		);
		if ( empty( $write['ok'] ) ) {
			return array(
				200,
				array(
					'success' => false,
					'error'   => isset( $write['error'] ) ? (string) $write['error'] : 'Neo MCP update post failed',
				),
			);
		}

		$link = (string) ( $write['link'] ?? '' );
		$got  = isset( $write['slug'] ) ? self::normalize_slug( (string) $write['slug'] ) : '';
		if ( $got === '' && $link !== '' ) {
			$got = self::normalize_slug( Neo_Pulse_App_Wp_Url_Normalize::extract_slug( $link ) );
		}
		$clone = self::numbered_slug_clone_error( $wanted_slug, $got, $link, (int) $write['postId'] );
		if ( $clone ) {
			return $clone;
		}

		$archive_sync = Neo_Pulse_App_Site_Archive_Write_Hook::after_write(
			array(
				'siteUrl'     => $normalized,
				'username'    => $username,
				'appPassword' => $app_password,
				'siteId'      => isset( $body['siteId'] ) ? (string) $body['siteId'] : '',
				'postId'      => (int) $write['postId'],
				'action'      => 'update',
				'actor'       => 'pulse_update_post',
				'before'      => $before,
			)
		);

		return array(
			200,
			array(
				'success'     => true,
				'postId'      => (int) $write['postId'],
				'link'        => $link,
				'status'      => (string) ( $write['status'] ?? $status ),
				'date'        => (string) ( $write['date'] ?? '' ),
				'title'       => (string) ( $write['title'] ?? $title ),
				'archiveSync' => $archive_sync,
			),
		);
	}

	/**
	 * @param array<string,mixed> $body Request body.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function delete_post( $body ) {
		$site_url     = isset( $body['siteUrl'] ) ? (string) $body['siteUrl'] : '';
		$username     = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_password = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		$post_id      = Neo_Pulse_App_Wp_Url_Normalize::normalize_post_id( isset( $body['postId'] ) ? $body['postId'] : null );
		$post_type    = isset( $body['postType'] ) ? (string) $body['postType'] : 'post';
		$force        = ! empty( $body['force'] );

		if ( $site_url === '' || $username === '' || $app_password === '' || $post_id === null ) {
			return array( 400, array( 'success' => false, 'error' => 'Missing required fields: siteUrl, username, appPassword, postId' ) );
		}

		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$endpoint   = Neo_Pulse_App_Wp_Url_Normalize::resolve_wp_v2_collection_endpoint(
			isset( $body['postTypeEndpoint'] ) ? $body['postTypeEndpoint'] : null,
			$post_type
		);
		$api_url = $normalized . '/wp-json/wp/v2/' . rawurlencode( $endpoint ) . '/' . $post_id;
		if ( $force ) {
			$api_url = add_query_arg( 'force', 'true', $api_url );
		}

		$before = Neo_Pulse_App_Site_Archive_Write_Hook::capture_before(
			array(
				'siteUrl' => $normalized,
				'siteId'  => isset( $body['siteId'] ) ? (string) $body['siteId'] : '',
				'postId'  => $post_id,
			)
		);

		$resp = Neo_Pulse_App_Wp_Rest_Client::request(
			'DELETE',
			$api_url,
			$username,
			$app_password,
			array( 'timeout' => 30 )
		);

		if ( $resp['is_wp_error'] ) {
			return array( 200, array( 'success' => false, 'error' => $resp['error'] ) );
		}

		$status = (int) $resp['status'];
		if ( $status === 200 || $status === 204 ) {
			$deleted = is_array( $resp['body'] ) ? $resp['body'] : array();
			$archive_sync = Neo_Pulse_App_Site_Archive_Write_Hook::after_write(
				array(
					'siteUrl'     => $normalized,
					'username'    => $username,
					'appPassword' => $app_password,
					'siteId'      => isset( $body['siteId'] ) ? (string) $body['siteId'] : '',
					'postId'      => $post_id,
					'action'      => 'delete',
					'actor'       => 'pulse_delete_post',
					'before'      => $before,
				)
			);
			return array(
				200,
				array(
					'success'     => true,
					'postId'      => $post_id,
					'deleted'     => $force,
					'trashed'     => ! $force,
					'previous'    => array(
						'link'   => (string) ( $deleted['link'] ?? '' ),
						'status' => (string) ( $deleted['status'] ?? '' ),
						'title'  => Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $deleted['title'] ?? '' ),
					),
					'archiveSync' => $archive_sync,
				),
			);
		}

		$map = array(
			401 => 'Authentication failed.',
			403 => 'Permission denied.',
			404 => 'Post not found or already deleted.',
		);
		if ( isset( $map[ $status ] ) ) {
			return array( 200, array( 'success' => false, 'error' => $map[ $status ] ) );
		}

		return array( 200, array( 'success' => false, 'error' => 'WordPress API error: HTTP ' . $status ) );
	}

	/**
	 * Existing post that already owns this slug, including trash.
	 * WordPress still reserves trashed slugs and appends -2 on create.
	 *
	 * @param string $site_url Normalized site URL.
	 * @param string $username User.
	 * @param string $app_password App password.
	 * @param string $endpoint REST collection.
	 * @param string $slug Normalized slug.
	 * @return array<string,mixed>|null
	 */
	private static function find_post_by_slug( $site_url, $username, $app_password, $endpoint, $slug ) {
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return null;
		}
		$post_type = self::post_type_from_endpoint( $endpoint );
		$code      = 'return (function(){ $posts=get_posts(array("name"=>' . wp_json_encode( $slug ) . ',"post_type"=>' . wp_json_encode( $post_type ) . ',"post_status"=>array("publish","future","draft","pending","private","trash"),"numberposts"=>20,"suppress_filters"=>false)); foreach($posts as $p){ if(!($p instanceof WP_Post)){ continue; } if((string)$p->post_name===' . wp_json_encode( $slug ) . '){ return array("id"=>(int)$p->ID,"slug"=>(string)$p->post_name,"status"=>(string)$p->post_status,"link"=>get_permalink($p)); } } return null; })();';
		$mcp       = new Neo_Pulse_App_Neo_Mcp_Client( $site_url, $username, $app_password );
		$res       = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		$data      = self::decode_neo_mcp_data( $res );
		if ( ! is_array( $data ) || empty( $data['id'] ) ) {
			return null;
		}
		return $data;
	}

	/**
	 * @param string $endpoint REST collection slug.
	 * @return string WP post_type.
	 */
	private static function post_type_from_endpoint( $endpoint ) {
		$endpoint = preg_replace( '/[^a-z0-9_-]/i', '', (string) $endpoint );
		return ( $endpoint === '' || $endpoint === 'posts' ) ? 'post' : $endpoint;
	}

	/**
	 * Create or update a post on the remote site via Neo MCP (wp_insert_post / wp_update_post).
	 *
	 * @param string               $site_url Site URL.
	 * @param string               $username User.
	 * @param string               $app_password App password.
	 * @param array<string,mixed>  $postarr wp_insert_post / wp_update_post args.
	 * @param int                  $existing_id Existing post ID (0 = create).
	 * @param int                  $featured_id Featured media id; -1 means leave unchanged on update.
	 * @param array<int>|null      $categories Category term ids; null = leave unchanged.
	 * @param array<int>|null      $tags Tag term ids; null = leave unchanged.
	 * @param string               $wanted_slug Requested slug for clone check.
	 * @return array{ok:bool,postId?:int,link?:string,status?:string,date?:string,title?:string,slug?:string,error?:string}
	 */
	private static function write_post_via_neo_mcp( $site_url, $username, $app_password, $postarr, $existing_id, $featured_id, $categories, $tags, $wanted_slug ) {
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return array( 'ok' => false, 'error' => 'Neo MCP client is not loaded' );
		}

		$args = array(
			'postarr'    => $postarr,
			'existingId' => (int) $existing_id,
			'featuredId' => (int) $featured_id,
			'categories' => $categories,
			'tags'       => $tags,
			'wantedSlug' => (string) $wanted_slug,
		);
		$args_json = wp_json_encode( $args );
		$code      = 'return (function(){ $a=json_decode(' . wp_json_encode( $args_json ) . ', true); if(!is_array($a)){ return array("ok"=>false,"error"=>"Neo MCP post args decode failed"); } $postarr=isset($a["postarr"])&&is_array($a["postarr"])?$a["postarr"]:array(); $existing=(int)($a["existingId"]??0); if($existing>0){ $postarr["ID"]=$existing; $id=wp_update_post($postarr,true); } else { $id=wp_insert_post($postarr,true); } if(is_wp_error($id)){ return array("ok"=>false,"error"=>$id->get_error_message()); } $id=(int)$id; if($id<1){ return array("ok"=>false,"error"=>"Neo MCP post write returned no id"); } $featured=(int)($a["featuredId"]??-1); if($featured>0){ set_post_thumbnail($id,$featured); } elseif($featured===0 && $existing>0){ delete_post_thumbnail($id); } if(isset($a["categories"])&&is_array($a["categories"])){ wp_set_post_terms($id,array_map("intval",$a["categories"]),"category"); } if(isset($a["tags"])&&is_array($a["tags"])){ wp_set_post_terms($id,array_map("intval",$a["tags"]),"post_tag"); } $p=get_post($id); if(!($p instanceof WP_Post)){ return array("ok"=>false,"error"=>"Post missing after Neo MCP write"); } return array("ok"=>true,"postId"=>$id,"link"=>(string)get_permalink($id),"status"=>(string)$p->post_status,"date"=>(string)$p->post_date_gmt,"title"=>(string)$p->post_title,"slug"=>(string)$p->post_name); })();';

		$mcp = new Neo_Pulse_App_Neo_Mcp_Client( $site_url, $username, $app_password );
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array(
				'ok'    => false,
				'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP post write failed',
			);
		}
		$data = self::decode_neo_mcp_data( $res );
		if ( ! is_array( $data ) || empty( $data['ok'] ) ) {
			return array(
				'ok'    => false,
				'error' => isset( $data['error'] ) ? (string) $data['error'] : 'Neo MCP post write returned no result',
			);
		}
		return $data;
	}

	/**
	 * @param array{ok?:bool,text?:string,data?:mixed,error?:string} $res MCP tool result.
	 * @return mixed
	 */
	private static function decode_neo_mcp_data( $res ) {
		$data = isset( $res['data'] ) ? $res['data'] : null;
		if ( ! is_array( $data ) && isset( $res['text'] ) ) {
			$decoded = json_decode( (string) $res['text'], true );
			if ( json_last_error() === JSON_ERROR_NONE ) {
				$data = $decoded;
			}
		}
		return $data;
	}

	/**
	 * @param string $requested Requested slug.
	 * @param string $got Returned slug.
	 * @return bool
	 */
	private static function is_numbered_slug_clone( $requested, $got ) {
		if ( $requested === '' || $got === '' || $got === $requested ) {
			return false;
		}
		$prefix = $requested . '-';
		if ( strpos( $got, $prefix ) !== 0 ) {
			return false;
		}
		$suffix = substr( $got, strlen( $prefix ) );
		return $suffix !== '' && ctype_digit( $suffix );
	}

	/**
	 * @param string $requested Requested slug.
	 * @param string $got Returned slug.
	 * @param string $link Permalink.
	 * @param int    $post_id Post ID.
	 * @return array{0:int,1:array<string,mixed>}|null
	 */
	private static function numbered_slug_clone_error( $requested, $got, $link, $post_id ) {
		if ( ! self::is_numbered_slug_clone( $requested, $got ) ) {
			return null;
		}
		return array(
			200,
			array(
				'success' => false,
				'error'   => 'WordPress assigned numbered slug /' . $got . ' instead of /' . $requested . '. Restore or permanently delete the original (including trash), then Play again.',
				'postId'  => $post_id,
				'link'    => $link,
			),
		);
	}

	/**
	 * @param string $slug Raw slug.
	 * @return string
	 */
	private static function normalize_slug( $slug ) {
		if ( $slug === '' ) {
			return '';
		}
		if ( strpos( $slug, 'http://' ) !== false || strpos( $slug, 'https://' ) !== false ) {
			$slug = Neo_Pulse_App_Wp_Url_Normalize::extract_slug( $slug );
		}
		if ( $slug !== '' && preg_match( '/^[a-z0-9-]+$/', $slug ) ) {
			return $slug;
		}
		if ( $slug !== '' ) {
			$sanitized = strtolower( preg_replace( '/[^a-z0-9-]+/', '-', $slug ) );
			$sanitized = trim( preg_replace( '/-+/', '-', $sanitized ), '-' );
			return $sanitized;
		}
		return '';
	}

	/**
	 * @param string $content Post HTML.
	 * @return int Timeout seconds.
	 */
	private static function write_timeout_ms( $content ) {
		$len = is_string( $content ) ? strlen( $content ) : 0;
		return (int) min( 180, max( 45, 30 + (int) floor( $len / 2000 ) ) );
	}

	/**
	 * @param string              $method HTTP method.
	 * @param string              $url URL.
	 * @param string              $username User.
	 * @param string              $app_password Password.
	 * @param array<string,mixed> $post_data Body.
	 * @param int                 $timeout Timeout seconds.
	 * @return array{status:int,headers:array<string,string>,body:mixed,raw:string,is_wp_error:bool,error:string}
	 */
	private static function request_with_transient_retry( $method, $url, $username, $app_password, $post_data, $timeout ) {
		$resp = Neo_Pulse_App_Wp_Rest_Client::request(
			$method,
			$url,
			$username,
			$app_password,
			array(
				'timeout' => $timeout,
				'body'    => $post_data,
			)
		);
		if ( ! $resp['is_wp_error'] || ! self::is_transient_error( $resp['error'] ) ) {
			return $resp;
		}
		return Neo_Pulse_App_Wp_Rest_Client::request(
			$method,
			$url,
			$username,
			$app_password,
			array(
				'timeout' => min( 240, $timeout * 2 ),
				'body'    => $post_data,
			)
		);
	}

	/**
	 * @param string $message Error message.
	 * @return bool
	 */
	private static function is_transient_error( $message ) {
		$lower = strtolower( $message );
		foreach ( array( 'timeout', 'timed out', 'connection reset', 'broken pipe', 'unreachable' ) as $needle ) {
			if ( strpos( $lower, $needle ) !== false ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * @param array{status:int,body:mixed,is_wp_error:bool,error:string} $resp Response.
	 * @param string $title Title fallback.
	 * @param string $endpoint Endpoint slug.
	 * @param string $api_url API URL.
	 * @param string $slug Slug.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	private static function map_write_response( $resp, $title, $endpoint, $api_url, $slug ) {
		if ( $resp['is_wp_error'] ) {
			$transport = Neo_Pulse_App_Wp_Rest_Client::transport_error_message( $resp );
			return array( 200, array( 'success' => false, 'error' => $transport ? $transport : $resp['error'] ) );
		}
		$status = (int) $resp['status'];
		if ( ( $status === 201 || $status === 200 ) && is_array( $resp['body'] ) ) {
			$post = $resp['body'];
			$link = (string) ( $post['link'] ?? '' );
			$got  = isset( $post['slug'] ) ? self::normalize_slug( (string) $post['slug'] ) : '';
			if ( $got === '' && $link !== '' ) {
				$got = self::normalize_slug( Neo_Pulse_App_Wp_Url_Normalize::extract_slug( $link ) );
			}
			$clone = self::numbered_slug_clone_error( $slug, $got, $link, isset( $post['id'] ) ? (int) $post['id'] : 0 );
			if ( $clone ) {
				return $clone;
			}
			return array(
				200,
				array(
					'success' => true,
					'postId'  => (int) ( $post['id'] ?? 0 ),
					'link'    => $link,
					'status'  => (string) ( $post['status'] ?? '' ),
					'date'    => (string) ( $post['date_gmt'] ?? $post['date'] ?? '' ),
					'title'   => Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $post['title'] ?? $title ),
				),
			);
		}
		if ( $status === 404 ) {
			return array( 200, array( 'success' => false, 'error' => 'WordPress API endpoint not found (404): ' . $api_url ) );
		}
		$wp_msg = is_array( $resp['body'] ) && ! empty( $resp['body']['message'] ) ? (string) $resp['body']['message'] : '';
		return array( 200, array( 'success' => false, 'error' => 'WordPress API error: HTTP ' . $status . ( $wp_msg ? ' - ' . $wp_msg : '' ) ) );
	}

	/**
	 * Reschedule a scheduled post by id (loads title/content, sets date_gmt + future).
	 *
	 * @param array<string,mixed> $body Request body.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function reschedule_post_date( $body ) {
		$site_url     = isset( $body['siteUrl'] ) ? (string) $body['siteUrl'] : '';
		$username     = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_password = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		$post_id      = Neo_Pulse_App_Wp_Url_Normalize::normalize_post_id( isset( $body['postId'] ) ? $body['postId'] : null );
		$date_gmt     = isset( $body['date_gmt'] ) ? trim( (string) $body['date_gmt'] ) : '';
		$post_type    = isset( $body['postType'] ) ? (string) $body['postType'] : 'post';

		if ( $site_url === '' || $username === '' || $app_password === '' || $post_id === null || $date_gmt === '' ) {
			return array( 400, array( 'success' => false, 'error' => 'Missing required fields for reschedule' ) );
		}

		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url );
		$endpoint   = ! empty( $body['postTypeEndpoint'] )
			? Neo_Pulse_App_Wp_Url_Normalize::resolve_wp_v2_collection_endpoint( $body['postTypeEndpoint'], $post_type )
			: Neo_Pulse_App_Wp_Url_Normalize::resolve_wp_v2_collection_endpoint( null, $post_type );
		$api_url    = $normalized . '/wp-json/wp/v2/' . rawurlencode( $endpoint ) . '/' . $post_id;

		$warm = Neo_Pulse_App_Wp_Rest_Client::warm_origin_session( $normalized );
		$get  = Neo_Pulse_App_Wp_Rest_Client::request(
			'GET',
			$api_url,
			$username,
			$app_password,
			array(
				'timeout' => 30,
				'referer' => $normalized . '/',
				'cookie'  => $warm['cookie'],
			)
		);
		if ( $get['is_wp_error'] || (int) $get['status'] !== 200 || ! is_array( $get['body'] ) ) {
			$transport = Neo_Pulse_App_Wp_Rest_Client::transport_error_message( $get );
			return array( 200, array( 'success' => false, 'error' => $transport ? $transport : 'Could not load post for reschedule.' ) );
		}

		$existing = $get['body'];
		$title    = Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $existing['title'] ?? '' );
		$content  = isset( $existing['content']['rendered'] ) ? (string) $existing['content']['rendered'] : (string) ( $existing['content'] ?? '' );
		if ( $title === '' ) {
			return array( 200, array( 'success' => false, 'error' => 'Post has no title.' ) );
		}

		return self::update_post(
			array(
				'siteUrl'           => $site_url,
				'username'          => $username,
				'appPassword'       => $app_password,
				'postId'            => $post_id,
				'title'             => $title,
				'content'           => $content,
				'postType'          => $post_type,
				'postTypeEndpoint'  => isset( $body['postTypeEndpoint'] ) ? $body['postTypeEndpoint'] : null,
				'date_gmt'          => $date_gmt,
				'status'            => 'future',
			)
		);
	}

	/**
	 * Ask that site's Neo MCP for the author id on the newest published post of this type.
	 *
	 * @param string $site_url Normalized site URL.
	 * @param string $username WP username.
	 * @param string $app_password Application password.
	 * @param string $post_type_endpoint REST collection slug (posts, service-area, …).
	 * @return array{ok:bool,authorId?:int,error?:string}
	 */
	private static function resolve_author_via_neo_mcp( $site_url, $username, $app_password, $post_type_endpoint ) {
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return array( 'ok' => false, 'error' => 'Neo MCP client is not loaded' );
		}

		$endpoint  = preg_replace( '/[^a-z0-9_-]/i', '', (string) $post_type_endpoint );
		$post_type = ( $endpoint === '' || $endpoint === 'posts' ) ? 'post' : $endpoint;
		$pt_js     = wp_json_encode( $post_type );
		// Newest published posts first; skip deleted orphan author ids REST would reject.
		$code = 'return (function(){ $posts = get_posts(array("post_type"=>' . $pt_js . ',"post_status"=>"publish","numberposts"=>50,"orderby"=>"date","order"=>"DESC","fields"=>"ids")); if (empty($posts)) { return array("ok"=>false,"error"=>"No published posts for author lookup"); } foreach ($posts as $pid) { $author = (int) get_post_field("post_author", (int) $pid); if ($author < 1) { continue; } if (!get_userdata($author)) { continue; } return array("ok"=>true,"authorId"=>$author); } return array("ok"=>false,"error"=>"No published post with a living author user"); })();';

		$mcp = new Neo_Pulse_App_Neo_Mcp_Client( $site_url, $username, $app_password );
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array(
				'ok'    => false,
				'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP author lookup failed',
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
				'ok'    => false,
				'error' => isset( $data['error'] ) ? (string) $data['error'] : 'Neo MCP did not return a post author',
			);
		}

		$author_id = isset( $data['authorId'] ) ? (int) $data['authorId'] : 0;
		if ( $author_id < 1 ) {
			return array( 'ok' => false, 'error' => 'Neo MCP returned an empty author id' );
		}

		return array( 'ok' => true, 'authorId' => $author_id );
	}
}
