<?php declare(strict_types = 1);

namespace RemoteDataBlocks\IntegrationTests\Blocks;

use RDBTestCase;
use RemoteDataBlocks\Editor\DataBinding\InlineBindings;

/**
 * A record containing entity text (for example `&quot;`) must not stop inline
 * fields from resolving. The editor saves every ampersand of the record as the
 * JSON escape for U+0026, so a single entity decode on the front end leaves
 * valid JSON.
 */
class InlineBindingsTest extends RDBTestCase {
	private const ENTITY_TEXT = 'Tom &amp; Jerry said &quot;hi&quot; &#34;x&#34; &#x22;y&#x22; a&#92;b&#10;c &lt;3';
	private const HTML_WITH_ENTITIES = '<img src="https://example.com/a.png" alt="a &quot;b&quot;"> <em>&amp; fine</em>';

	public function testEntityTextInRecordDoesNotBreakAnyFieldOfTheRecord(): void {
		$block_name = $this->register_test_block( 'test-inline-binding-entities' );
		$record = [
			'title' => self::ENTITY_TEXT,
			'html' => self::HTML_WITH_ENTITIES,
		];

		$output = InlineBindings::render_frontend_fields(
			$this->inline_field( $block_name, 'title', $record, true ) . ' ' . $this->inline_field( $block_name, 'other', $record, true )
		);

		$this->assertSame( 2, substr_count( $output, 'data-remote-data-blocks-inline-field="query-success"' ) );
		$this->assertStringNotContainsString( 'parse-error', $output );
	}

	public function testPostsSavedWithTheLegacyEncodingStillRender(): void {
		$block_name = $this->register_test_block( 'test-inline-binding-legacy' );
		$record = [
			'title' => 'Tom & Jerry',
			'html' => '<em>fine</em>',
		];

		$this->assertStringContainsString(
			'data-remote-data-blocks-inline-field="query-success"',
			InlineBindings::render_frontend_fields( $this->inline_field( $block_name, 'title', $record, false ) )
		);
	}

	private function register_test_block( string $block_title ): string {
		$output_schema = [
			'is_collection' => false,
			'type' => [
				'title' => [
					'name' => 'Title',
					'path' => '$.title',
					'type' => 'string',
				],
				'other' => [
					'name' => 'Other',
					'path' => '$.other',
					'type' => 'string',
				],
			],
		];

		$this->register_mocked_data_block( $block_title, [
			'title' => 'Title',
			'other' => 'Other',
		], $output_schema );

		return 'remote-data-blocks/' . $block_title;
	}

	private function query( string $block_name, string $field, array $record ): array {
		return [
			'remoteData' => [
				'blockName' => $block_name,
				'queryInputs' => [ $record ],
			],
			'selectedField' => $field,
		];
	}

	/** Mirrors serializeDataQuery() in the editor. */
	private function encode_like_editor( array $query ): string {
		return str_replace( '&', '\\u0026', wp_json_encode( $query ) );
	}

	/**
	 * Build the saved markup. The rich text serializer escapes quotes, angle
	 * brackets and bare ampersands, but not text that already looks like an entity.
	 */
	private function inline_field( string $block_name, string $field, array $record, bool $editor_encoding ): string {
		$query = $this->query( $block_name, $field, $record );
		$json = $editor_encoding ? $this->encode_like_editor( $query ) : wp_json_encode( $query );

		return sprintf(
			'<remote-data-blocks-inline-field data-query="%s">Fallback</remote-data-blocks-inline-field>',
			esc_attr( $json )
		);
	}
}
