import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

import { ENVS }                       from './config/envs';
import { CommonModule }               from './common/common.module';
import { PrismaModule }               from './prisma/prisma.module';
import { HealthModule }               from './health/health.module';
import { DashboardModule }            from './dashboard/dashboard.module';
import { CategoriesModule }           from './categories/categories.module';
import { SubcategoriesModule }        from './subcategories/subcategories.module';
import { BrandsModule }               from './brands/brands.module';
import { ColorsModule }               from './colors/colors.module';
import { SizesModule }                from './sizes/sizes.module';
import { ProductsModule }             from './products/products.module';
import { VariantsModule }             from './variants/variants.module';
import { SeedModule }                 from './seed/seed.module';
import { AuthModule }                 from './auth/auth.module';
import { AttributeDefinitionsModule } from './attribute-definitions/attribute-definitions.module';
import { AttributeOptionsModule }     from './attribute-options/attribute-options.module';

const isSeedEnabled: boolean = ENVS.NODE_ENV === 'development' || ENVS.ENABLE_SEED;

@Module({
	imports : [
		ConfigModule.forRoot({
			isGlobal : true,
		}),
		ThrottlerModule.forRoot([
			{
				name  : 'default',
				ttl   : 60_000,
				limit : 120,
			},
		]),
		CommonModule,
		PrismaModule,
		HealthModule,
		DashboardModule,
		AuthModule,
		CategoriesModule,
		SubcategoriesModule,
		BrandsModule,
		ColorsModule,
		SizesModule,
		ProductsModule,
		VariantsModule,
		AttributeDefinitionsModule,
		AttributeOptionsModule,
		...( isSeedEnabled ? [ SeedModule ] : [] ),
	],
	controllers : [],
	providers   : [
		{
			provide  : APP_GUARD,
			useClass : ThrottlerGuard,
		},
	],
})
export class AppModule {}
