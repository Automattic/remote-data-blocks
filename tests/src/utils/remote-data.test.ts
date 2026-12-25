import { describe, expect, it } from 'vitest';

import {
	createRemoteDataResults,
	createQueryInputsFromRemoteDataResults,
	getRemoteDataResultKey,
	getRemoteDataResultValue,
	getFirstRemoteDataResultValueByType,
	migrateRemoteData,
} from '@/utils/remote-data';

describe( 'remote-data utils', () => {
	describe( 'createRemoteDataResults', () => {
		it( 'should create remote data results', () => {
			const objs = [ { title: 'Title 1' }, { title: 'Title 2' } ];

			const results = createRemoteDataResults( objs );

			expect( results ).toEqual( [
				{
					result: {
						title: { name: 'title', type: 'string', value: 'Title 1' },
					},
					uuid: '0',
				},
				{
					result: {
						title: { name: 'title', type: 'string', value: 'Title 2' },
					},
					uuid: '1',
				},
			] );
		} );
	} );

	describe( 'createQueryInputsFromRemoteDataResults', () => {
		it( 'should create query inputs from remote data results', () => {
			const results = [
				{
					result: {
						title: { name: 'title', type: 'string', value: 'Title 1' },
					},
					uuid: '0',
				},
				{
					result: {
						title: { name: 'title', type: 'string', value: 'Title 2' },
					},
					uuid: '1',
				},
			];

			const queryInputs = createQueryInputsFromRemoteDataResults( results );

			expect( queryInputs ).toEqual( [ { title: 'Title 1' }, { title: 'Title 2' } ] );
		} );
	} );

	describe( 'getRemoteDataResultKey', () => {
		const row = ( id: string, price: string, uuid: string ): RemoteDataApiResult => ( {
			result: {
				price: { name: 'Price', type: 'price', value: price },
				id: { name: 'ID', type: 'id', value: id },
			},
			uuid,
		} );

		it( 'ignores the uuid and fields outside the given ones', () => {
			expect( getRemoteDataResultKey( row( '1', '$5', 'a' ), [ 'id' ] ) ).toBe(
				getRemoteDataResultKey( row( '1', '$6', 'b' ), [ 'id' ] )
			);
			expect( getRemoteDataResultKey( row( '1', '$5', 'a' ), [ 'id' ] ) ).not.toBe(
				getRemoteDataResultKey( row( '2', '$5', 'a' ), [ 'id' ] )
			);
		} );

		it( 'uses every field when none of the given ones are present', () => {
			expect( getRemoteDataResultKey( row( '1', '$5', 'a' ), [ 'page' ] ) ).toBe(
				getRemoteDataResultKey( row( '1', '$5', 'b' ) )
			);
			expect( getRemoteDataResultKey( row( '1', '$5', 'a' ), [ 'page' ] ) ).not.toBe(
				getRemoteDataResultKey( row( '1', '$6', 'a' ), [ 'page' ] )
			);
		} );

		it( 'does not depend on field order', () => {
			const reordered: RemoteDataApiResult = {
				result: {
					id: { name: 'ID', type: 'id', value: '1' },
					price: { name: 'Price', type: 'price', value: '$5' },
				},
				uuid: 'c',
			};
			expect( getRemoteDataResultKey( reordered ) ).toBe(
				getRemoteDataResultKey( row( '1', '$5', 'a' ) )
			);
		} );
	} );

	describe( 'getRemoteDataResultValue', () => {
		it( 'should get remote data result value', () => {
			const result = {
				result: {
					title: { name: 'title', type: 'string', value: 'Title 1' },
				},
				uuid: '0',
			};

			expect( getRemoteDataResultValue( result, 'title' ) ).toBe( 'Title 1' );
			expect( getRemoteDataResultValue( result, 'non-existent' ) ).toBe( '' );
			expect( getRemoteDataResultValue( result, 'non-existent', 'default value' ) ).toBe(
				'default value'
			);
		} );

		it( 'should coerce non-string values to strings', () => {
			const result = {
				result: {
					number: { name: 'number', type: 'number', value: 42 },
					boolean: { name: 'boolean', type: 'boolean', value: true },
				},
				uuid: '0',
			};

			expect( getRemoteDataResultValue( result, 'number' ) ).toBe( '42' );
			expect( getRemoteDataResultValue( result, 'boolean' ) ).toBe( 'true' );
		} );
	} );

	describe( 'getFirstRemoteDataResultValueByType', () => {
		it( 'should get the first remote data result value by type', () => {
			const result = {
				result: {
					title: { name: 'title', type: 'string', value: 'Title 1' },
					summary1: { name: 'summary', type: 'string', value: 'Summary 1' },
					summary2: { name: 'ID', type: 'id', value: 123 },
				},
				uuid: '0',
			};

			expect( getFirstRemoteDataResultValueByType( result, 'string' ) ).toBe( 'Title 1' );
			expect( getFirstRemoteDataResultValueByType( result, 'id' ) ).toBe( '123' );
			expect( getFirstRemoteDataResultValueByType( result, 'number' ) ).toBe( '' );
			expect( getFirstRemoteDataResultValueByType( result, 'number', 'default value' ) ).toBe(
				'default value'
			);
		} );
	} );

	describe( 'migrateRemoteData', () => {
		it( 'should migrate remote data', () => {
			// @ts-expect-error Coercing invalid data for function that migrates invalid data
			const remoteData = {
				queryInput: { title: 'Title 1' },
				results: [
					{
						result: {
							id: 1,
							title: 'Title 1',
						},
					},
					{
						result: {
							id: 2,
							title: 'Title 2',
						},
					},
				],
			} as RemoteData;

			const migrated = migrateRemoteData( remoteData );

			expect( migrated ).toEqual( {
				queryInputs: [ { title: 'Title 1' } ],
				results: [
					{
						result: {
							id: { name: 'id', type: 'string', value: 1 },
							title: { name: 'title', type: 'string', value: 'Title 1' },
						},
						uuid: '0',
					},
					{
						result: {
							id: { name: 'id', type: 'string', value: 2 },
							title: { name: 'title', type: 'string', value: 'Title 2' },
						},
						uuid: '1',
					},
				],
			} );
		} );

		it( 'should handle undefined remote data', () => {
			expect( migrateRemoteData( undefined ) ).toBeUndefined();
		} );
	} );
} );
