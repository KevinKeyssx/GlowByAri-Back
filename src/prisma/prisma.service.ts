import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';

import { PrismaClient } from '@prisma/client';
import { Pool }         from 'pg';
import { PrismaPg }     from '@prisma/adapter-pg';

import { ENVS } from '../config/envs';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
	private readonly logger: Logger = new Logger( PrismaService.name );
	private readonly pool: Pool;

	constructor() {
		const pool: Pool = new Pool({
			connectionString        : ENVS.DATABASE_URL,
			max                     : 20,
			idleTimeoutMillis       : 30_000,
			connectionTimeoutMillis : 5_000,
		});
		const adapter = new PrismaPg( pool );

		super({ adapter });
		this.pool = pool;
	}

	async onModuleInit(): Promise<void> {
		try {
			await this.$connect();
			this.logger.log( 'Conexión exitosa a PostgreSQL mediante Prisma.' );
		} catch ( error: unknown ) {
			this.logger.error(
				'No se pudo conectar a la base de datos PostgreSQL al iniciar. Verifique que PostgreSQL esté corriendo y que DATABASE_URL en .env sea correcta.',
			);

			if ( ENVS.NODE_ENV === 'production' ) {
				throw error;
			}
		}
	}

	async onModuleDestroy(): Promise<void> {
		await this.$disconnect();
		await this.pool.end();
	}
}
