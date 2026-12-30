import { Injectable, Logger, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { MOCK_SIZES, MOCK_SUBCATEGORY_SIZES }          from './data/sizes';
import { MOCK_CATEGORIES, MOCK_SUBCATEGORIES }         from './data/categories';
import { MOCK_ATTRIBUTE_DEFS, MOCK_ATTRIBUTE_OPTIONS } from './data/attributes';
import { PrismaService }                               from '../prisma/prisma.service';
import { ENVS }                                        from '../config/envs';
import { MOCK_BRANDS }                                 from './data/brands';
import { MOCK_COLORS }                                 from './data/colors';
import { MOCK_PRODUCTS }                               from './data/products';
import { MOCK_VARIANTS }                               from './data/variants';
import { MOCK_IMAGES }                                 from './data/images';
import { MOCK_VARIANT_IMAGES }                         from './data/variant-images';
import { MOCK_PRODUCT_ATTRIBUTES }                     from './data/product-attributes';
import { MOCK_USERS }                                  from './data/users';

export interface SeedResult {
	success   : boolean;
	message   : string;
	timestamp : string;
	details?  : {
		brands               : number;
		categories           : number;
		subcategories        : number;
		attributeDefinitions : number;
		attributeOptions     : number;
		colors               : number;
		sizes                : number;
		subcategorySizes     : number;
		products             : number;
		variants             : number;
		images               : number;
		variantImages        : number;
		productAttributes    : number;
	};
}

export interface UserSeedResult {
	success   : boolean;
	message   : string;
	timestamp : string;
	details?  : {
		users : number;
	};
}

@Injectable()
export class SeedService {
	private readonly logger: Logger = new Logger( SeedService.name );

	constructor( private readonly prisma: PrismaService ) {}

	#checkEnvironment(): void {
		if ( ENVS.NODE_ENV !== 'development' && !ENVS.ENABLE_SEED ) {
			throw new ForbiddenException( 'Los servicios de seed están estrictamente deshabilitados fuera de desarrollo' );
		}
	}

	async #clearWithTx( tx: Prisma.TransactionClient ): Promise<void> {
		await tx.productAttribute.deleteMany();
		await tx.variantImage.deleteMany();
		await tx.productImage.deleteMany();
		await tx.productVariant.deleteMany();
		await tx.product.deleteMany();
		await tx.subcategorySize.deleteMany();
		await tx.size.deleteMany();
		await tx.color.deleteMany();
		await tx.attributeOption.deleteMany();
		await tx.attributeDefinition.deleteMany();
		await tx.subcategory.deleteMany();
		await tx.category.deleteMany();
		await tx.brand.deleteMany();
	}

	async clear(): Promise<SeedResult> {
		this.#checkEnvironment();
		this.logger.log( 'Iniciando limpieza de la base de datos...' );

		await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ): Promise<void> => {
			await this.#clearWithTx( tx );
		}, { timeout : 60_000 });

		this.logger.log( 'Limpieza completada con éxito.' );

		return {
			success   : true,
			message   : 'Base de datos vaciada con éxito',
			timestamp : new Date().toISOString(),
		};
	}

	async populate(): Promise<SeedResult> {
		this.#checkEnvironment();
		this.logger.log( 'Iniciando carga de datos de seed...' );

		const details = await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ) => {
			await this.#clearWithTx( tx );

			const brands           = await tx.brand.createMany({ data : MOCK_BRANDS });
			const categories       = await tx.category.createMany({ data : MOCK_CATEGORIES });
			const subcategories    = await tx.subcategory.createMany({ data : MOCK_SUBCATEGORIES });
			const attributeDefs    = await tx.attributeDefinition.createMany({ data : MOCK_ATTRIBUTE_DEFS });
			const attributeOpts    = await tx.attributeOption.createMany({ data : MOCK_ATTRIBUTE_OPTIONS });
			const colors           = await tx.color.createMany({ data : MOCK_COLORS });
			const sizes            = await tx.size.createMany({ data : MOCK_SIZES });
			const subcategorySizes = await tx.subcategorySize.createMany({ data : MOCK_SUBCATEGORY_SIZES });

			const mappedProducts = MOCK_PRODUCTS.map( ( p ) => ({
				...p,
				createdAt : new Date( p.createdAt ),
			}) );

			const products      = await tx.product.createMany({ data : mappedProducts });
			const variants      = await tx.productVariant.createMany({ data : MOCK_VARIANTS });
			const images        = await tx.productImage.createMany({ data : MOCK_IMAGES });
			const variantImages = await tx.variantImage.createMany({ data : MOCK_VARIANT_IMAGES });
			const productAttrs  = await tx.productAttribute.createMany({ data : MOCK_PRODUCT_ATTRIBUTES });

			return {
				brands               : brands.count,
				categories           : categories.count,
				subcategories        : subcategories.count,
				attributeDefinitions : attributeDefs.count,
				attributeOptions     : attributeOpts.count,
				colors               : colors.count,
				sizes                : sizes.count,
				subcategorySizes     : subcategorySizes.count,
				products             : products.count,
				variants             : variants.count,
				images               : images.count,
				variantImages        : variantImages.count,
				productAttributes    : productAttrs.count,
			};
		}, { timeout : 60_000 });

		this.logger.log( `Carga completada: ${ details.products } productos, ${ details.variants } variantes, ${ details.colors } colores, ${ details.sizes } tallas.` );

		return {
			success   : true,
			message   : 'Datos de prueba insertados con éxito',
			timestamp : new Date().toISOString(),
			details,
		};
	}

	async reset(): Promise<SeedResult> {
		return await this.populate();
	}

	async clearUsers(): Promise<UserSeedResult> {
		this.#checkEnvironment();
		this.logger.log( 'Iniciando limpieza de usuarios...' );

		const deleted = await this.prisma.user.deleteMany();

		this.logger.log( `Limpieza de usuarios completada: ${ deleted.count } eliminados.` );

		return {
			success   : true,
			message   : 'Usuarios eliminados con éxito',
			timestamp : new Date().toISOString(),
			details   : {
				users : deleted.count,
			},
		};
	}

	async populateUsers(): Promise<UserSeedResult> {
		this.#checkEnvironment();
		this.logger.log( 'Iniciando carga de usuarios de seed...' );

		const created = await this.prisma.user.createMany({
			data           : MOCK_USERS,
			skipDuplicates : true,
		});

		this.logger.log( `Carga de usuarios completada: ${ created.count } usuarios insertados.` );

		return {
			success   : true,
			message   : 'Usuarios de prueba insertados con éxito',
			timestamp : new Date().toISOString(),
			details   : {
				users : created.count,
			},
		};
	}

	async resetUsers(): Promise<UserSeedResult> {
		this.#checkEnvironment();
		const createdCount: number = await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ): Promise<number> => {
			await tx.user.deleteMany();
			const created = await tx.user.createMany({
				data           : MOCK_USERS,
				skipDuplicates : true,
			});
			return created.count;
		});

		return {
			success   : true,
			message   : 'Usuarios de prueba restablecidos con éxito',
			timestamp : new Date().toISOString(),
			details   : {
				users : createdCount,
			},
		};
	}
}
