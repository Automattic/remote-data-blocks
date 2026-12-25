import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { ItemListField } from '@/blocks/remote-data-container/components/item-list/ItemListField';
import {
	ID_FIELD_TYPES,
	IMAGE_URL_FIELD_TYPES,
} from '@/blocks/remote-data-container/config/constants';
import { getRemoteDataResultValue } from '@/utils/remote-data';

import type { Action, View } from '@wordpress/dataviews/wp';

export interface ItemListProps {
	blockName: string;
	getItemId: ( item: RemoteDataApiResult ) => string;
	hasNextPage: boolean;
	loading: boolean;
	onSelect?: ( results: RemoteDataApiResult[] ) => void;
	onSelectField?: ( data: FieldSelection, fieldValue: string ) => void;
	page: number;
	perPage?: number;
	results?: RemoteDataApiResult[];
	resetPage: () => void;
	searchInput: string;
	selectionIds: string[];
	setPage: ( newPage: number ) => void;
	setPerPage: ( newPerPage: number ) => void;
	setSearchInput: ( newValue: string ) => void;
	setSelectionIds: ( ids: string[] ) => void;
	supportsSearch: boolean;
	supportsPagination: boolean;
	totalItems?: number;
	totalPages?: number;
}

export function ItemList( props: ItemListProps ) {
	const {
		blockName,
		getItemId,
		hasNextPage,
		loading,
		onSelect,
		onSelectField,
		page,
		perPage,
		results = [],
		resetPage,
		searchInput,
		selectionIds,
		setPage,
		setPerPage,
		setSearchInput,
		setSelectionIds,
		supportsSearch,
		supportsPagination,
		totalItems,
		totalPages,
	} = props;
	const { DataViews, filterSortAndPaginate } = window.LockedPrivateDataViews;

	// Get fields from the first result, if present.
	const firstResult = results?.[ 0 ]?.result ?? {};

	// Filter out ID fields from columns.
	const fieldNames: string[] = Object.entries( firstResult )
		.filter( ( [ _slug, data ] ) => ! ID_FIELD_TYPES.includes( data.type ) )
		.map( ( [ slug ] ) => slug );

	// Find title field from by checking type
	const titleField = Object.entries( firstResult ).find(
		( [ _slug, data ] ) => data.type === 'title'
	)?.[ 0 ];

	// Find media field from availableBindings by checking type
	const mediaField = Object.entries( firstResult ).find( ( [ _slug, data ] ) =>
		IMAGE_URL_FIELD_TYPES.includes( data.type )
	)?.[ 0 ];

	const fields = fieldNames.map( field => ( {
		id: field,
		label: firstResult[ field ]?.name ?? field,
		enableGlobalSearch: true,
		getValue: ( { item }: { item: RemoteDataApiResult } ) =>
			getRemoteDataResultValue( item, field ),
		render: ( { item }: { item: RemoteDataApiResult } ) => (
			<ItemListField
				blockName={ blockName }
				field={ field }
				item={ item }
				mediaField={ mediaField }
				onSelectField={ onSelectField }
			/>
		),
		// Sorting a remotely paginated response would only reorder the current page.
		enableSorting: ! supportsPagination && field !== mediaField,
	} ) );

	// Calculate a default perPage value and avoid setting it to 0.
	const defaultPerPage = perPage ?? Math.max( results.length, 10 );

	// hide media and title fields from table view if defined to avoid duplication
	const tableFields = fieldNames.filter( field => field !== mediaField && field !== titleField );

	const [ view, setView ] = useState< View >( {
		type: 'table' as const,
		perPage: defaultPerPage,
		page,
		search: searchInput,
		fields: tableFields,
		filters: [],
		layout: {},
		titleField,
		mediaField,
	} );

	useEffect( () => {
		setView( currentView => ( {
			...currentView,
			perPage: perPage ?? currentView.perPage,
			fields: tableFields,
			mediaField,
			titleField,
		} ) );
	}, [ [ mediaField, titleField, ...tableFields ].join( ';' ), perPage ] );

	function onChangeView( newView: View ) {
		const newSearchInput = newView.search ?? '';
		// A new search must start at page one and discard any cursor from the previous query.
		const nextView = newSearchInput !== searchInput ? { ...newView, page: 1 } : newView;
		if ( newSearchInput !== searchInput ) {
			resetPage();
		} else {
			setPage( nextView.page ?? 1 );
		}
		setPerPage( newView.perPage ?? defaultPerPage );
		setSearchInput( newSearchInput );
		setView( nextView );
	}

	const defaultLayouts = mediaField
		? {
				table: {},
				grid: {},
		  }
		: { table: {} };
	// DataViews expects sorted data; search and pagination are already handled by the query.
	const { data: sortedResults } = filterSortAndPaginate(
		results,
		{ ...view, page: 1, perPage: Math.max( results.length, 1 ), search: '', filters: [] },
		fields
	);

	const chooseItemAction = {
		id: 'choose',
		// Matches v1.8.0: the label is empty and "Choose" is passed through `icon`.
		icon: <>{ __( 'Choose' ) }</>,
		isPrimary: true,
		label: '',
		callback: ( items: RemoteDataApiResult[] ) => {
			onSelect?.( items );
		},
		supportsBulk: true,
	};

	// Only show the action if onSelect is defined and there are results.
	let actions: Action< RemoteDataApiResult >[] = [];
	if ( onSelect && results?.length ) {
		actions = [ chooseItemAction ];
	}

	return (
		<>
			<DataViews< RemoteDataApiResult >
				actions={ actions }
				data={ sortedResults }
				defaultLayouts={ defaultLayouts }
				fields={ fields }
				getItemId={ getItemId }
				isLoading={ loading || ! results }
				isItemClickable={ () => true }
				onChangeSelection={ setSelectionIds }
				onChangeView={ onChangeView }
				paginationInfo={ {
					totalItems: totalItems ?? results.length,
					totalPages: totalPages ?? ( hasNextPage ? page + 1 : Math.max( 1, page ) ),
				} }
				search={ supportsSearch }
				selection={ selectionIds }
				view={ { ...view, page } }
			/>
		</>
	);
}
