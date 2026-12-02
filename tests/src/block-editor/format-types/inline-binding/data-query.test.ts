import { create, registerFormatType, toHTMLString } from '@wordpress/rich-text';
import { beforeAll, describe, expect, it } from 'vitest';

import {
	formatName,
	formatTypeSettings,
} from '@/block-editor/format-types/inline-binding/settings';
import {
	parseDataQuery,
	serializeDataQuery,
} from '@/block-editor/format-types/inline-binding/utils/data-query';

const ENTITY_TEXT =
	'Tom &amp; Jerry said &quot;hi&quot; &#34;x&#34; &#x22;y&#x22; a&#92;b&#10;c &lt;3 &gt;';
const HARD_TEXT = `He said "hello" & it's <b>fine</b> > \\ \n done`;

function buildQuery( title: string, alt: string ): Partial< FieldSelection > {
	return {
		remoteData: {
			blockName: 'remote-data-blocks/test',
			queryInputs: [ { title, html: `<img alt="${ alt }" src="x.png">` } ],
		},
		selectedField: 'title',
		type: 'field',
	} as unknown as Partial< FieldSelection >;
}

/** Serialize an inline field the way the editor does when a post is saved. */
function toSavedHtml( dataQuery: string ): string {
	return toHTMLString( {
		value: {
			formats: [],
			replacements: [
				{ type: formatName, attributes: { 'data-query': dataQuery }, innerHTML: 'Fallback' },
			],
			text: '\ufffc',
		},
	} );
}

/** Mimic the PHP front end: take the raw attribute and decode entities once. */
function decodeOnceLikePhp( savedHtml: string ): string {
	const raw = /data-query="([^"]*)"/.exec( savedHtml )?.[ 1 ] ?? '';
	return raw
		.replace( /&quot;/g, '"' )
		.replace( /&lt;/g, '<' )
		.replace( /&gt;/g, '>' )
		.replace( /&amp;/g, '&' );
}

/** Mimic the editor reading saved content: the HTML parser decodes the attribute. */
function readAttributeLikeEditor( savedHtml: string ): string | undefined {
	const value = create( { html: savedHtml } );
	return value.replacements[ 0 ]?.attributes?.[ 'data-query' ];
}

describe( 'inline binding data-query encoding', () => {
	beforeAll( () => {
		// The format settings are typed as WPFormat, which registerFormatType does not accept.
		registerFormatType( formatName, formatTypeSettings as never );
	} );

	it.each( [
		[ 'entity text', ENTITY_TEXT ],
		[ 'quotes, brackets and control characters', HARD_TEXT ],
	] )( 'survives save, front end decode and editor read for %s', ( _name, text ) => {
		const data = buildQuery( text, text );
		const saved = toSavedHtml( serializeDataQuery( data ) );

		expect( JSON.parse( decodeOnceLikePhp( saved ) ) ).toEqual( data );
		expect( parseDataQuery( readAttributeLikeEditor( saved ) ) ).toEqual( data );
	} );

	it( 'is stable when the editor re-serializes content it read back', () => {
		const data = buildQuery( ENTITY_TEXT, ENTITY_TEXT );
		const saved = toSavedHtml( serializeDataQuery( data ) );
		const resaved = toSavedHtml( readAttributeLikeEditor( saved ) as string );

		expect( resaved ).toBe( saved );
	} );

	it( 'keeps the attribute value safe inside a double-quoted attribute', () => {
		const payload = `" onmouseover="alert(1)" x='<script>alert(1)</script>'>`;
		const dataQuery = serializeDataQuery( buildQuery( payload, payload ) );
		const saved = toSavedHtml( dataQuery );

		expect( saved ).toMatch(
			/^<remote-data-blocks-inline-field data-query="[^"]*">Fallback<\/remote-data-blocks-inline-field>$/
		);
		expect( saved.match( /data-query="([^"]*)"/ )?.[ 1 ] ).not.toMatch( /[<>]/ );
		expect( create( { html: saved } ).replacements[ 0 ]?.attributes ).toEqual( {
			'data-query': dataQuery,
		} );
	} );

	it( 'leaves ordinary values identical to JSON.stringify', () => {
		const data = buildQuery( 'Sunny', 'plain' );

		expect( serializeDataQuery( data ) ).toBe( JSON.stringify( data ) );
	} );

	it( 'still reads content saved with the previous encoding', () => {
		const data = buildQuery( 'He said hello', 'plain' );
		const legacy = toSavedHtml( JSON.stringify( data ) );

		expect( parseDataQuery( readAttributeLikeEditor( legacy ) ) ).toEqual( data );
		expect( JSON.parse( decodeOnceLikePhp( legacy ) ) ).toEqual( data );
	} );

	it( 'returns null for empty or invalid values', () => {
		expect( parseDataQuery( undefined ) ).toBeNull();
		expect( parseDataQuery( '{"a":"&quot;"' ) ).toBeNull();
	} );
} );
