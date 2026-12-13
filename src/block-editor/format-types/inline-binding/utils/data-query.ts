/**
 * Serialize the `data-query` attribute of the inline binding format.
 *
 * The rich text serializer escapes `"` but deliberately leaves anything that already looks like an
 * entity (such as `&quot;`) alone, so entity text inside the record would be indistinguishable from
 * the escaped JSON quotes after saving and decode into invalid JSON. `&` is written as the JSON
 * escape `\u0026` instead, which keeps the attribute free of `&` so that it survives any number of
 * parse and serialize round trips, and is read back by `JSON.parse` and PHP `json_decode` alike.
 */
export function serializeDataQuery( data: Partial< FieldSelection > ): string {
	return JSON.stringify( data ).replace( /&/g, '\\u0026' );
}

export function parseDataQuery( dataQuery?: string ): FieldSelection | null {
	if ( ! dataQuery ) {
		return null;
	}

	try {
		return JSON.parse( dataQuery ) as FieldSelection;
	} catch ( _err ) {
		return null;
	}
}
