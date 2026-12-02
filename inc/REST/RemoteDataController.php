<?php declare(strict_types = 1);

namespace RemoteDataBlocks\REST;

defined( 'ABSPATH' ) || exit();

use RemoteDataBlocks\Editor\BlockManagement\ConfigStore;
use WP_Error;
use WP_REST_Request;
use function wp_generate_uuid4;

class RemoteDataController {
	private static string $slug = 'remote-data';

	public static function init(): void {
		add_action( 'rest_api_init', [ __CLASS__, 'register_rest_routes' ] );
	}

	public static function get_url(): string {
		$url = rest_url( sprintf( '/%s/%s', REMOTE_DATA_BLOCKS__REST_NAMESPACE, self::$slug ) );
		return add_query_arg( [ '_envelope' => 'true' ], $url );
	}

	public static function register_rest_routes(): void {
		register_rest_route( REMOTE_DATA_BLOCKS__REST_NAMESPACE, '/' . self::$slug, [
			'methods' => 'POST',
			'callback' => [ __CLASS__, 'execute_queries' ],
			'permission_callback' => [ __CLASS__, 'permission_callback' ],
			'args' => [
				'block_name' => [
					'required' => true,
					'sanitize_callback' => function ( $value ) {
						return strval( $value );
					},
					'validate_callback' => function ( $value ) {
						return null !== ConfigStore::get_block_configuration( $value );
					},
				],
				'query_key' => [
					'required' => true,
					'sanitize_callback' => function ( $value ) {
						return strval( $value );
					},
				],
				'query_inputs' => [
					'required' => true,
					'validate_callback' => function ( $value ) {
						return is_array( $value );
					},
				],
			],
		] );
	}

	public static function execute_queries( WP_REST_Request $request ): array|WP_Error {
		$block_name = $request->get_param( 'block_name' );
		$query_key = $request->get_param( 'query_key' );
		$query_inputs = $request->get_param( 'query_inputs' );

		$block_config = ConfigStore::get_block_configuration( $block_name );
		$query = $block_config['queries'][ $query_key ];
		$query_response = $query->execute_batch( $query_inputs );

		if ( is_wp_error( $query_response ) ) {
			$error_code = $query_response->get_error_code() ?? 'unknown_error';
			$error_message = $query_response->get_error_message();

			return new WP_Error( $error_code, $error_message, [ 'status' => 500 ] );
		}

		$query_response = self::filter_markup_values( $query_response );

		return array_merge(
			[
				'block_name' => $block_name,
				'result_id' => wp_generate_uuid4(),
				'query_key' => $query_key,
			],
			$query_response
		);
	}

	/**
	 * Remote values are untrusted and the editor inserts some of them as markup.
	 * Pass any string value that contains markup through the same KSES policy
	 * that is used for post content, including strings inside list values. Other
	 * values are left as they are.
	 *
	 * @param array<string, mixed> $query_response The query response.
	 * @return array<string, mixed> The query response with filtered values.
	 */
	private static function filter_markup_values( array $query_response ): array {
		$filter = static function ( mixed $value ) use ( &$filter ): mixed {
			if ( is_array( $value ) ) {
				return array_map( $filter, $value );
			}

			return is_string( $value ) && str_contains( $value, '<' ) ? wp_kses_post( $value ) : $value;
		};

		foreach ( $query_response['results'] ?? [] as $index => $item ) {
			foreach ( $item['result'] ?? [] as $field => $field_data ) {
				if ( isset( $field_data['value'] ) ) {
					$query_response['results'][ $index ]['result'][ $field ]['value'] = $filter( $field_data['value'] );
				}
			}
		}

		foreach ( $query_response['metadata'] ?? [] as $key => $metadatum ) {
			if ( isset( $metadatum['value'] ) ) {
				$query_response['metadata'][ $key ]['value'] = $filter( $metadatum['value'] );
			}
		}

		return $query_response;
	}

	/**
	 * Permission callback for the remote data endpoint.
	 *
	 * @param WP_REST_Request $request The REST request.
	 *
	 * @return bool|WP_Error Returns status of user permission, otherwise WP_Error.
	 */
	public static function permission_callback( WP_REST_Request $request ): bool|WP_Error {
		$post_id = (int) $request->get_param( 'post_id' );
		if ( $post_id <= 0 ) {
			return new WP_Error(
				'rest_post_invalid_id',
				__( 'Invalid post ID.' ),
				array( 'status' => 404 )
			);
		}
		return current_user_can( 'edit_post', $post_id );
	}
}
