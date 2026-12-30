import type { Response } from 'express';

import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Param,
    Query,
    Body,
    Headers,
    Res,
    UseGuards
}                                           from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiHeader }  from '@nestjs/swagger';

import { AttributeDefinition } from '@prisma/client';

import {
    AttributeDefinitionsService,
    AttributeDefinitionWithOptions
}                                           from './attribute-definitions.service';
import { XSecretGuard, XAdminSecretGuard }  from '../auth/guards/x-secret.guard';
import { CreateAttributeDefinitionDto }     from './dto/create-attribute-definition.dto';
import { UpdateAttributeDefinitionDto }     from './dto/update-attribute-definition.dto';
import { FilterAttributeDefinitionsDto }    from './dto/filter-attribute-definitions.dto';


@ApiTags( 'Attribute Definitions' )
@ApiSecurity( 'x-secret' )
@ApiHeader({
	name		: 'x-secret',
	description	: 'Clave secreta x-secret requerida para autorización',
	required	: true,
})
@UseGuards( XSecretGuard )
@Controller( 'attribute-definitions' )
export class AttributeDefinitionsController {
	constructor( private readonly attributeDefinitionsService: AttributeDefinitionsService ) {}

	@Get()
	async findAll( @Query() filters?: FilterAttributeDefinitionsDto ): Promise<AttributeDefinitionWithOptions[]> {
		return await this.attributeDefinitionsService.findAll( filters );
	}

	@Get( 'export/excel' )
	@UseGuards( XAdminSecretGuard )
	async exportExcel(
		@Query() filters: FilterAttributeDefinitionsDto,
		@Res() res: Response,
	): Promise<void> {
		const buffer: Buffer = await this.attributeDefinitionsService.exportToExcel( filters );
		res.set({
			'Content-Type'        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'Content-Disposition' : 'attachment; filename="atributos.xlsx"',
			'Content-Length'      : buffer.length.toString(),
		});
		res.end( buffer );
	}

	@Get( 'export/pdf' )
	@UseGuards( XAdminSecretGuard )
	async exportPdf(
		@Query() filters: FilterAttributeDefinitionsDto,
		@Res() res: Response,
	): Promise<void> {
		const buffer: Buffer = await this.attributeDefinitionsService.exportToPdf( filters );
		res.set({
			'Content-Type'        : 'application/pdf',
			'Content-Disposition' : 'attachment; filename="atributos.pdf"',
			'Content-Length'      : buffer.length.toString(),
		});
		res.end( buffer );
	}

	@Get( ':idOrSlug' )
	async findOne( @Param( 'idOrSlug' ) idOrSlug: string ): Promise<AttributeDefinitionWithOptions> {
		return await this.attributeDefinitionsService.findOne( idOrSlug );
	}

	@Post()
	@UseGuards( XAdminSecretGuard )
	async create( @Body() dto: CreateAttributeDefinitionDto ): Promise<AttributeDefinition> {
		return await this.attributeDefinitionsService.create( dto );
	}

	@Patch( ':id' )
	@UseGuards( XAdminSecretGuard )
	async update(
		@Param( 'id' ) id: string,
		@Body() dto: UpdateAttributeDefinitionDto,
	): Promise<AttributeDefinition> {
		return await this.attributeDefinitionsService.update( id, dto );
	}

	@Delete( ':id' )
	@UseGuards( XAdminSecretGuard )
	async remove(
		@Param( 'id' ) id: string,
		@Headers( 'x-requester-id' ) requesterId?: string,
	): Promise<AttributeDefinition> {
		return await this.attributeDefinitionsService.remove( id, requesterId );
	}
}
