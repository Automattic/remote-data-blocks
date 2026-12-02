<?php declare(strict_types = 1);

namespace RemoteDataBlocks\IntegrationTests;

use RDBTestCase;
use RemoteDataBlocks\Editor\DataBinding\InlineBindings;
use WP_REST_Request;

/**
 * The remote data endpoint feeds values to the block editor, which inserts some
 * of them as markup. Values that contain markup are filtered with the post KSES
 * policy before they are returned.
 */
class RemoteDataControllerTest extends RDBTestCase {
	private const ORDINARY = 'He said "hello" <a href="https://example.org/f?a=1&amp;b=2">a link</a> and <strong>left</strong> <em>now</em>';

	public function tear_down(): void {
		remove_all_filters( 'remote_data_blocks_query_response_metadata' );
		parent::tear_down();
	}

	public function testMarkupIsFilteredAndOtherValuesAreUnchanged(): void {
		$block_name = $this->register_test_block( 'test-rest-filter' );
		$result = $this->request_as( 'administrator', $block_name )->get_data()['results'][0]['result'];

		$this->assertSame( '<strong>Sunny</strong> <a href="https://example.org/forecast">link</a>alert(1)<a href="alert(1)">x</a>', $result['html']['value'] );
		$this->assertSame( 'alert(1)', $result['generated']['value'] );
		$this->assertSame( 'Tom &amp; Jerry https://example.org/?a=1&b=2 &quot;hi&quot;', $result['plain']['value'] );
		$this->assertSame( 'abc-123', $result['record_id']['value'] );
		$this->assertSame( 5.5, $result['amount']['value'] );
		$this->assertSame( '<img src="x">', $result['image']['value'] );
		$this->assertSame( [ '<em>one</em>alert(1)', 'plain' ], $result['tags']['value'] );
	}

	public function testMetadataAndResponseShapeAreKept(): void {
		add_filter( 'remote_data_blocks_query_response_metadata', static function ( array $metadata ): array {
			$metadata['note'] = [
				'name' => 'Note',
				'type' => 'string',
				'value' => '<em>Fine</em><script>alert(1)</script>',
			];
			return $metadata;
		} );
		$block_name = $this->register_test_block( 'test-rest-metadata' );
		$data = $this->request_as( 'administrator', $block_name )->get_data();

		$this->assertSame( '<em>Fine</em>alert(1)', $data['metadata']['note']['value'] );
		$this->assertSame( 1, $data['metadata']['total_count']['value'] );
		$this->assertSame( [ [] ], $data['query_inputs'] );
		$this->assertSame( $block_name, $data['block_name'] );
		$this->assertSame( 'display', $data['query_key'] );
	}

	public function testOrdinaryMarkupKeepsInlineFieldsResolvable(): void {
		// Entity text such as &quot; in any value of the record is a separate, existing
		// problem with data-query, so this record only has ordinary values.
		$block_name = 'remote-data-blocks/test-rest-inline';
		$schema_field = static fn ( string $name, string $type ): array => [
			'name' => $name,
			'path' => '$.' . $name,
			'type' => $type,
		];
		$this->register_mocked_data_block(
			'test-rest-inline',
			[
				'ordinary' => self::ORDINARY,
				'plain' => 'Plain text & more',
			],
			[
				'is_collection' => false,
				'type' => [
					'ordinary' => $schema_field( 'ordinary', 'html' ),
					'plain' => $schema_field( 'plain', 'string' ),
				],
			]
		);
		$data = $this->request_as( 'administrator', $block_name )->get_data();
		$this->assertSame( self::ORDINARY, $data['results'][0]['result']['ordinary']['value'] );

		// Build data-query the way the editor does: the whole response is stored in the
		// attribute (esc_attr leaves existing entities alone, like the editor's escaping).
		$query = [
			'remoteData' => [
				'blockName' => $block_name,
				'queryInputs' => $data['query_inputs'],
				'results' => $data['results'],
				'metadata' => $data['metadata'],
			],
			'selectedField' => 'plain',
		];
		$html = sprintf(
			'<remote-data-blocks-inline-field data-query="%s">Fallback</remote-data-blocks-inline-field>',
			esc_attr( wp_json_encode( $query ) )
		);

		$this->assertStringContainsString( 'data-remote-data-blocks-inline-field="query-success"', InlineBindings::render_frontend_fields( $html ) );
	}

	public function testPermissionCheckIsUnchanged(): void {
		$block_name = $this->register_test_block( 'test-rest-permission' );

		$this->assertSame( 403, $this->request_as( 'subscriber', $block_name )->get_status() );
		$this->assertSame( 200, $this->request_as( 'administrator', $block_name )->get_status() );
	}

	private function request_as( string $role, string $block_name ): \WP_REST_Response {
		wp_set_current_user( self::factory()->user->create( [ 'role' => $role ] ) );

		$request = new WP_REST_Request( 'POST', '/' . REMOTE_DATA_BLOCKS__REST_NAMESPACE . '/remote-data' );
		$request->set_body_params( [
			'block_name' => $block_name,
			'post_id' => self::factory()->post->create(),
			'query_key' => 'display',
			'query_inputs' => [ [] ],
		] );

		return rest_do_request( $request );
	}

	private function register_test_block( string $block_title ): string {
		$response = [
			'html' => '<strong>Sunny</strong> <a href="https://example.org/forecast">link</a><script>alert(1)</script><a href="javascript:alert(1)">x</a>',
			'plain' => 'Tom &amp; Jerry https://example.org/?a=1&b=2 &quot;hi&quot;',
			'id' => 'abc-123',
			'amount' => 5.5,
			'img' => '<img src="x" onerror="alert(1)"><iframe src="https://example.org"></iframe>',
		];

		$field = static fn ( string $name, string $type ): array => [
			'name' => $name,
			'path' => '$.' . $name,
			'type' => $type,
		];
		$output_schema = [
			'is_collection' => false,
			'type' => [
				'html' => $field( 'html', 'html' ),
				'plain' => $field( 'plain', 'string' ),
				'record_id' => [
					'name' => 'ID',
					'path' => '$.id',
					'type' => 'id',
				],
				'amount' => $field( 'amount', 'number' ),
				'tags' => [
					'name' => 'Tags',
					'type' => 'string',
					'generate' => static fn (): array => [ '<em>one</em><script>alert(1)</script>', 'plain' ],
				],
				'image' => [
					'name' => 'Image',
					'path' => '$.img',
					'type' => 'html',
				],
				'generated' => [
					'name' => 'Generated',
					'type' => 'string',
					'generate' => static fn (): string => '<script>alert(1)</script>',
				],
			],
		];

		$this->register_mocked_data_block( $block_title, $response, $output_schema );

		return 'remote-data-blocks/' . $block_title;
	}
}
