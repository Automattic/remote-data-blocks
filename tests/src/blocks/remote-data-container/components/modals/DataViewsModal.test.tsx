import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import apiFetch from '@wordpress/api-fetch';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '@/dataviews';
import { EditErrorBoundary } from '@/blocks/remote-data-container/components/EditErrorBoundary';
import { DataViewsModal } from '@/blocks/remote-data-container/components/modals/DataViewsModal';

vi.mock( '@wordpress/editor', () => ( { store: {} } ) );
vi.mock( '@wordpress/data', async importOriginal => ( {
	...( await importOriginal< typeof import('@wordpress/data') >() ),
	select: () => ( { getCurrentPostId: () => 1 } ),
} ) );
vi.mock( '@wordpress/api-fetch', () => ( { default: vi.fn() } ) );
vi.mock( '@/blocks/remote-data-container/utils/tracks', () => ( { sendTracksEvent: vi.fn() } ) );
vi.mock( '@/utils/localized-block-data', () => ( {
	getRestUrl: () => '/test',
	getBlockDataSourceType: () => 'test',
	getBlockConfig: ( blockName: string ) => ( {
		selectors: [
			{ query_key: 'display', inputs: [ { slug: 'title', type: 'string', required: true } ] },
			{
				query_key: 'list',
				inputs: [
					{
						slug: 'search',
						type: 'ui:search_input',
						required: blockName.startsWith( 'test/required' ),
					},
					...getPaginationInputs( blockName ),
				],
			},
		],
	} ),
} ) );

function getPaginationInputs( blockName: string ) {
	if ( blockName.includes( 'cursor' ) ) {
		return [
			{ slug: 'after', type: 'ui:pagination_cursor_next' },
			{ slug: 'before', type: 'ui:pagination_cursor_previous' },
		];
	}
	return [ { slug: 'page', type: 'ui:pagination_page' } ];
}

const fetchMock = vi.mocked( apiFetch );
let instance = 0;

function lastQueryInput() {
	const request = fetchMock.mock.lastCall?.[ 0 ]?.data as RemoteDataApiRequest | undefined;
	return request?.query_inputs[ 0 ];
}

async function openModal( required: boolean, mode = 'page' ) {
	const user = userEvent.setup();
	const onSelect = vi.fn();
	const blockName = `test/${ required ? 'required' : 'optional' }-${ mode }-${ instance++ }`;
	render(
		<EditErrorBoundary blockTitle="Test chooser">
			<DataViewsModal
				blockName={ blockName }
				onSelect={ onSelect }
				queryKey="list"
				title="Chooser"
			/>
		</EditErrorBoundary>
	);
	await user.click( screen.getByRole( 'button', { name: 'Select items' } ) );
	const modal = within( screen.getByRole( 'dialog', { name: 'Chooser' } ) );
	return { user, modal, onSelect };
}

function rowResponse(
	request: RemoteDataApiRequest,
	title: string,
	pagination: RemoteDataPagination,
	uuid = title
) {
	return {
		status: 200,
		body: {
			block_name: request.block_name,
			query_key: request.query_key,
			query_inputs: request.query_inputs,
			results: [ { uuid, result: { title: { name: 'Title', type: 'title', value: title } } } ],
			pagination,
		},
	};
}

function respondWithRows( newIdPerResponse = false ) {
	let response = 0;
	fetchMock.mockImplementation( options => {
		const request = options?.data as RemoteDataApiRequest;
		const { page = 1, search } = request.query_inputs[ 0 ] ?? {};
		const title =
			typeof search === 'string' && search ? `${ search } result` : `Row ${ Number( page ) }`;
		return Promise.resolve(
			rowResponse(
				request,
				title,
				{
					type: 'PAGE',
					per_page: 1,
					total_items: 2,
					input_variable_targets: { page: 'page' },
					input_variables:
						Number( page ) === 1 ? { next_page: { page: 2 } } : { previous_page: { page: 1 } },
				},
				newIdPerResponse ? `${ title }-${ response++ }` : title
			)
		);
	} );
}

function respondWithCursorRows() {
	fetchMock.mockImplementation( options => {
		const request = options?.data as RemoteDataApiRequest;
		const { after, before } = request.query_inputs[ 0 ] ?? {};
		if ( after && before ) {
			return Promise.reject( new Error( 'Pagination requests must use one cursor direction' ) );
		}

		const number = Number( after ?? before ?? 1 );
		return Promise.resolve(
			rowResponse( request, `Row ${ number }`, {
				type: 'CURSOR',
				per_page: 1,
				input_variable_targets: {},
				input_variables: {
					next_page: number < 3 ? { after: String( number + 1 ) } : undefined,
					previous_page: number > 1 ? { before: String( number - 1 ) } : undefined,
				},
			} )
		);
	} );
}

