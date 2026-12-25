import { Button, Modal, __experimentalHStack as HStack } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { ItemList } from '@/blocks/remote-data-container/components/item-list/ItemList';
import { DISPLAY_QUERY_KEY } from '@/blocks/remote-data-container/config/constants';
import { useModalState } from '@/blocks/remote-data-container/hooks/useModalState';
import { useRemoteData } from '@/blocks/remote-data-container/hooks/useRemoteData';
import { sendTracksEvent } from '@/blocks/remote-data-container/utils/tracks';
import { getBlockConfig, getBlockDataSourceType } from '@/utils/localized-block-data';
import {
	createQueryInputsFromRemoteDataResults,
	getRemoteDataResultKey,
} from '@/utils/remote-data';

interface DataViewsModalProps {
	className?: string;
	blockName: string;
	headerImage?: string;
	onSelect?: ( data: RemoteDataQueryInput[] ) => void;
	onSelectField?: ( data: FieldSelection, fieldValue: string ) => void;
	queryKey: string;
	renderTrigger?: ( props: { onClick: () => void } ) => React.ReactNode;
	title?: string;
}

export const DataViewsModal: React.FC< DataViewsModalProps > = props => {
	const { className, blockName, onSelect, onSelectField, queryKey, renderTrigger, title } = props;

	const blockConfig = getBlockConfig( blockName );

	// Multi-selected items
	const [ selection, setSelection ] = useState< RemoteDataApiResult[] >( [] );

	const { close, isOpen, open } = useModalState();
	const {
		data,
		hasNextPage,
		loading,
		page,
		perPage,
		resetPage,
		searchInput,
		setPage,
		setPerPage,
		setSearchInput,
		supportsSearch,
		supportsPagination,
		totalItems,
		totalPages,
	} = useRemoteData( { blockName, fetchOnMount: true, queryKey } );

	// For selection, DataViews transacts only in IDs, so we derive a synthetic ID
	// from the values the display query takes as inputs and map it to the full result.
	// DataViews is only "aware" of the data it is rendering, so we keep track of
	// selections from previous result pages in the selection state.
	const keyFields =
		blockConfig?.selectors
			?.find( selector => selector.query_key === DISPLAY_QUERY_KEY )
			?.inputs.map( input => input.slug ) ?? [];
	const getResultId = ( result: RemoteDataApiResult ): string =>
		getRemoteDataResultKey( result, keyFields );
	const selectionIds = selection.map( getResultId );
	const allIdsFromCurrentPage = data?.results?.map( getResultId ) ?? [];

	// This value indicates whether the modal is being used to select an entire
	// item / result or just a specific field from the result.
	const supportsItemSelection = Boolean( onSelect );

	function setSelectionIds( ids: string[] ): void {
		const selectionIdsFromOtherPages = selectionIds.filter(
			id => ! allIdsFromCurrentPage.includes( id )
		);
		const newSelectionIds = Array.from(
			new Set< string >( [ ...selectionIdsFromOtherPages, ...ids ] )
		);
		const newSelection = newSelectionIds
			.map(
				id =>
					data?.results?.find( result => id === getResultId( result ) ) ??
					selection.find( result => id === getResultId( result ) ) ??
					null
			)
			.filter( ( result ): result is RemoteDataApiResult => result !== null );
		setSelection( newSelection );
	}

	function save( results: RemoteDataApiResult[] ): void {
		if ( ! supportsItemSelection || ! results.length ) {
			return;
		}

		onSelect?.( createQueryInputsFromRemoteDataResults( results ) );
		sendTracksEvent( 'add_block', {
			action: 'select_item',
			selected_option: 'search_from_list',
			data_source_type: getBlockDataSourceType( blockName ),
		} );
		close();
	}

	const modalClassName = [
		'rdb-dataviews-modal',
		className,
		supportsItemSelection ? 'rdb-dataviews-bulk-actions-modal' : null,
	]
		.filter( Boolean )
		.join( ' ' );

	const triggerElement = renderTrigger ? (
		renderTrigger( { onClick: open } )
	) : (
		<Button variant="primary" onClick={ open } __next40pxDefaultSize>
			{ __( 'Select items' ) }
		</Button>
	);

	return (
		<>
			{ triggerElement }
			{ isOpen && (
				<Modal
					className={ modalClassName }
					isFullScreen
					onRequestClose={ close }
					title={ blockConfig?.settings?.title ?? title }
				>
					<ItemList
						blockName={ blockName }
						getItemId={ getResultId }
						hasNextPage={ hasNextPage ?? false }
						loading={ loading }
						onSelect={ supportsItemSelection ? save : undefined }
						onSelectField={ onSelectField }
						page={ page }
						perPage={ perPage }
						results={ loading ? undefined : data?.results }
						resetPage={ resetPage }
						searchInput={ searchInput }
						selectionIds={ selectionIds }
						setPage={ setPage }
						setPerPage={ setPerPage }
						setSearchInput={ setSearchInput }
						setSelectionIds={ setSelectionIds }
						supportsSearch={ supportsSearch }
						supportsPagination={ supportsPagination }
						totalItems={ totalItems }
						totalPages={ totalPages }
					/>
					{ supportsItemSelection && ! loading && (
						<HStack
							className="rdb-dataviews-bulk-actions-footer__selection-total"
							justify="flex-end"
							spacing={ 3 }
						>
							<Button
								disabled={ selection.length === 0 }
								onClick={ () => setSelection( [] ) }
								variant="tertiary"
								isDestructive
								__next40pxDefaultSize
							>
								{ __( 'Clear selection' ) }
							</Button>
							<Button
								disabled={ selection.length === 0 }
								onClick={ () => save( selection ) }
								variant="primary"
								__next40pxDefaultSize
							>
								{ __( 'Select items' ) }
							</Button>
						</HStack>
					) }
				</Modal>
			) }
		</>
	);
};
