<?php declare(strict_types = 1);

namespace RemoteDataBlocks\Tests\Integrations\Airtable;

use PHPUnit\Framework\TestCase;
use RemoteDataBlocks\Integrations\Airtable\AirtableDataSource;
use RemoteDataBlocks\Integrations\Airtable\AirtableIntegration;

/**
 * IDs are opaque strings. Each one must reach the request URL encoded for its
 * position, so that reserved characters cannot change the path or the query.
 */
class AirtableIntegrationTest extends TestCase {
	private const TABLE = [
		'id' => 'tbl/1?x=y#z',
		'name' => 'Test Table',
		'output_query_mappings' => [],
	];

	private const DATA_SOURCE_CONFIG = [
		'uuid' => 'e2a3f6c4-1c0a-4d53-9b66-3f1b1c6b9a10',
		'service_config' => [
			'__version' => 1,
			'access_token' => 'test_access_token',
			'display_name' => 'Airtable Source',
			'base' => [
				'id' => 'app/1?x=y',
				'name' => 'Test Airtable Base',
			],
			'tables' => [ self::TABLE ],
		],
	];

	private AirtableDataSource $data_source;

	protected function setUp(): void {
		parent::setUp();

		$this->data_source = AirtableDataSource::from_array( self::DATA_SOURCE_CONFIG );
	}

	public function test_base_id_is_encoded_in_the_data_source_endpoint(): void {
		$this->assertSame( 'https://api.airtable.com/v0/app%2F1%3Fx%3Dy', $this->data_source->get_endpoint() );
	}

	public function test_table_id_is_encoded_in_the_list_query_endpoint(): void {
		$endpoint = AirtableIntegration::get_list_query( $this->data_source, self::TABLE )['endpoint'];

		$this->assertSame( 'https://api.airtable.com/v0/app%2F1%3Fx%3Dy/tbl%2F1%3Fx%3Dy%23z', $endpoint( [] ) );
	}

	public function test_pagination_variables_are_added_to_the_list_query_endpoint(): void {
		$endpoint = AirtableIntegration::get_list_query( $this->data_source, self::TABLE )['endpoint'];

		$this->assertSame(
			'https://api.airtable.com/v0/app%2F1%3Fx%3Dy/tbl%2F1%3Fx%3Dy%23z?offset=itrABC%2FrecXYZ&pageSize=20',
			$endpoint( [
				'cursor' => 'itrABC/recXYZ',
				'page_size' => 20,
			] )
		);
	}

	public function test_cursor_cannot_add_parameters_to_the_list_query_endpoint(): void {
		$endpoint = AirtableIntegration::get_list_query( $this->data_source, self::TABLE )['endpoint'];

		$this->assertSame(
			'https://api.airtable.com/v0/app%2F1%3Fx%3Dy/tbl%2F1%3Fx%3Dy%23z?offset=x%26filterByFormula%3DFIND%28%229%22%2C%7BSalary%7D%29%23',
			$endpoint( [ 'cursor' => 'x&filterByFormula=FIND("9",{Salary})#' ] )
		);
	}

	/**
	 * @dataProvider provide_invalid_page_sizes
	 */
	public function test_page_size_that_is_not_an_integer_is_ignored_by_the_list_query_endpoint( mixed $page_size ): void {
		$endpoint = AirtableIntegration::get_list_query( $this->data_source, self::TABLE )['endpoint'];

		$this->assertSame(
			'https://api.airtable.com/v0/app%2F1%3Fx%3Dy/tbl%2F1%3Fx%3Dy%23z',
			$endpoint( [ 'page_size' => $page_size ] )
		);
	}

	public static function provide_invalid_page_sizes(): array {
		return [
			'injected parameter' => [ '100&filterByFormula=FIND("9",{Salary})' ],
			'encoded separator' => [ '100%26filterByFormula=1' ],
			'negative' => [ '-1' ],
			'float' => [ 1.5 ],
			'array' => [ [ 100 ] ],
		];
	}

	public function test_page_size_is_limited_to_the_airtable_range_in_the_list_query_endpoint(): void {
		$endpoint = AirtableIntegration::get_list_query( $this->data_source, self::TABLE )['endpoint'];
		$base = 'https://api.airtable.com/v0/app%2F1%3Fx%3Dy/tbl%2F1%3Fx%3Dy%23z';

		$this->assertSame( $base . '?pageSize=2', $endpoint( [ 'page_size' => '2' ] ) );
		$this->assertSame( $base . '?pageSize=100', $endpoint( [ 'page_size' => 5000 ] ) );
		$this->assertSame( $base . '?pageSize=1', $endpoint( [ 'page_size' => 0 ] ) );
	}

	public function test_table_id_and_record_ids_are_encoded_in_the_item_query_endpoint(): void {
		$endpoint = AirtableIntegration::get_item_query( $this->data_source, self::TABLE )['endpoint'];

		$this->assertSame(
			'https://api.airtable.com/v0/app%2F1%3Fx%3Dy/tbl%2F1%3Fx%3Dy%23z?filterByFormula=' . urlencode( 'RECORD_ID()="rec%20a&b"' ),
			$endpoint( [ 'record_id' => [ 'rec%20a&b' ] ] )
		);
	}

	public function test_block_registration_snippet_encodes_the_table_id_and_the_record_id(): void {
		$snippets = AirtableIntegration::get_block_registration_snippets( self::DATA_SOURCE_CONFIG );
		$code = $snippets[0]->jsonSerialize()['code'];

		$this->assertStringContainsString(
			"sprintf( '%s/%s/%s', \$data_source->get_endpoint(), rawurlencode( 'tbl/1?x=y#z' ), rawurlencode( \$input_variables['record_id'] ) )",
			$code
		);
		$this->assertStringContainsString(
			"sprintf( '%s/%s', \$data_source->get_endpoint(), rawurlencode( 'tbl/1?x=y#z' ) )",
			$code
		);
	}
}
