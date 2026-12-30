import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';

import {
	Product,
	Gender,
	ColorFamily,
	Prisma,
} from '@prisma/client';

import { PrismaService }        from '../prisma/prisma.service';
import { ExportService, PdfCell } from '../common/export/export.service';
import {
	FileManagerService,
	FileManagerPartialUploadError,
	ResponeFileUpload,
}                               from '../common/file-manager/file-manager.service';
import { FilterProductsDto }    from './dto/filter-products.dto';
import {
	CreateProductDto,
	CreateVariantImageFileDto,
}                               from './dto/create-product.dto';
import { UpdateProductDto, UpdateProductVariantItemDto } from './dto/update-product.dto';
import {
	ProductVariantWithImages,
	ProductImagePoolItem,
	RawVariantImageInput,
	hydrateVariantImages,
	resolvePoolImages,
	normalizeVariantImages,
	extractImageFilename,
	generateProductSlug,
}                               from './utils/variant-image.helper';
import {
	SizeCandidate,
	validateSizesCompatibilityWithSubcategory,
}                               from './utils/subcategory-size.helper';
import {
	sanitizeRichHtml,
	stripHtmlTags,
}                               from './utils/sanitize-html.helper';


export interface ProductBrandSummary {
	id		: string;
	name	: string;
	slug	: string;
}


export interface ProductCategorySummary {
	id		: string;
	name	: string;
	slug	: string;
}


export interface ProductSubcategorySummary {
	id		: string;
	name	: string;
	slug	: string;
}


export interface ProductAttributeDefinitionSummary {
	id		: string;
	name	: string;
	slug	: string;
}


export interface ProductAttributeOptionSummary {
	id				: string;
	displayValue	: string;
	filterSlug		: string;
}


export interface ProductAttributeWithDetails {
	definition	: ProductAttributeDefinitionSummary | null;
	option		: ProductAttributeOptionSummary | null;
}


export interface ProductWithRelations {
	id					: string;
	name				: string;
	slug				: string;
	description			: string;
	gender				: Gender;
	basePrice			: number;
	discountPrice		: number | null;
	minEffectivePrice	: number;
	searchKeywords		: string[];
	isFeatured			: boolean;
	isActive			: boolean;
	createdAt			: Date;
	brand				: ProductBrandSummary;
	subcategory			: ProductSubcategorySummary | null;
	category			: ProductCategorySummary | null;
	variants			: ProductVariantWithImages[];
	images?				: ProductImagePoolItem[];
	attributes?			: ProductAttributeWithDetails[];
}


export interface RemoveProductImageResult {
	deleted	: boolean;
	imageId	: string;
}


export interface DeleteAllVariantsResult {
	productId				: string;
	deletedVariantsCount	: number;
	deletedImagesCount		: number;
}


export interface PaginatedProductsResponse {
	products	: ProductWithRelations[];
	totalCount	: number;
	totalPages	: number;
	page		: number;
	pageSize	: number;
}


export interface ProductExportFormattedItem {
	slug			: string;
	name			: string;
	gender			: string;
	category		: string;
	subcategory		: string;
	brand			: string;
	basePrice		: string;
	discountPrice	: string;
	stockTotal		: number;
	sizes			: string;
	colors			: string;
	isActive		: string;
	createdAt		: string;
}


interface RawHydratedVariant {
	id            : string;
	sku           : string;
	size          : { id : string; name : string; sortOrder : number };
	color         : { id : string; name : string; colorFamily : ColorFamily; hex : string };
	stock         : number;
	price         : number | null;
	discountPrice : number | null;
	images        : RawVariantImageInput[];
}


interface RawHydratedProductAttribute {
	option : {
		id           : string;
		displayValue : string;
		filterSlug   : string;
		definition   : ProductAttributeDefinitionSummary | null;
	} | null;
}


interface RawHydratedProduct {
	id                : string;
	name              : string;
	slug              : string;
	description       : string;
	gender            : Gender;
	basePrice         : number;
	discountPrice     : number | null;
	minEffectivePrice : number;
	searchKeywords    : string[];
	isFeatured        : boolean;
	isActive          : boolean;
	createdAt         : Date;
	brand             : ProductBrandSummary;
	subcategory       : {
		id       : string;
		name     : string;
		slug     : string;
		category : ProductCategorySummary | null;
	} | null;
	variants          : RawHydratedVariant[];
	images?           : ProductImagePoolItem[];
	attributes?       : RawHydratedProductAttribute[];
}


interface RawProductForExport {
	slug          : string;
	name          : string;
	gender        : Gender;
	basePrice     : number;
	discountPrice : number | null;
	isActive      : boolean;
	createdAt     : Date;
	brand         : { name : string } | null;
	subcategory   : {
		name     : string;
		category : { name : string } | null;
	} | null;
	variants      : {
		stock : number;
		size  : { name : string } | null;
		color : { name : string; colorFamily : ColorFamily } | null;
	}[];
}


@Injectable()
export class ProductsService {
	readonly #logger: Logger = new Logger( ProductsService.name );

	constructor(
		private readonly prisma: PrismaService,
		private readonly exportService: ExportService,
		private readonly fileManagerService: FileManagerService,
	) {}


	#mapProductToHydrated( p: RawHydratedProduct, includePool = false ): ProductWithRelations {
		const { images : poolImages, subcategory, attributes, ...rest } = p;

		const hydratedVariants: ProductVariantWithImages[] = ( p.variants || [] ).map( ( v: RawHydratedVariant ): ProductVariantWithImages => {
			const { primaryImage, images } = hydrateVariantImages( v.images || [], p.slug );

			return {
				...v,
				primaryImage,
				images,
			};
		});

		const hydrated: ProductWithRelations = {
			...rest,
			subcategory : subcategory
				? {
					id   : subcategory.id,
					name : subcategory.name,
					slug : subcategory.slug,
				}
				: null,
			category    : subcategory?.category ?? null,
			variants    : hydratedVariants,
		};

