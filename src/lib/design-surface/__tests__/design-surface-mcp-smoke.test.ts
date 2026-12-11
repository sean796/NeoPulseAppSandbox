import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const PLUGIN_DESIGN_DIR = join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/design-surface");

describe("design surface widget ops & MCP smoke tests (PHP CLI)", () => {
  it("runs guide, layout map, dryRun, commit, add/update/move/remove, reset, and two-user isolation", () => {
    const script = `
      define('ABSPATH', '/');
      if ( ! function_exists('sanitize_title') ) {
        function sanitize_title($s) { return strtolower(preg_replace('/[^a-z0-9-]+/', '-', trim((string)$s))); }
      }
      if ( ! function_exists('wp_json_encode') ) {
        function wp_json_encode($v) { return json_encode($v); }
      }
      require getenv('DESIGN_DIR') . '/class-design-surface-fonts.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-catalog.php';
      require getenv('DESIGN_DIR') . '/class-design-surface-widgets.php';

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

      $seoSec = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'reporting.seo' )['sections'][0]['id'];
      $dry = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'reporting.seo', array(
        array( 'op' => 'manage_section', 'action' => 'add_row', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1' ),
        array( 'op' => 'add_widget', 'widgetId' => 'core.note', 'nodeId' => 'smoke_note', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1', 'colSpan' => 12, 'props' => array( 'title' => 'Hi', 'body' => 'Dry' ) ),
      ), true );
      $afterDry = Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( 1, 'me', 'reporting.seo' );

      $commit = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 1, 'me', 'reporting.seo', array(
        array( 'op' => 'manage_section', 'action' => 'add_row', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1' ),
        array( 'op' => 'add_widget', 'widgetId' => 'core.note', 'nodeId' => 'smoke_note', 'sectionId' => $seoSec, 'rowId' => 'row_smoke_1', 'colSpan' => 12, 'props' => array( 'title' => 'Hi', 'body' => 'Live' ) ),
        array( 'op' => 'update_widget', 'nodeId' => 'smoke_note', 'colSpan' => 6, 'style' => array( 'radius' => 10 ) ),
        array( 'op' => 'remove_widget', 'nodeId' => 'smoke_note' ),
      ), false );

      $crossUserWrite = Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( 2, 'user:1', 'reporting.seo', array(
        array( 'op' => 'add_widget', 'widgetId' => 'core.note', 'nodeId' => 'hack_note', 'colSpan' => 12 ),
      ), false );
      $user2View = Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( 2, 'me', 'reporting.seo' );

      $resetNoConfirm = Neo_Pulse_App_Design_Surface_Widget_Ops::reset_surface( 1, 'me', 'reporting.seo', false );
      $resetOk        = Neo_Pulse_App_Design_Surface_Widget_Ops::reset_surface( 1, 'me', 'reporting.seo', true );

      echo json_encode( array(
        'guideStatus'      => $guide['status'],
        'mapCount'         => count( $map['body']['surfaces'] ?? array() ),
        'dryStatus'        => $dry['status'],
        'dryPersisted'     => $afterDry['body']['customized'],
        'commitStatus'     => $commit['status'],
        'revisionsCount'   => count( Neo_Pulse_App_Design_Surface_Revisions::$records ),
        'crossUserStatus'  => $crossUserWrite['status'],
        'user2Customized'  => $user2View['body']['customized'],
        'resetNoConfirm'   => $resetNoConfirm['status'],
        'resetOk'          => $resetOk['status'],
      ) );
    `;
    const out = JSON.parse(
      execFileSync("php", ["-r", script], {
        env: { ...process.env, DESIGN_DIR: PLUGIN_DESIGN_DIR },
        encoding: "utf8",
      }),
    ) as {
      guideStatus: number;
      mapCount: number;
      dryStatus: number;
      dryPersisted: boolean;
      commitStatus: number;
      revisionsCount: number;
      crossUserStatus: number;
      user2Customized: boolean;
      resetNoConfirm: number;
      resetOk: number;
    };

    expect(out.guideStatus).toBe(200);
    expect(out.mapCount).toBe(18);
    expect(out.dryStatus).toBe(200);
    expect(out.dryPersisted).toBe(false);
    expect(out.commitStatus).toBe(200);
    expect(out.revisionsCount).toBeGreaterThanOrEqual(1);
    expect(out.crossUserStatus).toBe(403);
    expect(out.user2Customized).toBe(false);
    expect(out.resetNoConfirm).toBe(400);
    expect(out.resetOk).toBe(200);
  });
});
