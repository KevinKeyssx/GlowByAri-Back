import {
	Controller,
	Get,
	ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { PrismaService } from '../prisma/prisma.service';

export interface HealthCheckResponse {
	status    : 'ok';
	database  : 'up';
	timestamp : string;
}

@ApiTags( 'Health' )
@SkipThrottle()
@Controller( 'health' )
export class HealthController {
	constructor( private readonly prisma: PrismaService ) {}

	@Get()
	@ApiOperation({ summary : 'Verificar estado del servicio y conexión a PostgreSQL' })
	async check(): Promise<HealthCheckResponse> {
		try {
			await this.prisma.$queryRaw`SELECT 1`;
			return {
				status    : 'ok',
				database  : 'up',
				timestamp : new Date().toISOString(),
			};
		} catch {
			throw new ServiceUnavailableException({
				status    : 'error',
				database  : 'down',
				timestamp : new Date().toISOString(),
			});
		}
	}
}
