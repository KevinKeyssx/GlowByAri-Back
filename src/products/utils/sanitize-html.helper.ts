import * as sanitizeHtml from 'sanitize-html';

const HTML_TAG_DETECT_REGEX = /<[a-z][\s\S]*>/i;
const SAFE_RELATIVE_URL_REGEX = /^\/(?!\/)/;

const ALLOWED_TAGS: string[] = [
	'p',
	'br',
	'strong',
	'b',
	'em',
	'i',
	'u',
	's',
	'a',
	'ul',
	'ol',
	'li',
	'h2',
	'h3',
	'h4',
	'blockquote',
	'table',
	'thead',
	'tbody',
	'tfoot',
	'tr',
	'th',
	'td',
	'hr',
];

const escapeHtml = ( text: string ): string => {
	return text
		.replace( /&/g, '&amp;' )
		.replace( /</g, '&lt;' )
		.replace( />/g, '&gt;' );
};

const isSafeHref = ( rawHref: string ): boolean => {
	const trimmed: string = rawHref.trim();
	if ( !trimmed ) {
		return false;
	}

	if ( SAFE_RELATIVE_URL_REGEX.test( trimmed ) ) {
		return true;
	}

	return /^(?:https?:\/\/|mailto:)/i.test( trimmed );
};

const sanitizeTableCellAttrs = (
	tagName : string,
	attribs : sanitizeHtml.Attributes,
): sanitizeHtml.Tag => {
	const safeAttribs: sanitizeHtml.Attributes = {};

	if ( attribs.colspan ) {
		const colspanVal: number = Number( attribs.colspan );
		if ( Number.isInteger( colspanVal ) && colspanVal > 1 ) {
			safeAttribs.colspan = String( colspanVal );
		}
	}

	if ( attribs.rowspan ) {
		const rowspanVal: number = Number( attribs.rowspan );
		if ( Number.isInteger( rowspanVal ) && rowspanVal > 1 ) {
			safeAttribs.rowspan = String( rowspanVal );
		}
	}

	return {
		tagName,
		attribs : safeAttribs,
	};
};

export const stripHtmlTags = ( input: string | null | undefined ): string => {
	if ( !input ) {
		return '';
	}

	const withSpacing: string = input
		.replace( /<br\s*\/?>/gi, ' ' )
		.replace( /<\/(p|div|li|tr|td|th|h[1-6]|blockquote)>/gi, ' $&' );

	const stripped: string = sanitizeHtml( withSpacing, {
		allowedTags       : [],
		allowedAttributes : {},
		disallowedTagsMode: 'discard',
	});

	return stripped
		.replace( /&nbsp;/gi, ' ' )
		.replace( /\s+/g, ' ' )
		.trim();
};

export const sanitizeRichHtml = ( input: string | null | undefined ): string => {
	if ( !input ) {
		return '';
	}

	const trimmed: string = input.trim();
	if ( !trimmed ) {
		return '';
	}

	if ( !HTML_TAG_DETECT_REGEX.test( trimmed ) ) {
		return trimmed
			.split( /\n{2,}/ )
			.map( ( block: string ): string => `<p>${ escapeHtml( block.trim() ).replace( /\n/g, '<br />' ) }</p>` )
			.join( '' );
	}

	const sanitized: string = sanitizeHtml( trimmed, {
		allowedTags           : ALLOWED_TAGS,
		allowedAttributes     : {
			a  : [ 'href', 'target', 'rel' ],
			th : [ 'colspan', 'rowspan' ],
			td : [ 'colspan', 'rowspan' ],
		},
		allowedSchemes        : [ 'http', 'https', 'mailto' ],
		allowProtocolRelative : false,
		disallowedTagsMode    : 'discard',
		transformTags         : {
			a  : ( tagName: string, attribs: sanitizeHtml.Attributes ): sanitizeHtml.Tag => {
				const rawHref: string = ( attribs.href ?? '' ).trim();
				if ( !isSafeHref( rawHref ) ) {
					return {
						tagName : '',
						attribs : {},
					};
				}

				return {
					tagName,
					attribs : {
						href   : rawHref,
						target : '_blank',
						rel    : 'noopener noreferrer',
					},
				};
			},
			th : sanitizeTableCellAttrs,
			td : sanitizeTableCellAttrs,
		},
	});

	return sanitized.replace( /<br>/g, '<br />' ).replace( /<hr>/g, '<hr />' );
};