		if ( attributes !== undefined ) {
			hydrated.attributes = attributes.map( ( a: RawHydratedProductAttribute ): ProductAttributeWithDetails => ({
				definition : a.option?.definition ?? null,
				option     : a.option
					? {
						id           : a.option.id,
						displayValue : a.option.displayValue,
						filterSlug   : a.option.filterSlug,
					}
					: null,
			}) );
		}

		if ( includePool ) {
			hydrated.images = resolvePoolImages( poolImages || [], p.slug );
		}

		return hydrated;
	}


	#buildProductSelect( includePool = false, includeAttributes = false ): Prisma.ProductSelect {
		const selectConfig: Prisma.ProductSelect = {
			id					: true,
			name				: true,
			slug				: true,
			description			: true,
			gender				: true,
			basePrice			: true,
			discountPrice		: true,
			minEffectivePrice	: true,
			searchKeywords		: true,
			isFeatured			: true,
			isActive			: true,
			createdAt			: true,
			variants			: {
				orderBy	: {
					size	: { sortOrder: 'asc' },
				},
				select	: {
					id				: true,
					sku				: true,
					size			: {
						select	: {
							id			: true,
							name		: true,
							sortOrder	: true,
						},
					},
					color			: {
						select	: {
							id			: true,
							name		: true,
							colorFamily	: true,
							hex			: true,
						},
					},
					stock			: true,
					price			: true,
					discountPrice	: true,
					images			: {
						orderBy	: { position: 'asc' },
						select	: {
							position	: true,
							isPrimary	: true,
							image		: {
								select	: {
									id		: true,
									url		: true,
									altText	: true,
								},
							},
						},
					},
				},
			},
			brand				: {
				select	: {
					id		: true,
					name	: true,
					slug	: true,
				},
			},
			subcategory			: {
				select	: {
					id			: true,
					name		: true,
					slug		: true,
					category	: {
						select	: {
							id		: true,
							name	: true,
							slug	: true,
						},
					},
				},
			},
		};

		if ( includeAttributes ) {
			selectConfig.attributes = {
				select	: {
					option	: {
						select	: {
							id				: true,
							displayValue	: true,
							filterSlug		: true,
							definition		: {
								select	: {
									id		: true,
									name	: true,
									slug	: true,
								},
							},
						},
					},
				},
			};
		}

		if ( includePool ) {
			selectConfig.images = {
				orderBy	: { createdAt: 'asc' },
				select	: {
					id			: true,
					productId	: true,
					url			: true,
					altText		: true,
					createdAt	: true,
					updatedAt	: true,
				},
			};
		}

		return selectConfig;
	}


    #buildWhereClause( filters: FilterProductsDto ): Prisma.ProductWhereInput {
		const andConditions: Prisma.ProductWhereInput[] = [];

		if ( filters.status === 'ALL' ) {
			// No se aplica restricción sobre isActive
		} else if ( filters.status === 'INACTIVE' ) {
			andConditions.push({ isActive: false });
		} else {
			andConditions.push({ isActive: true });
		}

		if ( filters.query ) {
			const q = filters.query.trim();

            andConditions.push({
				OR	: [
					{ name: { contains: q, mode: 'insensitive' } },
					{ description: { contains: q, mode: 'insensitive' } },
					{ brand: { name: { contains: q, mode: 'insensitive' } } },
					{ subcategory: { name: { contains: q, mode: 'insensitive' } } },
					{ subcategory: { category: { name: { contains: q, mode: 'insensitive' } } } },
				],
			});
		}

		if ( filters.categorySlug ) {
			andConditions.push({
				subcategory	: {
					category	: {
						slug	: filters.categorySlug,
					},
				},
			});
		}

		if ( filters.subcategorySlug ) {
			andConditions.push({
				subcategory	: {
					slug	: filters.subcategorySlug,
				},
			});
		}

		if ( filters.genders && filters.genders.length > 0 ) {
			andConditions.push({
				gender	: {
					in	: filters.genders as Gender[],
				},
			});
		}

		if ( filters.brandSlugs && filters.brandSlugs.length > 0 ) {
			andConditions.push({
				brand	: {
					slug	: {
						in	: filters.brandSlugs,
					},
				},
			});
		}

		if ( filters.colorFamilies && filters.colorFamilies.length > 0 ) {
			const validFamiliesSet: Set<string> = new Set( Object.values( ColorFamily ) );
			const validFamilies: ColorFamily[] = filters.colorFamilies
				.map( ( f: string ): string => f.trim().toUpperCase() )
				.filter( ( f: string ): f is ColorFamily => validFamiliesSet.has( f ) );

			if ( validFamilies.length > 0 ) {
				andConditions.push({
					variants	: {
						some	: {
							color	: {
								colorFamily	: {
									in	: validFamilies,
								},
							},
						},
					},
				});
			}
		}

		if ( filters.sizes && filters.sizes.length > 0 ) {
			andConditions.push({
				variants	: {
					some	: {
						size	: {
							name	: {
								in	: filters.sizes,
							},
						},
						stock	: {
							gt	: 0,
						},
					},
				},
			});
		}

		if ( filters.priceMin !== undefined && filters.priceMin !== null ) {
			andConditions.push({
				minEffectivePrice	: {
					gte	: filters.priceMin,
				},
			});
		}

		if ( filters.priceMax !== undefined && filters.priceMax !== null ) {
			andConditions.push({
				minEffectivePrice	: {
					lte	: filters.priceMax,
				},
			});
		}

		if ( filters.onlyOnSale ) {
			andConditions.push({
				discountPrice	: {
					not	: null,
				},
			});
		}

		if ( filters.onlyInStock ) {
			andConditions.push({
				variants	: {
					some	: {
						stock	: {
							gt	: 0,
						},
					},
				},
			});
		}

		if ( filters.attributes && Object.keys( filters.attributes ).length > 0 ) {
			for ( const [ defSlug, values ] of Object.entries( filters.attributes ) ) {
				if ( !values || values.length === 0 ) continue;

				andConditions.push({
					attributes	: {
						some	: {
							option	: {
								filterSlug	: {
									in	: values,
								},
								definition	: {
									slug	: defSlug,
								},
							},
						},
					},
				});
			}
		}

		return {
			AND	: andConditions,
		};
	}


    #buildOrderBy( sort?: string ): Prisma.ProductOrderByWithRelationInput {
		switch ( sort ) {
			case 'precio-asc'	: return { minEffectivePrice: 'asc' };
			case 'precio-desc'	: return { minEffectivePrice: 'desc' };
			case 'nombre-asc'	: return { name: 'asc' };
			case 'nombre-desc'	: return { name: 'desc' };
			case 'recientes'	: return { createdAt: 'desc' };
			default				: return { isFeatured: 'desc' };
		}
	}


	async findAll( filters: FilterProductsDto ): Promise<PaginatedProductsResponse> {
		const pageSize: number = Math.min( 120, Math.max( 1, filters.pageSize || 24 ) );
		const page: number     = Math.max( 1, filters.page || 1 );
		const skip: number     = ( page - 1 ) * pageSize;
		const where            = this.#buildWhereClause( filters );
		const orderBy          = this.#buildOrderBy( filters.sort );

		const [ rawProducts, totalCount ] = await Promise.all([
			this.prisma.product.findMany({
				where,
				take	: pageSize,
				skip,
				orderBy,
				select	: this.#buildProductSelect( false, false ),
			}),
			this.prisma.product.count({ where }),
		]);

		const products = rawProducts.map( ( p ): ProductWithRelations => this.#mapProductToHydrated( p as unknown as RawHydratedProduct ) );
		const totalPages = Math.max( 1, Math.ceil( totalCount / pageSize ) );

		return {
			products,
			totalCount,
			totalPages,
			page,
			pageSize,
		};
	}


	async findBySlug( slug: string, includePool = false ): Promise<ProductWithRelations> {
		const rawProduct = await this.prisma.product.findFirst({
			where	: {
				OR	: [
					{ slug },
					{ id: slug },
				],
			},
			select	: this.#buildProductSelect( includePool, true ),
		});

		if ( !rawProduct ) {
			throw new NotFoundException( `Producto '${ slug }' no encontrado` );
		}

		return this.#mapProductToHydrated( rawProduct as unknown as RawHydratedProduct, includePool );
	}


	async findFeatured( limit = 8 ): Promise<ProductWithRelations[]> {
		const rawProducts = await this.prisma.product.findMany({
			where	: {
				isFeatured	: true,
				isActive	: true,
			},
			take	: limit,
			select	: this.#buildProductSelect( false, false ),
		});

		return rawProducts.map( ( p ): ProductWithRelations => this.#mapProductToHydrated( p as unknown as RawHydratedProduct ) );
	}


	async findOffers( limit = 8 ): Promise<ProductWithRelations[]> {
		const rawProducts = await this.prisma.product.findMany({
			where	: {
				discountPrice	: { not: null },
				isActive		: true,
			},
			take	: limit,
			select	: this.#buildProductSelect( false, false ),
		});

		return rawProducts.map( ( p ): ProductWithRelations => this.#mapProductToHydrated( p as unknown as RawHydratedProduct ) );
	}


	async #findProductByIdOrSlug( idOrSlug: string ): Promise<{ id: string; slug: string }> {
		const product = await this.prisma.product.findFirst({
			where	: {
				OR	: [
					{ id: idOrSlug },
					{ slug: idOrSlug },
				],
			},
			select	: {
				id		: true,
				slug	: true,
			},
		});

		if ( !product ) {
			throw new NotFoundException( `Producto '${ idOrSlug }' no encontrado` );
		}

		return product;
	}


	async #safeDeleteFolder( slug: string ): Promise<void> {
		try {
			await this.fileManagerService.deleteFolder( 'products', slug );
		} catch ( error ) {
			this.#logger.warn( `No se pudo limpiar la carpeta remota 'products/${ slug }': ${ error instanceof Error ? error.message : String( error ) }` );
		}
	}


	async #safeDeleteOneFile( slug: string, fileName: string ): Promise<void> {
		try {
			await this.fileManagerService.deleteOneFile( 'products', slug, fileName );
		} catch ( error ) {
			this.#logger.warn( `No se pudo limpiar el archivo remoto 'products/${ slug }/${ fileName }': ${ error instanceof Error ? error.message : String( error ) }` );
		}
	}


	async #safeDeleteFiles( slug: string, fileNames: string[] ): Promise<void> {
		if ( fileNames.length === 0 ) {
			return;
		}

		try {
			await this.fileManagerService.deleteFiles( 'products', slug, fileNames );
		} catch ( error ) {
			this.#logger.warn( `No se pudieron limpiar archivos remotos en 'products/${ slug }': ${ error instanceof Error ? error.message : String( error ) }` );
		}
	}


	async #uploadFilesStrict(
		files: Express.Multer.File[],
		slug: string,
		errorCode: string,
		cleanupMode: 'folder' | 'files',
	): Promise<string[]> {
		if ( files.length === 0 ) {
			return [];
		}

		let uploaded: ResponeFileUpload[];

		try {
			uploaded = await this.fileManagerService.uploadMultiple( files, 'products', slug );
		} catch ( error ) {
			if ( cleanupMode === 'folder' ) {
				await this.#safeDeleteFolder( slug );
			} else if ( error instanceof FileManagerPartialUploadError && error.uploadedSoFar.length > 0 ) {
				const partialFilenames: string[] = error.uploadedSoFar.map( ( u: ResponeFileUpload ): string => extractImageFilename( u.secure_url ) );
				await this.#safeDeleteFiles( slug, partialFilenames );
			}

			throw new BadRequestException({
				message	: 'No se pudieron procesar las imágenes del producto',
				code	: errorCode,
			});
		}

		if ( uploaded.length !== files.length ) {
			if ( uploaded.length > 0 ) {
				if ( cleanupMode === 'folder' ) {
					await this.#safeDeleteFolder( slug );
				} else {
					const partialFilenames: string[] = uploaded.map( ( u: ResponeFileUpload ): string => extractImageFilename( u.secure_url ) );
					await this.#safeDeleteFiles( slug, partialFilenames );
				}
			}

			throw new BadRequestException({
				message	: 'No se pudieron procesar las imágenes del producto',
				code	: errorCode,
			});
		}

		return uploaded.map( ( u: ResponeFileUpload ): string => extractImageFilename( u.secure_url ) );
	}


	async create(
		dto: CreateProductDto,
		files: Express.Multer.File[] = [],
	): Promise<ProductWithRelations> {
		const imagesMeta = dto.images || [];

		if ( imagesMeta.length !== files.length ) {
			throw new BadRequestException({
				message	: 'La cantidad de elementos en "data.images" debe coincidir exactamente con "files[]"',
				code	: 'FG-PROD-IMG-003',
			});
		}

		const tempIdIndexMap: Map<string, number> = new Map();

		imagesMeta.forEach( ( meta, idx: number ): void => {
			if ( tempIdIndexMap.has( meta.tempId ) ) {
				throw new BadRequestException({
					message	: `El tempId '${ meta.tempId }' está duplicado en "data.images"`,
					code	: 'FG-PROD-IMG-004',
				});
			}

			tempIdIndexMap.set( meta.tempId, idx );
		});

		const variantsInput = dto.variants || [];
		const comboSet: Set<string> = new Set();
		const colorIdSet: Set<string> = new Set();
		const sizeIdSet: Set<string> = new Set();

		for ( const variantDto of variantsInput ) {
			const comboKey: string = `${ variantDto.colorId }|${ variantDto.sizeId }`;

			if ( comboSet.has( comboKey ) ) {
				throw new BadRequestException({
					message	: `Combinación duplicada de color y talla en la variante '${ variantDto.sku }'`,
					code	: 'FG-PROD-VAR-001',
				});
			}

			comboSet.add( comboKey );
			colorIdSet.add( variantDto.colorId );
			sizeIdSet.add( variantDto.sizeId );

			for ( const img of variantDto.images || [] ) {
				if ( !tempIdIndexMap.has( img.tempId ) ) {
					throw new BadRequestException({
						message	: `El tempId '${ img.tempId }' en la variante '${ variantDto.sku }' no corresponde a ninguna imagen enviada`,
						code	: 'FG-PROD-IMG-005',
					});
				}
			}
		}

		if ( variantsInput.length > 0 ) {
			const [ validColors, validSizes ] = await Promise.all([
				this.prisma.color.findMany({
					where	: {
						id			: { in: Array.from( colorIdSet ) },
						isActive	: true,
					},
					select	: { id: true },
				}),
				this.prisma.size.findMany({
					where	: {
						id			: { in: Array.from( sizeIdSet ) },
						isActive	: true,
					},
					select	: { id: true, name: true },
				}),
			]);

			if ( validColors.length !== colorIdSet.size ) {
				throw new BadRequestException({
					message	: 'Uno o más colorId especificados en las variantes no existen o están inactivos',
					code	: 'FG-PROD-VAR-002',
				});
			}

			if ( validSizes.length !== sizeIdSet.size ) {
				throw new BadRequestException({
					message	: 'Uno o más sizeId especificados en las variantes no existen o están inactivos',
					code	: 'FG-PROD-VAR-003',
				});
			}

			const compatibility = await validateSizesCompatibilityWithSubcategory(
				this.prisma,
				dto.subcategoryId,
				validSizes,
			);

			if ( !compatibility.compatible ) {
				throw new BadRequestException({
					message	: `La(s) talla(s) (${ compatibility.incompatibleSizeNames.join( ', ' ) }) no están permitidas para la subcategoría '${ compatibility.subcategoryName }'`,
					code	: 'FG-PROD-VAR-004',
				});
			}
		} else {
			await validateSizesCompatibilityWithSubcategory( this.prisma, dto.subcategoryId, [] );
		}

		const slug: string = generateProductSlug( dto.name );
		const uploadedFilenames: string[] = await this.#uploadFilesStrict( files, slug, 'FG-PROD-IMG-001', 'folder' );

		const { images: _imagesMeta, variants, attributeOptionIds, ...productData } = dto;
		const sanitizedDescription: string = sanitizeRichHtml( productData.description );
		if ( !stripHtmlTags( sanitizedDescription ) ) {
			throw new BadRequestException({
				message : 'La descripción del producto no puede estar vacía',
				code    : 'FG-PROD-VAL-001',
			});
		}

		try {
			return await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ): Promise<ProductWithRelations> => {
				const createdProduct = await tx.product.create({
					data : {
						...productData,
						description : sanitizedDescription,
						slug,
					},
				});

				const createdImageIdByTempId: Map<string, string> = new Map();

				if ( uploadedFilenames.length > 0 ) {
					const createdImages = await tx.productImage.createManyAndReturn({
						data   : uploadedFilenames.map( ( filename: string, idx: number ) => ({
							productId : createdProduct.id,
							url       : filename,
							altText   : imagesMeta[ idx ].altText ?? null,
						}) ),
						select : {
							id  : true,
							url : true,
						},
					});

					const imageIdByUrl: Map<string, string> = new Map(
						createdImages.map( ( img ): [ string, string ] => [ img.url, img.id ] ),
					);

					for ( let idx: number = 0; idx < uploadedFilenames.length; idx++ ) {
						const imageId: string | undefined = imageIdByUrl.get( uploadedFilenames[ idx ] );
						if ( imageId ) {
							createdImageIdByTempId.set( imagesMeta[ idx ].tempId, imageId );
						}
					}
				}

				const variantImageRows: Prisma.VariantImageCreateManyInput[] = [];

				if ( variants && variants.length > 0 ) {
					const createdVariants = await tx.productVariant.createManyAndReturn({
						data   : variants.map( ({ images : _variantImages, ...variantData }) => ({
							...variantData,
							productId : createdProduct.id,
						}) ),
						select : {
							id  : true,
							sku : true,
						},
					});

					const variantIdBySku: Map<string, string> = new Map(
						createdVariants.map( ( v ): [ string, string ] => [ v.sku, v.id ] ),
					);

					for ( const variantDto of variants ) {
						const variantImagesInput = variantDto.images;
						const variantId: string | undefined = variantIdBySku.get( variantDto.sku );

						if ( !variantId || !variantImagesInput || variantImagesInput.length === 0 ) {
							continue;
						}

						const seenTempIds: Set<string> = new Set();
						const uniqueInputs: CreateVariantImageFileDto[] = variantImagesInput.filter( ( item ): boolean => {
							if ( seenTempIds.has( item.tempId ) ) {
								return false;
							}
							seenTempIds.add( item.tempId );
							return true;
						});

						const normalized = normalizeVariantImages( uniqueInputs );

						for ( const item of normalized ) {
							const imageId: string | undefined = createdImageIdByTempId.get( item.tempId );
							if ( imageId ) {
								variantImageRows.push({
									variantId,
									imageId,
									position  : item.position,
									isPrimary : item.isPrimary,
								});
							}
						}
					}
				}

				const relationInserts: Promise<Prisma.BatchPayload>[] = [];

				if ( variantImageRows.length > 0 ) {
					relationInserts.push(
						tx.variantImage.createMany({ data : variantImageRows }),
					);
				}

				if ( attributeOptionIds && attributeOptionIds.length > 0 ) {
					relationInserts.push(
						tx.productAttribute.createMany({
							data : attributeOptionIds.map( ( attributeOptionId: string ) => ({
								productId : createdProduct.id,
								attributeOptionId,
							}) ),
						}),
					);
				}

				if ( relationInserts.length > 0 ) {
					await Promise.all( relationInserts );
				}

				const fullProduct = await tx.product.findUnique({
					where  : { id : createdProduct.id },
					select : this.#buildProductSelect( true, true ),
				});

				if ( !fullProduct ) {
					throw new NotFoundException( 'No se pudo recuperar el producto recién creado' );
				}

				return this.#mapProductToHydrated( fullProduct as unknown as RawHydratedProduct, true );
			}, { maxWait : 10_000, timeout : 15_000 });
		} catch ( error ) {
			if ( uploadedFilenames.length > 0 ) {
				await this.#safeDeleteFolder( slug );
			}
			throw error;
		}
	}


	async getPoolImages( productIdOrSlug: string ): Promise<ProductImagePoolItem[]> {
		const product = await this.#findProductByIdOrSlug( productIdOrSlug );

		const images: ProductImagePoolItem[] = await this.prisma.productImage.findMany({
			where   : { productId : product.id },
			orderBy : { createdAt : 'asc' },
		});

		return resolvePoolImages( images, product.slug );
	}


	async addPoolImages(
		productIdOrSlug: string,
		files: Express.Multer.File[],
		altTexts: string[] = [],
	): Promise<ProductImagePoolItem[]> {
		const product = await this.#findProductByIdOrSlug( productIdOrSlug );

		if ( !files || files.length === 0 ) {
			throw new BadRequestException({
				message	: 'Debe enviar al menos un archivo de imagen en "files"',
				code	: 'FG-PROD-IMG-006',
			});
		}

		const uploadedFilenames: string[] = await this.#uploadFilesStrict( files, product.slug, 'FG-PROD-IMG-002', 'files' );

		try {
			const createdImages: ProductImagePoolItem[] = await this.prisma.productImage.createManyAndReturn({
				data : uploadedFilenames.map( ( filename: string, idx: number ) => ({
					productId : product.id,
					url       : filename,
					altText   : altTexts[ idx ] || null,
				}) ),
			});

			return resolvePoolImages( createdImages, product.slug );
		} catch ( error ) {
			await this.#safeDeleteFiles( product.slug, uploadedFilenames );
			throw error;
		}
	}


	async removePoolImage( productIdOrSlug: string, imageId: string ): Promise<RemoveProductImageResult> {
		const product = await this.#findProductByIdOrSlug( productIdOrSlug );

		const image = await this.prisma.productImage.findUnique({
			where	: { id: imageId },
			select	: {
				id			: true,
				productId	: true,
				url			: true,
			},
		});

		if ( !image || image.productId !== product.id ) {
			throw new NotFoundException( `Imagen '${ imageId }' no encontrada para el producto '${ productIdOrSlug }'` );
		}

		const remainingImagesCount: number = await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ): Promise<number> => {
			const primaryAffected = await tx.variantImage.findMany({
				where	: {
					imageId,
					isPrimary	: true,
				},
				select	: { variantId: true },
			});

			await tx.productImage.delete({
				where	: { id: imageId },
			});

			for ( const { variantId } of primaryAffected ) {
				const remaining = await tx.variantImage.findMany({
					where	: { variantId },
					orderBy	: { position: 'asc' },
				});

				if ( remaining.length > 0 && !remaining.some( ( item ): boolean => item.isPrimary ) ) {
					await tx.variantImage.update({
						where	: {
							variantId_imageId	: {
								variantId,
								imageId	: remaining[ 0 ].imageId,
							},
						},
						data	: { isPrimary: true },
					});
				}
			}

			return await tx.productImage.count({
				where	: { productId: product.id },
			});
		});

		if ( remainingImagesCount === 0 ) {
			await this.#safeDeleteFolder( product.slug );
		} else if ( !image.url.startsWith( 'http' ) ) {
			await this.#safeDeleteOneFile( product.slug, image.url );
		}

		return {
			deleted	: true,
			imageId,
		};
	}


	async update( id: string, dto: UpdateProductDto ): Promise<ProductWithRelations> {
		const existing = await this.findBySlug( id, true );
		const { attributeOptionIds, variants : variantsInput, ...productData } = dto;
		if ( productData.description !== undefined ) {
			const sanitizedDescription: string = sanitizeRichHtml( productData.description );
			if ( !stripHtmlTags( sanitizedDescription ) ) {
				throw new BadRequestException({
					message : 'La descripción del producto no puede estar vacía',
					code    : 'FG-PROD-VAL-001',
				});
			}
			productData.description = sanitizedDescription;
		}
		const targetSubcategoryId: string = dto.subcategoryId ?? existing.subcategory?.id ?? '';

		if ( variantsInput !== undefined ) {
			const comboSet: Set<string>   = new Set();
			const colorIdSet: Set<string> = new Set();
			const sizeIdSet: Set<string>  = new Set();
			const imageIdSet: Set<string> = new Set();

			for ( const variantDto of variantsInput ) {
				const comboKey: string = `${ variantDto.colorId }|${ variantDto.sizeId }`;

				if ( comboSet.has( comboKey ) ) {
					throw new BadRequestException({
						message : `Combinación duplicada de color y talla en la variante '${ variantDto.sku }'`,
						code    : 'FG-PROD-VAR-001',
					});
				}

				comboSet.add( comboKey );
				colorIdSet.add( variantDto.colorId );
				sizeIdSet.add( variantDto.sizeId );

				for ( const img of variantDto.images || [] ) {
					imageIdSet.add( img.imageId );
				}
			}

			if ( variantsInput.length > 0 ) {
				const [ validColors, validSizes, validPoolImages ] = await Promise.all([
					this.prisma.color.findMany({
						where  : {
							id       : { in : Array.from( colorIdSet ) },
							isActive : true,
						},
						select : { id : true },
					}),
					this.prisma.size.findMany({
						where  : {
							id       : { in : Array.from( sizeIdSet ) },
							isActive : true,
						},
						select : { id : true, name : true },
					}),
					imageIdSet.size > 0
						? this.prisma.productImage.findMany({
							where  : {
								productId : existing.id,
								id        : { in : Array.from( imageIdSet ) },
							},
							select : { id : true },
						})
						: Promise.resolve( [] as { id : string }[] ),
				]);

				if ( validColors.length !== colorIdSet.size ) {
					throw new BadRequestException({
						message : 'Uno o más colorId especificados en las variantes no existen o están inactivos',
						code    : 'FG-PROD-VAR-002',
					});
				}

				if ( validSizes.length !== sizeIdSet.size ) {
					throw new BadRequestException({
						message : 'Uno o más sizeId especificados en las variantes no existen o están inactivos',
						code    : 'FG-PROD-VAR-003',
					});
				}

				if ( validPoolImages.length !== imageIdSet.size ) {
					throw new BadRequestException({
						message : 'Una o más imágenes asignadas no pertenecen al pool de este producto',
						code    : 'FG-PROD-IMG-005',
					});
				}

				if ( targetSubcategoryId ) {
					const compatibility = await validateSizesCompatibilityWithSubcategory(
						this.prisma,
						targetSubcategoryId,
						validSizes,
					);

					if ( !compatibility.compatible ) {
						throw new BadRequestException({
							message : `La(s) talla(s) (${ compatibility.incompatibleSizeNames.join( ', ' ) }) no están permitidas para la subcategoría '${ compatibility.subcategoryName }'`,
							code    : 'FG-PROD-VAR-004',
						});
					}
				}
			}
		} else if ( dto.subcategoryId !== undefined && dto.subcategoryId !== existing.subcategory?.id ) {
			const existingVariants = await this.prisma.productVariant.findMany({
				where  : { productId : existing.id },
				select : {
					size : {
						select : {
							id   : true,
							name : true,
						},
					},
				},
			});

			const uniqueSizesMap: Map<string, SizeCandidate> = new Map();
			for ( const variant of existingVariants ) {
				if ( !uniqueSizesMap.has( variant.size.id ) ) {
					uniqueSizesMap.set( variant.size.id, variant.size );
				}
			}

			const compatibility = await validateSizesCompatibilityWithSubcategory(
				this.prisma,
				dto.subcategoryId,
				Array.from( uniqueSizesMap.values() ),
			);

			if ( !compatibility.compatible ) {
				throw new BadRequestException(
					`No se puede cambiar a esta subcategoría porque el producto tiene tallas asignadas (${ compatibility.incompatibleSizeNames.join( ', ' ) }) que no pertenecen a ${ compatibility.subcategoryName }. Elimina las variantes primero o crea un producto nuevo`,
				);
			}
		}

		return await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ): Promise<ProductWithRelations> => {
			const updated = await tx.product.update({
				where : { id : existing.id },
				data  : productData,
			});

			if ( attributeOptionIds !== undefined ) {
				await tx.productAttribute.deleteMany({
					where : { productId : existing.id },
				});

				if ( attributeOptionIds.length > 0 ) {
					const uniqueOptionIds: string[] = Array.from( new Set( attributeOptionIds ) );
					await tx.productAttribute.createMany({
						data : uniqueOptionIds.map( ( attributeOptionId: string ) => ({
							productId : existing.id,
							attributeOptionId,
						}) ),
					});
				}
			}

			if ( variantsInput !== undefined ) {
				const existingVariantIds: Set<string> = new Set(
					existing.variants.map( ( v ): string => v.id ),
				);

				const toUpdate: UpdateProductVariantItemDto[] = [];
				const toCreate: UpdateProductVariantItemDto[] = [];

				for ( const variantDto of variantsInput ) {
					if ( variantDto.id && existingVariantIds.has( variantDto.id ) ) {
						toUpdate.push( variantDto );
					} else {
						toCreate.push( variantDto );
					}
				}

				const keptIds: string[] = toUpdate.map( ( v: UpdateProductVariantItemDto ): string => v.id! );

				await tx.productVariant.deleteMany({
					where : {
						productId : existing.id,
						...( keptIds.length > 0 ? { id : { notIn : keptIds } } : {} ),
					},
				});

				if ( toUpdate.length > 0 ) {
					const existingById: Map<string, ProductVariantWithImages> = new Map(
						existing.variants.map( ( v ): [ string, ProductVariantWithImages ] => [ v.id, v ] ),
					);

					const currentSkus: Set<string>   = new Set();
					const currentCombos: Set<string> = new Set();

					for ( const v of toUpdate ) {
						const current = existingById.get( v.id! );
						if ( !current ) continue;
						currentSkus.add( current.sku );
						currentCombos.add( `${ current.color.id }|${ current.size.id }` );
					}

					const hasComboOverlap: boolean = toUpdate.some( ( v: UpdateProductVariantItemDto ): boolean => {
						const current = existingById.get( v.id! );
						if ( !current ) return false;
						const nextCombo: string    = `${ v.colorId }|${ v.sizeId }`;
						const currentCombo: string = `${ current.color.id }|${ current.size.id }`;
						return nextCombo !== currentCombo && currentCombos.has( nextCombo );
					});

					const hasSkuOverlap: boolean = toUpdate.some( ( v: UpdateProductVariantItemDto ): boolean => {
						const current = existingById.get( v.id! );
						if ( !current ) return false;
						const nextSku: string = v.sku.trim();
						return nextSku !== current.sku && currentSkus.has( nextSku );
					});

					if ( hasComboOverlap ) {
						await tx.productVariant.deleteMany({
							where : {
								id : { in : keptIds },
							},
						});

						toCreate.push( ...toUpdate );
					} else {
						if ( hasSkuOverlap ) {
							await Promise.all(
								toUpdate.map( ( v: UpdateProductVariantItemDto, idx: number ) =>
									tx.productVariant.update({
										where : { id : v.id! },
										data  : { sku : `__swap_${ v.id }_${ idx }` },
									}),
								),
							);
						}

						await Promise.all(
							toUpdate.map( ( v: UpdateProductVariantItemDto ) =>
								tx.productVariant.update({
									where : { id : v.id! },
									data  : {
										sku           : v.sku.trim(),
										sizeId        : v.sizeId,
										colorId       : v.colorId,
										stock         : v.stock,
										price         : v.price ?? null,
										discountPrice : v.discountPrice ?? null,
									},
								}),
							),
						);
					}
				}

				const createdIdBySku: Map<string, string> = new Map();

				if ( toCreate.length > 0 ) {
					const createdVariants = await tx.productVariant.createManyAndReturn({
						data   : toCreate.map( ( v: UpdateProductVariantItemDto ) => ({
							productId     : existing.id,
							sku           : v.sku.trim(),
							sizeId        : v.sizeId,
							colorId       : v.colorId,
							stock         : v.stock,
							price         : v.price ?? null,
							discountPrice : v.discountPrice ?? null,
						}) ),
						select : {
							id  : true,
							sku : true,
						},
					});

					for ( const cv of createdVariants ) {
						createdIdBySku.set( cv.sku, cv.id );
					}
				}

				const allVariantIds: string[] = [];
				const allVariantImageRows: Prisma.VariantImageCreateManyInput[] = [];

				for ( const variantDto of variantsInput ) {
					const resolvedVariantId: string | undefined =
						variantDto.id && existingVariantIds.has( variantDto.id )
							? variantDto.id
							: createdIdBySku.get( variantDto.sku.trim() );

					if ( !resolvedVariantId ) {
						continue;
					}

					allVariantIds.push( resolvedVariantId );

					const variantImagesInput = variantDto.images || [];
					if ( variantImagesInput.length === 0 ) {
						continue;
					}

					const seenImageIds: Set<string> = new Set();
					const uniqueImages = variantImagesInput.filter( ( item ): boolean => {
						if ( seenImageIds.has( item.imageId ) ) {
							return false;
						}
						seenImageIds.add( item.imageId );
						return true;
					});

					const normalized = normalizeVariantImages( uniqueImages );

					for ( const img of normalized ) {
						allVariantImageRows.push({
							variantId : resolvedVariantId,
							imageId   : img.imageId,
							position  : img.position,
							isPrimary : img.isPrimary,
						});
					}
				}

				if ( allVariantIds.length > 0 ) {
					await tx.variantImage.deleteMany({
						where : {
							variantId : { in : allVariantIds },
						},
					});
				}

				if ( allVariantImageRows.length > 0 ) {
					await tx.variantImage.createMany({
						data : allVariantImageRows,
					});
				}
			}

			if (
				dto.basePrice !== undefined
				|| dto.discountPrice !== undefined
				|| variantsInput !== undefined
			) {
				const variants = await tx.productVariant.findMany({
					where  : { productId : existing.id },
					select : {
						price         : true,
						discountPrice : true,
					},
				});

				const fallbackPrice: number     = updated.discountPrice ?? updated.basePrice;
				const effectivePrices: number[] = variants.length > 0
					? variants.map( ( v ): number => v.discountPrice ?? v.price ?? fallbackPrice )
					: [ fallbackPrice ];
				const calculatedMin: number     = Math.min( ...effectivePrices );

				if ( calculatedMin !== updated.minEffectivePrice ) {
					await tx.product.update({
						where : { id : existing.id },
						data  : { minEffectivePrice : calculatedMin },
					});
				}
			}

			const fullProduct = await tx.product.findUnique({
				where  : { id : existing.id },
				select : this.#buildProductSelect( true, true ),
			});

			if ( !fullProduct ) {
				throw new NotFoundException( 'No se pudo recuperar el producto actualizado' );
			}

			return this.#mapProductToHydrated( fullProduct as unknown as RawHydratedProduct, true );
		}, { maxWait : 10_000, timeout : 15_000 });
	}


	async deleteAllVariants( id: string ): Promise<DeleteAllVariantsResult> {
		const product = await this.prisma.product.findFirst({
			where	: {
				OR	: [
					{ id },
					{ slug: id },
				],
			},
			select	: {
				id				: true,
				slug			: true,
				basePrice		: true,
				discountPrice	: true,
			},
		});

		if ( !product ) {
			throw new NotFoundException( `Producto '${ id }' no encontrado` );
		}

		const { deletedVariantsCount, deletedImagesCount } = await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ) => {
			const deletedVariants = await tx.productVariant.deleteMany({
				where	: { productId: product.id },
			});

			const deletedImages = await tx.productImage.deleteMany({
				where	: { productId: product.id },
			});

			await tx.product.update({
				where	: { id: product.id },
				data	: {
					minEffectivePrice	: product.discountPrice ?? product.basePrice,
				},
			});

			return {
				deletedVariantsCount	: deletedVariants.count,
				deletedImagesCount		: deletedImages.count,
			};
		});

		await this.#safeDeleteFolder( product.slug );

		return {
			productId				: product.id,
			deletedVariantsCount,
			deletedImagesCount,
		};
	}


	async remove( id: string ): Promise<Product> {
		const product = await this.#findProductByIdOrSlug( id );

		const deletedProduct = await this.prisma.$transaction( async ( tx: Prisma.TransactionClient ): Promise<Product> => {
			await tx.productImage.deleteMany({
				where	: { productId: product.id },
			});

			return await tx.product.delete({
				where	: { id: product.id },
			});
		});

		await this.#safeDeleteFolder( product.slug );

		return deletedProduct;
	}


	async #getProductsForExport( filters: FilterProductsDto ): Promise<RawProductForExport[]> {
		const where = this.#buildWhereClause( filters );
		const orderBy = this.#buildOrderBy( filters.sort );

		return await this.prisma.product.findMany({
			where,
			orderBy,
			take	: 5000,
			select	: {
				slug			: true,
				name			: true,
				gender			: true,
				basePrice		: true,
				discountPrice	: true,
				isActive		: true,
				createdAt		: true,
				brand			: {
					select	: { name: true },
				},
				subcategory		: {
					select	: {
						name		: true,
						category	: {
							select	: { name: true },
						},
					},
				},
				variants		: {
					orderBy	: {
						size	: { sortOrder: 'asc' },
					},
					select	: {
						stock	: true,
						size	: {
							select	: { name: true },
						},
						color	: {
							select	: {
								name		: true,
								colorFamily	: true,
							},
						},
					},
				},
			},
		});
	}


	#mapProductsForExport( products: RawProductForExport[] ): ProductExportFormattedItem[] {
		return products.map( ( p: RawProductForExport ): ProductExportFormattedItem => {
			const stockTotal: number = ( p.variants || [] ).reduce(
				( sum: number, v ): number => sum + ( Number( v.stock ) || 0 ),
				0,
			);
			const sizes: string = Array.from(
				new Set( ( p.variants || [] ).map( ( v ): string => v.size?.name ?? '' ).filter( Boolean ) ),
			).join( ', ' ) || '-';
			const colors: string = Array.from(
				new Set( ( p.variants || [] ).map( ( v ): string => v.color?.name || v.color?.colorFamily || '' ).filter( Boolean ) ),
			).join( ', ' ) || '-';

			return {
				slug          : p.slug,
				name          : p.name || 'Sin nombre',
				gender        : p.gender || '-',
				category      : p.subcategory?.category?.name || 'N/A',
				subcategory   : p.subcategory?.name || 'N/A',
				brand         : p.brand?.name || 'N/A',
				basePrice     : `$${ Number( p.basePrice ).toLocaleString( 'es-CL' ) }`,
				discountPrice : p.discountPrice ? `$${ Number( p.discountPrice ).toLocaleString( 'es-CL' ) }` : '-',
				stockTotal,
				sizes,
				colors,
				isActive      : p.isActive ? 'Activo' : 'Inactivo',
				createdAt     : new Date( p.createdAt ).toLocaleDateString( 'es-CL' ),
			};
		});
	}


	async exportToExcel( filters: FilterProductsDto ): Promise<Buffer> {
		const products: RawProductForExport[] = await this.#getProductsForExport( filters );
		const data: ProductExportFormattedItem[] = this.#mapProductsForExport( products );

		return await this.exportService.generateExcel({
			sheetName : 'Productos',
			columns   : [
				{ header : 'ID / Slug', key : 'slug', width : 25 },
				{ header : 'Nombre Prenda', key : 'name', width : 32 },
				{ header : 'Género', key : 'gender', width : 14 },
				{ header : 'Categoría', key : 'category', width : 20 },
				{ header : 'Subcategoría', key : 'subcategory', width : 20 },
				{ header : 'Marca', key : 'brand', width : 18 },
				{ header : 'Precio Base', key : 'basePrice', width : 16 },
				{ header : 'Precio Oferta', key : 'discountPrice', width : 16 },
				{ header : 'Stock Total', key : 'stockTotal', width : 14 },
				{ header : 'Tallas', key : 'sizes', width : 20 },
				{ header : 'Colores', key : 'colors', width : 22 },
				{ header : 'Estado', key : 'isActive', width : 14 },
				{ header : 'Fecha Creación', key : 'createdAt', width : 16 },
			],
			data,
		});
	}


	async exportToPdf( filters: FilterProductsDto ): Promise<Buffer> {
		const products: RawProductForExport[] = await this.#getProductsForExport( filters );
		const formatted: ProductExportFormattedItem[] = this.#mapProductsForExport( products );

		const rows: PdfCell[][] = formatted.map( ( item: ProductExportFormattedItem ): PdfCell[] => [
			{ text: item.name, fontSize: 8 },
			{ text: item.gender, fontSize: 7, alignment: 'center' },
			{ text: item.category, fontSize: 7 },
			{ text: item.subcategory, fontSize: 7 },
			{ text: item.brand, fontSize: 7 },
			{ text: item.basePrice, fontSize: 7, alignment: 'right' },
			{ text: item.discountPrice, fontSize: 7, alignment: 'right' },
			{ text: item.stockTotal.toString(), fontSize: 7, alignment: 'center' },
			{ text: item.sizes, fontSize: 7 },
			{ text: item.colors, fontSize: 7 },
			{ text: item.isActive, fontSize: 7, alignment: 'center' },
		] );

		return await this.exportService.generatePdf({
			title			: 'GlowByAri - Catálogo de Productos',
			headers			: [ 'Nombre Prenda', 'Género', 'Categoría', 'Subcategoría', 'Marca', 'Precio Base', 'Precio Oferta', 'Stock', 'Tallas', 'Colores', 'Estado' ],
			widths			: [ '*', 45, 65, 65, 60, 55, 55, 35, 65, 75, 45 ],
			rows,
			pageOrientation	: 'landscape',
			pageSize		: 'A4',
		});
	}
}
