<?php
/**
 * Neo MCP job runner endpoint: resolves site credentials on the server and runs
 * the universal OpenRouter + Neo MCP tool-calling agent loop for any job description.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Neo_Mcp_Page_Edit {

	/**
	 * @param array<string,mixed> $body siteId, url (optional for site-wide jobs), optionalPrompt, jobTitle, runId.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function run( array $body ): array {
		$site_id         = isset( $body['siteId'] ) ? trim( (string) $body['siteId'] ) : '';
		$url             = isset( $body['url'] ) ? trim( (string) $body['url'] ) : '';
		$job_description = isset( $body['optionalPrompt'] ) ? trim( (string) $body['optionalPrompt'] ) : '';
		$job_title       = isset( $body['jobTitle'] ) ? trim( (string) $body['jobTitle'] ) : '';
		$run_id          = isset( $body['runId'] ) ? (int) $body['runId'] : 0;

		if ( $site_id === '' || $job_description === '' ) {
			return array( 400, array( 'ok' => false, 'error' => 'Missing required fields: siteId, optionalPrompt' ) );
		}

		$auth = Neo_Pulse_App_Task_Execution_Site_Resolver::wordpress_auth( $site_id );
		if ( ! is_array( $auth ) ) {
			return array( 400, array( 'ok' => false, 'error' => 'Site credentials not found on server for siteId: ' . $site_id ) );
		}

		$site_url = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( (string) $auth['siteUrl'] );
		$mcp      = new Neo_Pulse_App_Neo_Mcp_Client(
			$site_url,
			(string) $auth['username'],
			(string) $auth['appPassword']
		);

		$result = Neo_Pulse_App_Neo_Mcp_Agent_Loop::run(
			$mcp,
			array(
				'siteUrl'        => $site_url,
				'url'            => $url !== '' ? $url : $site_url,
				'jobTitle'       => $job_title,
				'jobDescription' => $job_description,
				'runId'          => $run_id,
			)
		);

		return array( 200, $result );
	}
}
