<?php
/**
 * Lead execution agent: synthesizes action plan and tool calls.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Pulse_Assist_Action_Lead_Agent {

	const LEAD_MODEL = 'google/gemini-2.5-flash';

	/**
	 * @param array<string,mixed>            $plan
	 * @param array<string,mixed>            $read_payload
	 * @param array<int,array<string,mixed>> $slice_reports
	 * @param array<string,mixed>            $body
	 * @return array<string,mixed>
	 */
	public static function synthesize( string $message, array $plan, array $read_payload, array $slice_reports, array $body, string $submode ): array {
		$execute_writes = $submode === 'build';

		$system = 'You are the Pulse Assist lead execution agent for team tasks. Return JSON only:
{
  "intentSummary": "",
  "previewBody": "",
  "previewTable": {"columns":["Task","Assignee","Project"],"rows":[["",""]]},
  "toolCalls": [{"tool":"tasks_create_batch","args":{"projectId":0,"tasks":[{"title":"","assigneeIds":[]}]}}],
  "submode_switch": "",
  "suggested_actions": [],
  "compoundProjectTask": false
}
For new project creation use:
{"tool":"tasks_create_project","args":{"title":"Project name","keyword":"","description":""}}
Rules:
- For Ask/Plan preview: toolCalls may list planned writes but they will NOT run unless submode is build.
- Use tasks_create_project when the user wants to create/add a new team project (not tasks inside an existing project).
- When the user asks for a new project AND task(s), emit tasks_create_project first, then tasks_create or tasks_create_batch with projectId 0 (executor chains to the new project). Set compoundProjectTask true for that compound request.
- Use tasks_create or tasks_create_batch when assigning work inside an existing project.
- Use short professional titles in title case. Include active site/client name in optimization task titles when relevant.
- Assignee userIds must come from slice reports or team members.
- projectId must come from slice reports, team_context.activeProjectId, or projects list.
- proposedTasks should be concrete SEO optimization steps when user asks to optimize a client.
- Max ' . Neo_Pulse_App_Pulse_Assist_Action_Registry::MAX_BATCH_TASKS . ' tasks in tasks_create_batch.
- If assignee or project cannot be resolved, explain in previewBody and leave toolCalls empty with submode_switch "plan".
- When submode is ask, set submode_switch to "build" if writes would be needed.
- For project-only previewTable use columns ["Project","Keyword"].
- For compound project+task previewTable use columns ["Task","Project","Due"] with one row.
- Use tasks_save_template to save or update a template (keyword, name, defaultTasks). Call tasks_list_templates first to avoid duplicate keywords.
- Use tasks_delete_template to remove a template by keyword.
- Use tasks_create_project with templateKeyword to create a project from a saved template. Pass taskClients when the user names a client for specific tasks.
- Template previewTable for create-from-template: columns ["Task","Project","Client"].
- Automation recipe catalog tools: recipes_list (filters: category, bucket, execution, signal, vertical, q), recipes_describe (keyword), recipes_install (keyword/recipeKeyword, wordpressSiteId, title), recipes_run (mode: evaluate|now|install_only, keyword, wordpressSiteId, optional taskId).
- recipes_install creates a site-bound automation project. Recipe install previewTable columns: ["Recipe","Action"].
- When user asks to install an automation recipe for a client site, use recipes_install with the recipe keyword and wordpressSiteId from team_context properties.
- When user asks what automations exist, use recipes_list first, then summarize in previewBody.
- Post creator: use post_creator_execute for immediate runs (postCount, optionalPrompt, scheduleTimesPerMonth, scheduleStartDay, wordpressSiteId). Install monthly-post-creator or monthly-3-posts-editorial via recipes_install for recurring calendar automations.
- GSC reporting: use gsc_reporting_execute for an immediate MoM or YoY Search Console report (comparePreset mom|yoy, saveToDisk, wordpressSiteId). Install gsc-monthly-mom-report or gsc-monthly-yoy-report via recipes_install for a monthly calendar automation.
- PPC / Google Ads reporting: use ads_reporting_execute for an immediate MoM or YoY Ads spend report (comparePreset mom|yoy, saveToDisk, wordpressSiteId). Requires a 10-digit Google Ads customer ID on the property. Install ads-monthly-mom-report or ads-monthly-yoy-report via recipes_install for a monthly calendar automation. Do not use gsc_reporting_execute for Ads or PPC spend. Do not send PPC report requests to the PPC Google campaign builder.
- Tasks update/list Pulse-assigned/execution: tasks_update, tasks_list_pulse_assigned, executions_start, executions_get, executions_list_for_task.
- Notes/subtasks/archive/delete: tasks_list_notes, tasks_add_note, tasks_create_subtask, tasks_archive, tasks_delete (confirm true). After create, tasks_correlate_stat may bind stats.
- Design reads: design_list_controls, design_get_my, design_get_layout_map, design_get_surface_layout, design_list_brands, design_get_brand. Writes in Build: design_patch_my, design_reset_my (confirm true), design_set_surface_layout, design_batch_widget_ops, design_reset_surface. Brand writes only for owner/admin: design_patch_brand, design_reset_brand, design_create_brand.
- Highlights: highlights_portfolio_brief, highlights_site_callouts, highlights_changelog. If the brief is missing, say so. Do not invent highlights.
- Skills: skills_semrush_safe_fix_run queues Semrush Safe Fix. Use it only in Build.
- Pass site, recurrenceRule, and tagIds on tasks_create_batch rows.
Registered tools:
' . implode( "\n", Neo_Pulse_App_Pulse_Assist_Action_Registry::catalog_lines() );

		$user = "Submode: {$submode}\nExecute writes: " . ( $execute_writes ? 'yes' : 'no' ) . "\n";
		$user .= "User message:\n{$message}\n\n";
		$user .= 'Intent plan: ' . wp_json_encode( $plan, JSON_UNESCAPED_SLASHES ) . "\n";
		$user .= 'Read tools: ' . wp_json_encode( $read_payload, JSON_UNESCAPED_SLASHES ) . "\n";
		$user .= 'Slice reports: ' . wp_json_encode( $slice_reports, JSON_UNESCAPED_SLASHES ) . "\n";
		$user .= 'Team context: ' . wp_json_encode( $body['team_context'] ?? array(), JSON_UNESCAPED_SLASHES ) . "\n";
		$user .= 'User: ' . wp_json_encode( $body['user_context'] ?? array(), JSON_UNESCAPED_SLASHES ) . "\n";
		if ( ! empty( $body['build_data_research']['block'] ) ) {
			$user .= 'Build stats research:' . "\n" . (string) $body['build_data_research']['block'] . "\n";
		}

		$parsed = Neo_Pulse_App_Chat_Openrouter::json_completion(
			array(
				array( 'role' => 'system', 'content' => $system ),
				array( 'role' => 'user', 'content' => $user ),
			),
			array(
				'model'       => self::LEAD_MODEL,
				'temperature' => 0.25,
				'maxTokens'   => 2400,
			)
		);

		if ( ! is_array( $parsed ) ) {
			return array(
				'intentSummary'     => '',
				'previewBody'       => 'Lead agent returned invalid JSON.',
				'previewTable'      => null,
				'toolCalls'         => array(),
				'submode_switch'    => '',
				'suggested_actions' => array(),
				'compoundProjectTask' => false,
			);
		}

		$tool_calls = isset( $parsed['toolCalls'] ) && is_array( $parsed['toolCalls'] ) ? $parsed['toolCalls'] : array();
		$table      = isset( $parsed['previewTable'] ) && is_array( $parsed['previewTable'] ) ? $parsed['previewTable'] : null;

		return array(
			'intentSummary'     => (string) ( $parsed['intentSummary'] ?? $plan['intentSummary'] ?? '' ),
			'previewBody'       => (string) ( $parsed['previewBody'] ?? '' ),
			'previewTable'      => $table,
			'toolCalls'         => self::normalize_tool_calls( $tool_calls ),
			'submode_switch'    => (string) ( $parsed['submode_switch'] ?? ( $submode === 'ask' && count( $tool_calls ) > 0 ? 'build' : '' ) ),
			'suggested_actions' => isset( $parsed['suggested_actions'] ) && is_array( $parsed['suggested_actions'] ) ? $parsed['suggested_actions'] : array(),
			'compoundProjectTask' => ! empty( $parsed['compoundProjectTask'] ),
		);
	}

	/**
	 * @param mixed $raw
	 * @return array<int,array<string,mixed>>
	 */
	private static function normalize_tool_calls( $raw ): array {
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$out = array();
		foreach ( $raw as $call ) {
			if ( ! is_array( $call ) ) {
				continue;
			}
			$tool = sanitize_key( (string) ( $call['tool'] ?? '' ) );
			if ( $tool === '' ) {
				continue;
			}
			$args = isset( $call['args'] ) && is_array( $call['args'] ) ? $call['args'] : array();
			$out[] = array(
				'tool' => $tool,
				'args' => $args,
			);
		}
		return array_slice( $out, 0, 5 );
	}

}
