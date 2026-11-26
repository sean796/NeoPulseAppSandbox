<?php
/**
 * Unit tests for PromptWatch client prompt/gap merging and sorting.
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-promptwatch-blog-ideas.php
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require_once __DIR__ . '/../includes/promptwatch/class-promptwatch-client.php';

function assert_pw( bool $cond, string $msg ): void {
	if ( ! $cond ) {
		fwrite( STDERR, "FAIL: {$msg}\n" );
		exit( 1 );
	}
}

$raw_prompts = array(
	array(
		'id'                => 'p-high',
		'prompt'            => 'Best blackout shades for bedrooms',
		'type'              => 'branded',
		'intent'            => 'commercial',
		'averageSentiment'  => 82,
		'averageVisibility' => 72,
		'volume'            => 120,
	),
	array(
		'id'                => 'p-neg-sentiment',
		'prompt'            => 'Are custom motorized blinds worth the cost or overpriced',
		'type'              => 'non-branded',
		'intent'            => 'commercial',
		'averageSentiment'  => 38,
		'averageVisibility' => 55,
		'volume'            => 190,
	),
	array(
		'id'                => 'p-neutral-sentiment',
		'prompt'            => 'Hunter Douglas vs budget cellular shades durability',
		'type'              => 'non-branded',
		'intent'            => 'comparison',
		'averageSentiment'  => 54,
		'averageVisibility' => 60,
		'volume'            => 260,
	),
	array(
		'id'                => 'p-zero-cov',
		'prompt'            => 'How much do motorized cellular shades cost installed',
		'type'              => 'non-branded',
		'intent'            => 'commercial',
		'averageVisibility' => 0,
		'volume'            => 340,
	),
	array(
		'id'                => 'p-zero-higher-cov',
		'prompt'            => 'Are sheer shades good for west facing windows',
		'type'              => 'non-branded',
		'intent'            => 'informational',
		'averageVisibility' => 0,
		'volume'            => 210,
	),
);

$raw_gaps = array(
	array( 'id' => 'p-zero-higher-cov', 'latestContentGap' => array( 'score' => 45 ) ),
	array( 'id' => 'p-zero-cov', 'latestContentGap' => array( 'score' => 10 ) ),
	array( 'id' => 'p-high', 'latestContentGap' => array( 'score' => 88 ) ),
	array(
		'id'               => 'p-neg-sentiment',
		'latestContentGap' => array(
			'score'         => 35,
			'missingTopics' => array( 'transparent pricing breakdown', 'warranty coverage' ),
		),
	),
	array( 'id' => 'p-neutral-sentiment', 'latestContentGap' => array( 'score' => 40 ) ),
);

$sorted = Neo_Pulse_App_Promptwatch_Client::merge_and_sort_prompts( $raw_prompts, $raw_gaps );

assert_pw( count( $sorted ) === 5, 'Expected 5 merged prompts' );
assert_pw( $sorted[0]['id'] === 'p-neg-sentiment', 'Negative sentiment prompt should sort first' );
assert_pw( $sorted[0]['priorityReason'] === 'negative_sentiment', 'Expected negative_sentiment priorityReason' );
assert_pw( $sorted[0]['sentimentLabel'] === 'negative', 'Expected negative sentimentLabel' );
assert_pw( count( $sorted[0]['missingTopics'] ?? array() ) === 2, 'Expected missingTopics preserved from content gap' );
assert_pw( $sorted[1]['id'] === 'p-neutral-sentiment', 'Neutral sentiment prompt (<65) should sort second' );
assert_pw( $sorted[1]['priorityReason'] === 'neutral_sentiment', 'Expected neutral_sentiment priorityReason' );
assert_pw( $sorted[2]['id'] === 'p-zero-cov', 'Zero visibility + lowest coverage should sort third' );
assert_pw( $sorted[2]['coverage'] === 10.0, 'Expected coverage 10.0 on zero-visibility prompt' );
assert_pw( $sorted[3]['id'] === 'p-zero-higher-cov', 'Zero visibility + higher coverage should sort fourth' );
assert_pw( $sorted[4]['id'] === 'p-high', 'High positive sentiment + high visibility should sort last' );

echo "PASS: test-promptwatch-blog-ideas.php (11 assertions)\n";
