import { sanitizeRichHtml, stripHtmlTags } from './sanitize-html.helper';

describe( 'sanitize-html.helper', (): void => {
	it( 'convierte texto plano en párrafos escapados', (): void => {
		const result: string = sanitizeRichHtml( 'Linea 1\nLinea 2\n\n<50% dto>' );
		expect( result ).toBe( '<p>Linea 1<br />Linea 2</p><p>&lt;50% dto&gt;</p>' );
	});

	it( 'bloquea XSS por etiquetas script anidadas', (): void => {
		const payload: string = '<p>Hola</p><scr<script></script>ipt>alert(1)</script>';
		const result: string  = sanitizeRichHtml( payload );

		expect( result ).not.toContain( '<script' );
		expect( result ).toContain( '<p>Hola</p>' );
	});

	it( 'permite enlaces seguros con rel y target forzados y bloquea javascript:', (): void => {
		const safe: string   = sanitizeRichHtml( '<a href="https://example.com">Link</a>' );
		const unsafe: string = sanitizeRichHtml( '<a href="javascript:alert(1)">Mal</a>' );

		expect( safe ).toBe( '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Link</a>' );
		expect( unsafe ).not.toContain( 'javascript:' );
		expect( unsafe ).toBe( 'Mal' );
	});

	it( 'conserva colspan/rowspan numéricos mayores a 1 en celdas', (): void => {
		const html: string   = '<table><tr><td colspan="2" rowspan="1" onclick="alert(1)">Celda</td></tr></table>';
		const result: string = sanitizeRichHtml( html );

		expect( result ).toBe( '<table><tr><td colspan="2">Celda</td></tr></table>' );
	});

	it( 'stripHtmlTags devuelve texto plano limpio', (): void => {
		expect( stripHtmlTags( '<p>Hola<br /><strong>Mundo</strong></p>' ) ).toBe( 'Hola Mundo' );
		expect( stripHtmlTags( '<script>alert(1)</script>' ) ).toBe( '' );
	});
});
