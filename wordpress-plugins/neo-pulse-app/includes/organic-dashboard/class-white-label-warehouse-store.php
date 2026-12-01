<?php
/**
 * MariaDB warehouse store used only while syncing / exporting into neo-pulse-seo-data.
 * Portal / Read API / MCP use Neo_Pulse_App_White_Label_Store (GitHub).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_White_Label_Warehouse_Store {

	use Neo_Pulse_App_White_Label_Store_Warehouse_Reads;

	private const PW_SENTIMENT_TYPES = array(
		'sentiment_organic' => array( 'ORGANIC', 'Organic' ),
		'sentiment_comp'    => array( 'COMPETITOR_COMPARISON', 'Competitor Comparison' ),
		'sentiment_brand'   => array( 'BRAND_SPECIFIC', 'Brand Specific' ),
	);

	public static function table( string $name ): string {
		return Neo_Pulse_App_White_Label_Store::table( $name );
	}
}
