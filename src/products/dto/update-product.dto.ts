import {
	IsString,
	IsNotEmpty,
	IsEnum,
	IsInt,
	IsOptional,
	IsBoolean,
	IsArray,
	Min,
	MaxLength,
	ValidateIf,
	ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Gender } from '@prisma/client';

export class UpdateVariantImageItemDto {
	@IsString()
	@IsNotEmpty()
	imageId: string;

	@IsInt()
	@Min( 0 )
	position: number;

	@IsBoolean()
	isPrimary: boolean;
}

export class UpdateProductVariantItemDto {
	@IsOptional()
	@IsString()
	@IsNotEmpty()
	id?: string;

	@IsString()
	@IsNotEmpty()
	sku: string;

	@IsString()
	@IsNotEmpty()
	sizeId: string;

	@IsString()
	@IsNotEmpty()
	colorId: string;

	@IsInt()
	@Min( 0 )
	stock: number;

	@IsOptional()
	@ValidateIf( ( _o: unknown, value: unknown ): boolean => value !== null )
	@IsInt()
	@Min( 0 )
	price?: number | null;

	@IsOptional()
	@ValidateIf( ( _o: unknown, value: unknown ): boolean => value !== null )
	@IsInt()
	@Min( 0 )
	discountPrice?: number | null;

	@IsOptional()
	@IsArray()
	@ValidateNested({ each : true })
	@Type( () => UpdateVariantImageItemDto )
	images?: UpdateVariantImageItemDto[];
}

export class UpdateProductDto {
	@IsOptional()
	@IsString()
	subcategoryId?: string;

	@IsOptional()
	@IsString()
	brandId?: string;

	@IsOptional()
	@IsString()
	name?: string;

	@IsOptional()
	@IsString()
	@MaxLength( 20000 )
	description?: string;

	@IsOptional()
	@IsEnum( Gender )
	gender?: Gender;

	@IsOptional()
	@IsInt()
	basePrice?: number;

	@IsOptional()
	@ValidateIf( ( _o: unknown, value: unknown ): boolean => value !== null )
	@IsInt()
	discountPrice?: number | null;

	@IsOptional()
	@IsInt()
	minEffectivePrice?: number;

	@IsOptional()
	@IsArray()
	@IsString({ each : true })
	searchKeywords?: string[];

	@IsOptional()
	@IsBoolean()
	isFeatured?: boolean;

	@IsOptional()
	@IsBoolean()
	isActive?: boolean;

	@IsOptional()
	@IsArray()
	@IsString({ each : true })
	attributeOptionIds?: string[];

	@IsOptional()
	@IsArray()
	@ValidateNested({ each : true })
	@Type( () => UpdateProductVariantItemDto )
	variants?: UpdateProductVariantItemDto[];
}
