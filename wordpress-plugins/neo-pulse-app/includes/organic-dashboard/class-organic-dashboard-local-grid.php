<?php
/**
 * Server-side DataForSEO Google Maps Local Grid Studio service and scan storage.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

$neo_pulse_app_local_grid_dir = __DIR__ . '/';
require_once $neo_pulse_app_local_grid_dir . 'trait-organic-dashboard-local-grid-paths-geocode.php';
require_once $neo_pulse_app_local_grid_dir . 'trait-organic-dashboard-local-grid-business-resolve.php';
require_once $neo_pulse_app_local_grid_dir . 'trait-organic-dashboard-local-grid-scan-execution.php';
require_once $neo_pulse_app_local_grid_dir . 'trait-organic-dashboard-local-grid-workspace-scans.php';

class Neo_Pulse_App_Organic_Dashboard_Local_Grid {

	const SUBDIR = 'local-grid';

	use Neo_Pulse_App_Organic_Dashboard_Local_Grid_Trait_Paths_Geocode;
	use Neo_Pulse_App_Organic_Dashboard_Local_Grid_Trait_Business_Resolve;
	use Neo_Pulse_App_Organic_Dashboard_Local_Grid_Trait_Scan_Execution;
	use Neo_Pulse_App_Organic_Dashboard_Local_Grid_Trait_Workspace_Scans;
}
