import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiHeader, ApiOperation } from '@nestjs/swagger';

import { XAdminSecretGuard } from '../auth/guards/x-secret.guard';
import { DashboardService, DashboardSummaryResponse } from './dashboard.service';

@ApiTags( 'Dashboard' )
@ApiSecurity( 'x-secret' )
@ApiHeader({
	name        : 'x-secret',
	description : 'Clave secreta administrativa x-secret requerida para autorización',
	required    : true,
})
@UseGuards( XAdminSecretGuard )
@Controller( 'dashboard' )
export class DashboardController {
	constructor( private readonly dashboardService: DashboardService ) {}

	@Get( 'summary' )
	@ApiOperation({ summary : 'Obtener resumen agregado de KPIs, alertas y rankings del panel admin' })
	async getSummary(): Promise<DashboardSummaryResponse> {
		return await this.dashboardService.getSummary();
	}
}
