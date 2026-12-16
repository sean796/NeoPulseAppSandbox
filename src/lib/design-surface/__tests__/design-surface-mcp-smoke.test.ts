import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const PLUGIN_DESIGN_DIR = join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/design-surface");

describe("design surface widget ops & MCP smoke tests (PHP CLI)", () => {
  it("runs guide, layout map, dryRun, commit, custom widgets, combine/split, and two-user isolation", () => {
    const script = `
      define('ABSPATH', '/');
      if ( ! function_exists('sanitize_title') ) {
        function sanitize_title($s) { return strtolower(preg_replace('/[^a-z0-9-]+/', '-', trim((string)$s))); }
      }
      if ( ! function_exists('wp_json_encode') ) {
        function wp_json_encode($v) { return json_encode($v); }
      }
      require getenv('DESIGN_DIR') . '/class-design-surface-fonts.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-widgets.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-custom-widgets.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-catalog.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-live-view.php';

      class Neo_Pulse_App_Teams_Store {
        public static function get_user_by_id( int $uid ) {
          if ( $uid === 1 ) return array( 'email' => 'sean@neodigital.ca', 'display_name' => 'Sean' );
          if ( $uid === 2 ) return array( 'email' => 'matt@neodigital.ca', 'display_name' => 'Matt' );
          return null;
        }
      }
      class Neo_Pulse_App_Design_Surface_Store {
        public static $users = array();
        public static function get_user_design( int $uid ) {
          if ( ! isset( self::$users[ $uid ] ) ) {
            self::$users[ $uid ] = Neo_Pulse_App_Design_Surface_Catalog::factory_user();
          }
          return self::$users[ $uid ];
        }
        public static function save_user_design( int $uid, array $doc ): void {
          self::$users[ $uid ] = $doc;
        }
        public static function is_owner_or_admin( int $uid ): bool { return $uid === 1; }
        public static function viewer_can_see_user( int $v, int $u ): bool { return $v === 1 || $v === $u; }
        public static function get_brand_by_slug( string $slug ) { return null; }
        public static function save_brand_design( int $id, array $doc, int $actor ): void {}
        public static function token_write_denied( string $target ): ?string { return null; }
      }
      class Neo_Pulse_App_Design_Surface_Revisions {
        public static $records = array();
        public static function record( string $scope, array $doc, int $actor, string $note ): void {
          self::$records[] = array( 'scope' => $scope, 'actor' => $actor, 'note' => $note );
        }
      }

      require getenv('DESIGN_DIR') . '/class-design-surface-widget-ops.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-guide.php';

      $guide = Neo_Pulse_App_Design_Surface_Guide::agent_guide( 1 );
      $map   = Neo_Pulse_App_Design_Surface_Guide::layout_map( 1, 'me' );
      $emailMismatch = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'reporting.seo', array(
        array( 'op' => 'manage_section', 'action' => 'add_row', 'sectionId' => 'sec_placeholder', 'rowId' => 'row_x' ),
      ), true, 'matt@neodigital.ca' );
      $emailMatch = Neo_Pulse_App_Design_Surface_Live_View::assert_expected_owner( 1, 'sean@neodigital.ca' );
      $liveSummary = Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( 1, Neo_Pulse_App_Design_Surface_Store::get_user_design( 1 ) );

      $seoSec = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'reporting.seo' )['sections'][0]['id'];
      $dry = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'reporting.seo', array(
        array( 'op' => 'manage_section', 'action' => 'add_row', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1' ),
        array( 'op' => 'add_widget', 'widgetId' => 'core.note', 'nodeId' => 'smoke_note', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1', 'colSpan' => 12, 'props' => array( 'title' => 'Hi', 'text' => 'Dry' ) ),
      ), true );
      $afterDry = Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( 1, 'me', 'reporting.seo' );

      $commit = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'reporting.seo', array(
        array( 'op' => 'manage_section', 'action' => 'add_row', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1' ),
        array( 'op' => 'add_widget', 'widgetId' => 'core.note', 'nodeId' => 'smoke_note', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1', 'colSpan' => 12, 'props' => array( 'title' => 'Hi', 'text' => 'Live' ) ),
        array( 'op' => 'update_widget', 'nodeId' => 'smoke_note', 'colSpan' => 6, 'style' => array( 'radius' => 10 ) ),
        array( 'op' => 'remove_widget', 'nodeId' => 'smoke_note' ),
      ), false );

      $crossUserWrite = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 2, 'user:1', 'reporting.seo', array(
        array( 'op' => 'add_widget', 'widgetId' => 'core.note', 'nodeId' => 'hack_note', 'colSpan' => 12 ),
      ), false );
      $user2View = Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( 2, 'me', 'reporting.seo' );

      $resetNoConfirm = Neo_Pulse_App_Design_Surface_Widget_Ops::reset_surface( 1, 'me', 'reporting.seo', false );
      $resetOk        = Neo_Pulse_App_Design_Surface_Widget_Ops::reset_surface( 1, 'me', 'reporting.seo', true );

      $blocks = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( 1, 'me', array(
        'widgetId' => 'custom.profile_note',
        'kind' => 'blocks',
        'layout' => 'stack',
        'allowedSurfaces' => array( 'sites.property' ),
        'blocks' => array(
          array( 'type' => 'heading', 'text' => 'Focus' ),
          array( 'type' => 'text', 'text' => 'Keep five rows visible.' ),
          array( 'type' => 'link', 'label' => 'Site', 'href' => '/integrations' ),
        ),
      ), false );

      $badLink = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( 1, 'me', array(
        'widgetId' => 'custom.bad_link',
        'kind' => 'blocks',
        'blocks' => array( array( 'type' => 'link', 'label' => 'X', 'href' => 'javascript:alert(1)' ) ),
      ), true );

      $composite = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( 1, 'me', array(
        'widgetId' => 'custom.stack_kpis',
        'kind' => 'composite',
        'layout' => 'tabs',
        'allowedSurfaces' => array( 'sites.property' ),
        'children' => array(
          array( 'id' => 'c1', 'widgetId' => 'sites.client_metrics', 'tabLabel' => 'Metrics' ),
          array( 'id' => 'c2', 'widgetId' => 'sites.client_kpis', 'tabLabel' => 'KPIs' ),
        ),
      ), false );

      Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( 1, 'me', array(
        'widgetId' => 'custom.loop_a',
        'kind' => 'composite',
        'layout' => 'stack',
        'allowedSurfaces' => array( 'sites.property' ),
        'children' => array(
          array( 'id' => 'a1', 'widgetId' => 'sites.client_header' ),
          array( 'id' => 'a2', 'widgetId' => 'sites.client_metrics' ),
        ),
      ), false );
      Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( 1, 'me', array(
        'widgetId' => 'custom.loop_b',
        'kind' => 'composite',
        'layout' => 'stack',
        'allowedSurfaces' => array( 'sites.property' ),
        'children' => array(
          array( 'id' => 'b1', 'widgetId' => 'custom.loop_a' ),
          array( 'id' => 'b2', 'widgetId' => 'sites.client_header' ),
        ),
      ), false );
      $cycleB = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::update_widget( 1, 'me', 'custom.loop_a', array(
        'children' => array(
          array( 'id' => 'a1', 'widgetId' => 'custom.loop_b' ),
          array( 'id' => 'a2', 'widgetId' => 'sites.client_header' ),
        ),
      ), true );

      $combineDry = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::combine( 1, 'me', 'sites.property', array(
        'nodeIds' => array( 'sites_client_metrics', 'sites_client_kpis' ),
        'widgetId' => 'custom.metrics_kpis',
        'layout' => 'columns',
      ), true );
      $combine = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::combine( 1, 'me', 'sites.property', array(
        'nodeIds' => array( 'sites_client_metrics', 'sites_client_kpis' ),
        'widgetId' => 'custom.metrics_kpis',
        'layout' => 'columns',
      ), false );
      $afterCombine = Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( 1, 'me', 'sites.property' );
      $split = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::split( 1, 'me', 'sites.property', 'sites_client_metrics', false );

      $placed = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'sites.property', array(
        array( 'op' => 'manage_section', 'action' => 'add_row', 'sectionId' => 'sec_sites_main', 'rowId' => 'row_custom_note' ),
        array( 'op' => 'add_widget', 'widgetId' => 'custom.profile_note', 'nodeId' => 'custom_note_1', 'sectionId' => 'sec_sites_main', 'rowId' => 'row_custom_note', 'colSpan' => 12 ),
      ), false );
      $deleteBlocked = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::delete_widget( 1, 'me', 'custom.profile_note', true, false );
      $deleteOk = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::delete_widget( 1, 'me', 'custom.profile_note', true, true );

      $mattList = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::list_widgets( 1, 'me' );
      $seanList = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::list_widgets( 2, 'me' );

      $reorderIds = array();
      foreach ( Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'reporting.seo' )['sections'] as $sec ) {
        $reorderIds[] = $sec['id'];
      }
      $reorderIds = array_reverse( $reorderIds );
      $reorder = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'reporting.seo', array(
        array( 'op' => 'manage_section', 'action' => 'reorder', 'order' => $reorderIds ),
      ), false );

      echo json_encode( array(
        'guideStatus'      => $guide['status'],
        'guideEmail'       => $guide['body']['caller']['email'] ?? '',
        'guideLiveScope'   => $guide['body']['caller']['liveViewScope'] ?? '',
        'hasIsolation'     => isset( $guide['body']['isolationRules']['writeRules'] ),
        'emailMismatch'    => $emailMismatch['status'],
        'emailMatchOk'     => ! empty( $emailMatch['ok'] ),
        'liveOwnerEmail'   => $liveSummary['owner']['email'] ?? '',
        'mapCount'         => count( $map['body']['surfaces'] ?? array() ),
        'dryStatus'        => $dry['status'],
        'dryPersisted'     => $afterDry['body']['customized'],
        'commitStatus'     => $commit['status'],
        'revisionsCount'   => count( Neo_Pulse_App_Design_Surface_Revisions::$records ),
        'crossUserStatus'  => $crossUserWrite['status'],
        'user2Customized'  => $user2View['body']['customized'],
        'resetNoConfirm'   => $resetNoConfirm['status'],
        'resetOk'          => $resetOk['status'],
        'blocksStatus'     => $blocks['status'],
        'badLinkStatus'    => $badLink['status'],
        'compositeStatus'  => $composite['status'],
        'cycleBStatus'     => $cycleB['status'],
        'combineDry'       => $combineDry['status'],
        'combineStatus'    => $combine['status'],
        'combineWidget'    => $combine['body']['widgetId'] ?? '',
        'splitStatus'      => $split['status'],
        'deleteBlocked'    => $deleteBlocked['status'],
        'deleteOk'         => $deleteOk['status'],
        'mattHasCustom'    => isset( $mattList['body']['customWidgets']['custom.stack_kpis'] ),
        'seanHasCustom'    => isset( $seanList['body']['customWidgets']['custom.stack_kpis'] ),
        'reorderStatus'    => $reorder['status'],
        'placedStatus'     => $placed['status'],
      ) );
    `;
    const out = JSON.parse(
      execFileSync("php", ["-r", script], {
        env: { ...process.env, DESIGN_DIR: PLUGIN_DESIGN_DIR },
        encoding: "utf8",
      }),
    ) as Record<string, number | boolean | string>;

    expect(out.guideStatus).toBe(200);
    expect(out.guideEmail).toBe("sean@neodigital.ca");
    expect(out.guideLiveScope).toBe("user");
    expect(out.hasIsolation).toBe(true);
    expect(out.emailMismatch).toBe(403);
    expect(out.emailMatchOk).toBe(true);
    expect(out.liveOwnerEmail).toBe("sean@neodigital.ca");
    expect(out.mapCount).toBe(20);
    expect(out.dryStatus).toBe(200);
    expect(out.dryPersisted).toBe(false);
    expect(out.commitStatus).toBe(200);
    expect(out.revisionsCount).toBeGreaterThanOrEqual(1);
    expect(out.crossUserStatus).toBe(403);
    expect(out.user2Customized).toBe(false);
    expect(out.resetNoConfirm).toBe(400);
    expect(out.resetOk).toBe(200);
    expect(out.blocksStatus).toBe(200);
    expect(out.badLinkStatus).toBe(400);
    expect(out.compositeStatus).toBe(200);
    expect(out.cycleBStatus).toBe(400);
    expect(out.combineDry).toBe(200);
    expect(out.combineStatus).toBe(200);
    expect(out.splitStatus).toBe(200);
    expect(out.placedStatus).toBe(200);
    expect(out.deleteBlocked).toBe(400);
    expect(out.deleteOk).toBe(200);
    expect(out.mattHasCustom).toBe(true);
    expect(out.seanHasCustom).toBe(false);
    expect(out.reorderStatus).toBe(200);
  });
});
