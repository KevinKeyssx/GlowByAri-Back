import {
	generateProductSlug,
	normalizeVariantImages,
	resolveProductImageUrl,
} from './variant-image.helper';
import { ENVS } from '../../config/envs';

describe( 'variant-image.helper', (): void => {
	it( 'trunca baseSlug a máximo 60 caracteres + sufijo hex', (): void => {
		const longName: string = 'Polera oversize de algodon organico premium edicion limitada coleccion verano 2026';
		const slug: string     = generateProductSlug( longName );
		const parts: string[]  = slug.split( '-' );
		const suffix: string   = parts.pop() || '';
		const baseSlug: string = parts.join( '-' );

		expect( suffix ).toMatch( /^[a-f0-9]{8}$/ );
		expect( baseSlug.length ).toBeLessThanOrEqual( 60 );
		expect( `${ ENVS.FILE_MANAGER.FOLDER }|products|${ slug }`.length ).toBeLessThanOrEqual( 100 );
	});

	it( 'normaliza exactamente una imagen como principal ordenada por position', (): void => {
		const normalized = normalizeVariantImages([
			{ position : 2, isPrimary : false },
			{ position : 0, isPrimary : false },
			{ position : 1, isPrimary : true },
		]);

		expect( normalized.map( ( i ) => i.position ) ).toEqual( [ 0, 1, 2 ] );
		expect( normalized.filter( ( i ) => i.isPrimary ).length ).toBe( 1 );
		expect( normalized[ 1 ].isPrimary ).toBe( true );
	});

	it( 'resuelve URL relativa usando CLOUDINARY_BASE_URL, folder y slug', (): void => {
		const resolved: string = resolveProductImageUrl( 'foto.avif', 'polera-1234abcd' );
		expect( resolved ).toBe( `${ ENVS.CLOUDINARY_BASE_URL }/${ ENVS.FILE_MANAGER.FOLDER }/products/polera-1234abcd/foto.avif` );
		expect( resolveProductImageUrl( 'https://cdn.example.com/a.avif', 'polera-1234abcd' ) ).toBe( 'https://cdn.example.com/a.avif' );
	});
});
