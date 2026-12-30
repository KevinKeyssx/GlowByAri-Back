import { IsOptional, IsString, IsNumber, IsBoolean, IsInt, Min, Max } from 'class-validator';
import { Type, Transform } from 'class-transformer';

export class FilterProductsDto {
	@IsOptional()
	@IsString()
	query?: string;

	@IsOptional()
	@IsString()
	status?: 'ALL' | 'ACTIVE' | 'INACTIVE';

	@IsOptional()
	@IsString()
	categorySlug?: string;

	@IsOptional()
	@IsString()
	subcategorySlug?: string;

	@IsOptional()
	@Transform( ({ value }) => {
		if ( Array.isArray( value ) ) return value;
		if ( typeof value === 'string' && value.length > 0 ) return value.split( ',' );
		return [];
	} )
	genders?: string[];

	@IsOptional()
	@Transform( ({ value }) => {
		if ( Array.isArray( value ) ) return value;
		if ( typeof value === 'string' && value.length > 0 ) return value.split( ',' );
		return [];
	} )
	brandSlugs?: string[];

	@IsOptional()
	@Transform( ({ value }) => {
		if ( Array.isArray( value ) ) return value;
		if ( typeof value === 'string' && value.length > 0 ) return value.split( ',' );
		return [];
	} )
	colorFamilies?: string[];

	@IsOptional()
	@Transform( ({ value }) => {
		if ( Array.isArray( value ) ) return value;
		if ( typeof value === 'string' && value.length > 0 ) return value.split( ',' );
		return [];
	} )
	sizes?: string[];

	@IsOptional()
	@Type( () => Number )
	@IsNumber()
	priceMin?: number;

	@IsOptional()
	@Type( () => Number )
	@IsNumber()
	priceMax?: number;

	@IsOptional()
	@Transform( ({ value }): Record<string, string[]> => {
		let parsed: unknown = value;

		if ( typeof value === 'string' ) {
			try {
				parsed = JSON.parse( value );
			} catch {
				return {};
			}
		}

		if ( typeof parsed !== 'object' || parsed === null || Array.isArray( parsed ) ) {
			return {};
		}

		const normalized: Record<string, string[]> = {};

		for ( const [ key, rawList ] of Object.entries( parsed as Record<string, unknown> ) ) {
			if ( !key.trim() || !Array.isArray( rawList ) ) {
				continue;
			}

			const cleanValues: string[] = rawList.filter(
				( item: unknown ): item is string => typeof item === 'string' && item.trim().length > 0,
			);

			if ( cleanValues.length > 0 ) {
				normalized[ key ] = cleanValues;
			}
		}

		return normalized;
	} )
	attributes?: Record<string, string[]>;

	@IsOptional()
	@Transform( ({ value }) => value === 'true' || value === true )
	@IsBoolean()
	onlyOnSale?: boolean;

	@IsOptional()
	@Transform( ({ value }) => value === 'true' || value === true )
	@IsBoolean()
	onlyInStock?: boolean;

	@IsOptional()
	@IsString()
	sort?: string;

	@IsOptional()
	@Type( () => Number )
	@IsInt()
	@Min( 1 )
	page?: number = 1;

	@IsOptional()
	@Type( () => Number )
	@IsInt()
	@Min( 1 )
	@Max( 120 )
	pageSize?: number = 24;
}
