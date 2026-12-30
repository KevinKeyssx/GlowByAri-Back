import { Injectable } from '@nestjs/common';
import { Gender, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { ProductWithRelations } from '../products/products.service';
import {
	ProductVariantWithImages,
	hydrateVariantImages,
} from '../products/utils/variant-image.helper';

const DASHBOARD_LOW_STOCK_THRESHOLD: number = 3;
const DASHBOARD_CACHE_TTL_MS: number        = 30_000;

interface DashboardProductStatsRow {
	total_products       : number;
	active_products      : number;
	inactive_products    : number;
	featured_products    : number;
	on_sale_products     : number;
	mujer_count          : number;
	hombre_count         : number;
	unisex_count         : number;
	products_no_variants : number;
	products_missing_img : number;
	products_stock_issue : number;
}

interface DashboardVariantStatsRow {
	total_stock           : number;
	out_of_stock_variants : number;
	low_stock_variants    : number;
}

interface DashboardTaxonomyCountsRow {
	total_colors          : number;
	active_colors         : number;
	total_sizes           : number;
	active_sizes          : number;
	total_attributes      : number;
	filterable_attributes : number;
	total_customers       : number;
	total_users           : number;
}

export interface DashboardKpiSummary {
	totalProducts       : number;
	activeProducts      : number;
	inactiveProducts    : number;
	featuredProducts    : number;
	onSaleProducts      : number;
	totalCategories     : number;
	activeCategories    : number;
	totalSubcategories  : number;
	activeSubcategories : number;
	totalBrands         : number;
	activeBrands        : number;
	totalAdmins         : number;
	activeAdmins        : number;
	totalCustomers      : number;
	totalUsers          : number;
	totalStock          : number;
	outOfStockVariants  : number;
	lowStockVariants    : number;
}

export interface DashboardAlertItem {
	id          : string;
	severity    : 'danger' | 'warning' | 'gold' | 'info';
	title       : string;
	description : string;
	count       : number;
	href        : string;
	actionLabel : string;
}

export interface DashboardProductAlertRow {
	id         : string;
	name       : string;
	brandName  : string;
	issueLabel : string;
	severity   : 'danger' | 'warning';
	href       : string;
}

export interface GenderBreakdownItem {
	gender   : Gender;
	label    : string;
	count    : number;
	percent  : number;
	barClass : string;
}

export interface RankedCountItem {
	id       : string;
	name     : string;
	slug     : string;
	count    : number;
	percent  : number;
	isActive : boolean;
}

export interface DashboardColorSample {
	id       : string;
	name     : string;
	hex      : string;
	isActive : boolean;
	_count   : {
		variants : number;
	};
}

export interface TaxonomySummary {
	activeColors         : number;
	totalColors          : number;
	sampleColors         : DashboardColorSample[];
	activeSizes          : number;
	totalSizes           : number;
	totalAttributes      : number;
	filterableAttributes : number;
}

export interface DashboardAdminUserSummary {
	id        : string;
	email     : string;
	name      : string;
	avatarUrl : string | null;
	role      : string;
	isActive  : boolean;
	createdAt : Date;
	updatedAt : Date;
}

export interface DashboardSummaryResponse {
	kpis              : DashboardKpiSummary;
	alerts            : DashboardAlertItem[];
	productIssues     : DashboardProductAlertRow[];
	genderBreakdown   : GenderBreakdownItem[];
	topCategories     : RankedCountItem[];
	topBrands         : RankedCountItem[];
	taxonomy          : TaxonomySummary;
	recentProducts    : ProductWithRelations[];
	highlightProducts : ProductWithRelations[];
	adminUsers        : DashboardAdminUserSummary[];
	generatedAt       : string;
}

const PRODUCT_SUMMARY_SELECT = {
	id                : true,
	name              : true,
	slug              : true,
	description       : true,
	gender            : true,
	basePrice         : true,
	discountPrice     : true,
	minEffectivePrice : true,
	searchKeywords    : true,
	isFeatured        : true,
	isActive          : true,
	createdAt         : true,
	brand             : {
		select : {
			id   : true,
			name : true,
			slug : true,
		},
	},
	subcategory       : {
		select : {
			id       : true,
			name     : true,
			slug     : true,
			category : {
				select : {
					id   : true,
					name : true,
					slug : true,
				},
			},
		},
	},
	variants          : {
		orderBy : {
			size : { sortOrder : 'asc' as const },
		},
		select  : {
			id            : true,
			sku           : true,
			stock         : true,
			price         : true,
			discountPrice : true,
			size          : {
				select : {
					id        : true,
					name      : true,
					sortOrder : true,
				},
			},
			color         : {
				select : {
					id          : true,
					name        : true,
					colorFamily : true,
					hex         : true,
				},
			},
			images        : {
				orderBy : { position : 'asc' as const },
				select  : {
					position  : true,
					isPrimary : true,
					image     : {
						select : {
							id      : true,
							url     : true,
							altText : true,
						},
					},
				},
			},
		},
	},
} satisfies Prisma.ProductSelect;

type RawSummaryProduct = Prisma.ProductGetPayload<{
	select : typeof PRODUCT_SUMMARY_SELECT;
}>;

const mapSummaryProduct = ( product: RawSummaryProduct ): ProductWithRelations => {
	const { subcategory, variants, ...rest } = product;
	const { category, ...cleanSubcategory }  = subcategory;

	const hydratedVariants: ProductVariantWithImages[] = variants.map( ( v ): ProductVariantWithImages => {
		const { primaryImage, images } = hydrateVariantImages( v.images, product.slug );
		return {
			id            : v.id,
			sku           : v.sku,
			stock         : v.stock,
			price         : v.price,
			discountPrice : v.discountPrice,
			size          : v.size,
			color         : v.color,
			primaryImage,
			images,
		};
	});

	return {
		...rest,
		subcategory : cleanSubcategory,
		category,
		variants    : hydratedVariants,
	};
};

@Injectable()
export class DashboardService {
	#cachedSummary: {
		data      : DashboardSummaryResponse;
		expiresAt : number;
	} | null = null;

	constructor( private readonly prisma: PrismaService ) {}

	async getSummary(): Promise<DashboardSummaryResponse> {
		if ( this.#cachedSummary && Date.now() < this.#cachedSummary.expiresAt ) {
			return this.#cachedSummary.data;
		}

		const [
			productStatsRows,
			variantStatsRows,
			taxonomyCountsRows,
			issueProductsRaw,
			recentProductsRaw,
			highlightProductsRaw,
			categories,
			subcategories,
			brands,
			sampleColors,
			adminUsers,
		] = await Promise.all([
			this.prisma.$queryRaw<DashboardProductStatsRow[]>`
				SELECT
					COUNT(*)::int AS total_products,
					COUNT(*) FILTER ( WHERE p."isActive" = true )::int AS active_products,
					COUNT(*) FILTER ( WHERE p."isActive" = false )::int AS inactive_products,
					COUNT(*) FILTER ( WHERE p."isFeatured" = true )::int AS featured_products,
					COUNT(*) FILTER ( WHERE p."discountPrice" > 0 )::int AS on_sale_products,
					COUNT(*) FILTER ( WHERE p."gender" = 'MUJER' )::int AS mujer_count,
					COUNT(*) FILTER ( WHERE p."gender" = 'HOMBRE' )::int AS hombre_count,
					COUNT(*) FILTER ( WHERE p."gender" = 'UNISEX' )::int AS unisex_count,
					COUNT(*) FILTER ( WHERE NOT EXISTS (
						SELECT 1 FROM product_variants pv WHERE pv."productId" = p.id
					) )::int AS products_no_variants,
					COUNT(*) FILTER ( WHERE EXISTS (
						SELECT 1 FROM product_variants pv
						WHERE pv."productId" = p.id
							AND NOT EXISTS ( SELECT 1 FROM variant_images vi WHERE vi."variantId" = pv.id )
					) )::int AS products_missing_img,
					COUNT(*) FILTER ( WHERE EXISTS (
						SELECT 1 FROM product_variants pv
						WHERE pv."productId" = p.id
							AND pv.stock <= ${ DASHBOARD_LOW_STOCK_THRESHOLD }
					) )::int AS products_stock_issue
				FROM products p
			`,
			this.prisma.$queryRaw<DashboardVariantStatsRow[]>`
				SELECT
					COALESCE( SUM( stock ), 0 )::int AS total_stock,
					COUNT(*) FILTER ( WHERE stock <= 0 )::int AS out_of_stock_variants,
					COUNT(*) FILTER ( WHERE stock > 0 AND stock <= ${ DASHBOARD_LOW_STOCK_THRESHOLD } )::int AS low_stock_variants
				FROM product_variants
			`,
			this.prisma.$queryRaw<DashboardTaxonomyCountsRow[]>`
				SELECT
					( SELECT COUNT(*)::int FROM colors ) AS total_colors,
					( SELECT COUNT(*)::int FROM colors WHERE "isActive" = true ) AS active_colors,
					( SELECT COUNT(*)::int FROM sizes ) AS total_sizes,
					( SELECT COUNT(*)::int FROM sizes WHERE "isActive" = true ) AS active_sizes,
					( SELECT COUNT(*)::int FROM attribute_definitions ) AS total_attributes,
					( SELECT COUNT(*)::int FROM attribute_definitions WHERE "isFilterable" = true ) AS filterable_attributes,
					( SELECT COUNT(*)::int FROM users WHERE role = 'CUSTOMER' ) AS total_customers,
					( SELECT COUNT(*)::int FROM users ) AS total_users
			`,
			this.prisma.product.findMany({
				where   : {
					OR : [
						{ variants : { none : {} } },
						{ variants : { some : { images : { none : {} } } } },
						{ variants : { some : { stock : { lte : DASHBOARD_LOW_STOCK_THRESHOLD } } } },
					],
				},
				take    : 8,
				orderBy : { updatedAt : 'desc' },
				select  : {
					id       : true,
					name     : true,
					brand    : { select : { name : true } },
					variants : {
						select : {
							stock  : true,
							_count : { select : { images : true } },
						},
					},
				},
			}),
			this.prisma.product.findMany({
				take    : 6,
				orderBy : { createdAt : 'desc' },
				select  : PRODUCT_SUMMARY_SELECT,
			}),
			this.prisma.product.findMany({
				where   : {
					isActive : true,
					OR       : [
						{ isFeatured : true },
						{ discountPrice : { gt : 0 } },
					],
				},
				take    : 4,
				orderBy : [
					{ isFeatured : 'desc' },
					{ createdAt  : 'desc' },
				],
				select  : PRODUCT_SUMMARY_SELECT,
			}),
			this.prisma.category.findMany({
				select : {
					id            : true,
					name          : true,
					slug          : true,
					isActive      : true,
					subcategories : {
						select : {
							_count : { select : { products : true } },
						},
					},
				},
			}),
			this.prisma.subcategory.findMany({
				select : {
					id       : true,
					isActive : true,
					_count   : { select : { sizes : true } },
				},
			}),
			this.prisma.brand.findMany({
				select : {
					id       : true,
					name     : true,
					slug     : true,
					isActive : true,
					_count   : { select : { products : true } },
				},
			}),
			this.prisma.color.findMany({
				where   : { isActive : true },
				take    : 10,
				orderBy : { variants : { _count : 'desc' } },
				select  : {
					id       : true,
					name     : true,
					hex      : true,
					isActive : true,
					_count   : { select : { variants : true } },
				},
			}),
			this.prisma.user.findMany({
				where   : { role : { in : [ 'SUPER_ADMIN', 'ADMIN' ] } },
				orderBy : [
					{ role     : 'asc' },
					{ isActive : 'desc' },
					{ name     : 'asc' },
				],
			}),
		]);

		const productStats: DashboardProductStatsRow = productStatsRows[ 0 ] ?? {
			total_products       : 0,
			active_products      : 0,
			inactive_products    : 0,
			featured_products    : 0,
			on_sale_products     : 0,
			mujer_count          : 0,
			hombre_count         : 0,
			unisex_count         : 0,
			products_no_variants : 0,
			products_missing_img : 0,
			products_stock_issue : 0,
		};

		const variantStats: DashboardVariantStatsRow = variantStatsRows[ 0 ] ?? {
			total_stock           : 0,
			out_of_stock_variants : 0,
			low_stock_variants    : 0,
		};

		const taxonomyCounts: DashboardTaxonomyCountsRow = taxonomyCountsRows[ 0 ] ?? {
			total_colors          : 0,
			active_colors         : 0,
			total_sizes           : 0,
			active_sizes          : 0,
			total_attributes      : 0,
			filterable_attributes : 0,
			total_customers       : 0,
			total_users           : 0,
		};

		const totalProducts: number        = productStats.total_products;
		const activeProducts: number       = productStats.active_products;
		const inactiveProducts: number     = productStats.inactive_products;
		const featuredProducts: number     = productStats.featured_products;
		const onSaleProducts: number       = productStats.on_sale_products;
		const productsNoVariants: number   = productStats.products_no_variants;
		const productsMissingPhoto: number = productStats.products_missing_img;
		const productsStockIssue: number   = productStats.products_stock_issue;

		const totalStock: number         = variantStats.total_stock;
		const outOfStockVariants: number = variantStats.out_of_stock_variants;
		const lowStockVariants: number   = variantStats.low_stock_variants;

		const totalColors: number          = taxonomyCounts.total_colors;
		const activeColors: number         = taxonomyCounts.active_colors;
		const totalSizes: number           = taxonomyCounts.total_sizes;
		const activeSizes: number          = taxonomyCounts.active_sizes;
		const totalAttributes: number      = taxonomyCounts.total_attributes;
		const filterableAttributes: number = taxonomyCounts.filterable_attributes;
		const totalCustomers: number       = taxonomyCounts.total_customers;
		const totalUsers: number           = taxonomyCounts.total_users;

		const productIssues: DashboardProductAlertRow[] = issueProductsRaw.map( ( product ): DashboardProductAlertRow => {
			const variantCount: number    = product.variants.length;
			const missingImgCount: number = product.variants.filter( ( v ): boolean => v._count.images === 0 ).length;
			const outCount: number        = product.variants.filter( ( v ): boolean => v.stock <= 0 ).length;
			const lowCount: number        = product.variants.filter( ( v ): boolean => v.stock > 0 && v.stock <= DASHBOARD_LOW_STOCK_THRESHOLD ).length;

			if ( variantCount === 0 ) {
				return {
					id         : product.id,
					name       : product.name,
					brandName  : product.brand?.name ?? 'Sin marca',
					issueLabel : 'Sin variantes creadas',
					severity   : 'danger',
					href       : `/products/editor/${ product.id }`,
				};
			}

			if ( missingImgCount > 0 ) {
				return {
					id         : product.id,
					name       : product.name,
					brandName  : product.brand?.name ?? 'Sin marca',
					issueLabel : `${ missingImgCount } ${ missingImgCount === 1 ? 'variante sin foto' : 'variantes sin foto' }`,
					severity   : 'warning',
					href       : `/products/editor/${ product.id }`,
				};
			}

			if ( outCount > 0 ) {
				return {
					id         : product.id,
					name       : product.name,
					brandName  : product.brand?.name ?? 'Sin marca',
					issueLabel : `${ outCount } ${ outCount === 1 ? 'variante agotada' : 'variantes agotadas' }`,
					severity   : 'danger',
					href       : `/products/editor/${ product.id }`,
				};
			}

			return {
				id         : product.id,
				name       : product.name,
				brandName  : product.brand?.name ?? 'Sin marca',
				issueLabel : `${ lowCount } ${ lowCount === 1 ? 'variante con stock bajo' : 'variantes con stock bajo' }`,
				severity   : 'warning',
				href       : `/products/editor/${ product.id }`,
			};
		});

		const activeCategories: number          = categories.filter( ( c ): boolean => c.isActive ).length;
		const activeSubcategories: number       = subcategories.filter( ( s ): boolean => s.isActive ).length;
		const activeBrands: number              = brands.filter( ( b ): boolean => b.isActive ).length;
		const activeAdmins: number              = adminUsers.filter( ( u ): boolean => u.isActive ).length;
		const subcategoriesWithoutSizes: number = subcategories.filter( ( s ): boolean => s._count.sizes === 0 ).length;
		const emptyCategories: number           = categories.filter(
			( c ): boolean => c.subcategories.reduce( ( sum: number, sub ): number => sum + sub._count.products, 0 ) === 0,
		).length;
		const emptyBrands: number               = brands.filter( ( b ): boolean => b._count.products === 0 ).length;

		const alerts: DashboardAlertItem[] = [];

		if ( productsMissingPhoto > 0 ) {
			alerts.push({
				id          : 'missing-photos',
				severity    : 'warning',
				title       : 'Productos con variantes sin foto',
				description : 'Prendas que tienen variantes creadas sin imagen principal ni galería.',
				count       : productsMissingPhoto,
				href        : '/products',
				actionLabel : 'Revisar prendas',
			});
		}

		if ( outOfStockVariants > 0 || lowStockVariants > 0 ) {
			alerts.push({
				id          : 'stock-alerts',
				severity    : outOfStockVariants > 0 ? 'danger' : 'warning',
				title       : 'Alertas de inventario',
				description : `${ outOfStockVariants } variantes agotadas y ${ lowStockVariants } con stock ≤ ${ DASHBOARD_LOW_STOCK_THRESHOLD } u. en ${ productsStockIssue } prenda(s).`,
				count       : outOfStockVariants + lowStockVariants,
				href        : '/products',
				actionLabel : 'Ver stock',
			});
		}

		if ( productsNoVariants > 0 || inactiveProducts > 0 ) {
			alerts.push({
				id          : 'draft-products',
				severity    : 'gold',
				title       : 'Prendas inactivas o sin variantes',
				description : `${ inactiveProducts } prenda(s) inactivas y ${ productsNoVariants } sin variantes registradas.`,
				count       : productsNoVariants + inactiveProducts,
				href        : '/products',
				actionLabel : 'Ir al catálogo',
			});
		}

		if ( subcategoriesWithoutSizes > 0 || emptyCategories > 0 || emptyBrands > 0 ) {
			alerts.push({
				id          : 'taxonomy-gaps',
				severity    : 'info',
				title       : 'Taxonomía pendiente de completar',
				description : `${ subcategoriesWithoutSizes } subcategoría(s) sin tallas, ${ emptyCategories } categoría(s) y ${ emptyBrands } marca(s) sin prendas.`,
				count       : subcategoriesWithoutSizes + emptyCategories + emptyBrands,
				href        : '/categories',
				actionLabel : 'Configurar',
			});
		}

		const genderCountMap: Record<Gender, number> = {
			MUJER  : productStats.mujer_count,
			HOMBRE : productStats.hombre_count,
			UNISEX : productStats.unisex_count,
		};

		const totalGenderBase: number = Math.max( totalProducts, 1 );
		const genderBreakdown: GenderBreakdownItem[] = [
			{
				gender   : Gender.MUJER,
				label    : 'Mujer',
				count    : genderCountMap.MUJER,
				percent  : Math.round( ( genderCountMap.MUJER / totalGenderBase ) * 100 ),
				barClass : 'from-rose-600 via-rose-500 to-pink-400',
			},
			{
				gender   : Gender.HOMBRE,
				label    : 'Hombre',
				count    : genderCountMap.HOMBRE,
				percent  : Math.round( ( genderCountMap.HOMBRE / totalGenderBase ) * 100 ),
				barClass : 'from-gold-600 via-gold-500 to-amber-400',
			},
			{
				gender   : Gender.UNISEX,
				label    : 'Unisex',
				count    : genderCountMap.UNISEX,
				percent  : Math.round( ( genderCountMap.UNISEX / totalGenderBase ) * 100 ),
				barClass : 'from-violet-600 via-purple-500 to-fuchsia-400',
			},
		];

		const categoryTotals: RankedCountItem[] = categories
			.map( ( cat ): RankedCountItem => ({
				id       : cat.id,
				name     : cat.name,
				slug     : cat.slug,
				count    : cat.subcategories.reduce( ( sum: number, sub ): number => sum + sub._count.products, 0 ),
				percent  : 0,
				isActive : cat.isActive,
			}) )
			.sort( ( a: RankedCountItem, b: RankedCountItem ): number => b.count - a.count )
			.slice( 0, 5 );

		const maxCategoryCount: number = Math.max( ...categoryTotals.map( ( c: RankedCountItem ): number => c.count ), 1 );
		const topCategories: RankedCountItem[] = categoryTotals.map( ( c: RankedCountItem ): RankedCountItem => ({
			...c,
			percent : Math.round( ( c.count / maxCategoryCount ) * 100 ),
		}) );

		const brandTotals: RankedCountItem[] = brands
			.map( ( b ): RankedCountItem => ({
				id       : b.id,
				name     : b.name,
				slug     : b.slug,
				count    : b._count.products,
				percent  : 0,
				isActive : b.isActive,
			}) )
			.sort( ( a: RankedCountItem, b: RankedCountItem ): number => b.count - a.count )
			.slice( 0, 5 );

		const maxBrandCount: number = Math.max( ...brandTotals.map( ( b: RankedCountItem ): number => b.count ), 1 );
		const topBrands: RankedCountItem[] = brandTotals.map( ( b: RankedCountItem ): RankedCountItem => ({
			...b,
			percent : Math.round( ( b.count / maxBrandCount ) * 100 ),
		}) );

		const summary: DashboardSummaryResponse = {
			kpis : {
				totalProducts,
				activeProducts,
				inactiveProducts,
				featuredProducts,
				onSaleProducts,
				totalCategories     : categories.length,
				activeCategories,
				totalSubcategories  : subcategories.length,
				activeSubcategories,
				totalBrands         : brands.length,
				activeBrands,
				totalAdmins         : adminUsers.length,
				activeAdmins,
				totalCustomers,
				totalUsers,
				totalStock,
				outOfStockVariants,
				lowStockVariants,
			},
			alerts,
			productIssues,
			genderBreakdown,
			topCategories,
			topBrands,
			taxonomy : {
				activeColors,
				totalColors,
				sampleColors,
				activeSizes,
				totalSizes,
				totalAttributes,
				filterableAttributes,
			},
			recentProducts    : recentProductsRaw.map( mapSummaryProduct ),
			highlightProducts : highlightProductsRaw.map( mapSummaryProduct ),
			adminUsers,
			generatedAt       : new Date().toISOString(),
		};

		this.#cachedSummary = {
			data      : summary,
			expiresAt : Date.now() + DASHBOARD_CACHE_TTL_MS,
		};

		return summary;
	}
}