function deferFailure() {
	let failRequest!: ( error: Error ) => void;
	fetchMock.mockImplementationOnce(
		() => new Promise( ( _resolve, reject ) => ( failRequest = reject ) )
	);
	return ( message: string ) => act( async () => failRequest( new Error( message ) ) );
}

describe( 'DataViewsModal', () => {
	afterEach( () => {
		fetchMock.mockReset();
		vi.restoreAllMocks();
	} );

	it( 'discards the pending first required search when it is cleared', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => {} );
		respondWithRows();
		const failRequest = deferFailure();
		const { user, modal } = await openModal( true );
		const search = modal.getByRole( 'searchbox', { name: 'Search' } );
		expect( fetchMock ).not.toHaveBeenCalled();
		await user.type( search, 'Herb' );
		await waitFor( () => expect( lastQueryInput()?.search ).toBe( 'Herb' ), { timeout: 3000 } );
		await user.clear( search );
		// The view reports the edit after its own debounce; the failure arrives later.
		await act( () => new Promise( resolve => setTimeout( resolve, 400 ) ) );
		await failRequest( 'Cancelled search failed' );

		expect( screen.getByRole( 'dialog', { name: 'Chooser' } ) ).toBeVisible();
		expect( modal.getByRole( 'button', { name: 'Select items' } ) ).toBeDisabled();
		expect( fetchMock ).toHaveBeenCalledTimes( 1 );
		await user.type( search, 'Fern' );
		expect( await modal.findByText( 'Fern result' ) ).toBeVisible();
		expect( lastQueryInput()?.search ).toBe( 'Fern' );
	} );

	it( 'reports a failure from the current required search', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => {} );
		const failRequest = deferFailure();
		const { user, modal } = await openModal( true );
		await user.type( modal.getByRole( 'searchbox', { name: 'Search' } ), 'Herb' );
		await waitFor( () => expect( fetchMock ).toHaveBeenCalledTimes( 1 ) );
		await failRequest( 'Current search failed' );
		await user.click( screen.getByRole( 'button', { name: 'Show error details' } ) );
		expect( screen.getByText( 'Current search failed' ) ).toBeVisible();
	} );

	it( 'sends only the requested cursor when navigating backwards', async () => {
		respondWithCursorRows();
		const { modal, user } = await openModal( false, 'cursor' );
		await modal.findByRole( 'row', { name: /Row 1/ } );
		await user.click( modal.getByRole( 'button', { name: 'Next page' } ) );
		await modal.findByRole( 'row', { name: /Row 2/ } );
		await user.click( modal.getByRole( 'button', { name: 'Previous page' } ) );
		await modal.findByRole( 'row', { name: /Row 1/ } );
	} );

	it( 'keeps a row selected when it is fetched again with a new uuid', async () => {
		respondWithRows( true );
		const { user, modal, onSelect } = await openModal( false );
		const checkbox = async ( name: string ) =>
			within( await modal.findByRole( 'row', { name: new RegExp( name ) } ) ).getByRole(
				'checkbox'
			);
		await user.click( await checkbox( 'Row 1' ) );
		await user.click( modal.getByRole( 'button', { name: 'Next page' } ) );
		await checkbox( 'Row 2' );
		await user.click( modal.getByRole( 'button', { name: 'Previous page' } ) );
		expect( await checkbox( 'Row 1' ) ).toBeChecked();
		await user.click( modal.getByRole( 'button', { name: 'Select items' } ) );
		expect( onSelect ).toHaveBeenCalledWith( [ { title: 'Row 1' } ] );
	} );

	it( 'clears selections from every page via the footer', async () => {
		respondWithRows();
		const { user, modal, onSelect } = await openModal( false );
		const checkbox = async ( name: string ) =>
			within( await modal.findByRole( 'row', { name: new RegExp( name ) } ) ).getByRole(
				'checkbox'
			);
		await user.click( await checkbox( 'Row 1' ) );
		await user.click( modal.getByRole( 'button', { name: 'Next page' } ) );
		const secondRow = await checkbox( 'Row 2' );
		await user.click( secondRow );
		const submit = modal.getByRole( 'button', { name: 'Select items' } );
		expect( submit ).toBeEnabled();
		const clear = modal.getByRole( 'button', { name: 'Clear selection' } );
		await user.click( clear );
		await user.click( submit );
		expect( onSelect ).not.toHaveBeenCalled();
		expect( submit ).toBeDisabled();
		expect( clear ).toBeDisabled();
		expect( secondRow ).not.toBeChecked();
		await user.click( modal.getByRole( 'button', { name: 'Previous page' } ) );
		expect( await checkbox( 'Row 1' ) ).not.toBeChecked();
	} );
} );
