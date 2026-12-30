import { NestFactory } from '@nestjs/core';
import {
	ValidationPipe,
	Logger,
	INestApplication,
} from '@nestjs/common';
import {
	DocumentBuilder,
	SwaggerModule,
	OpenAPIObject,
	SwaggerCustomOptions,
} from '@nestjs/swagger';
import helmet from 'helmet';
import * as compression from 'compression';

import { AppModule }                   from './app.module';
import { ENVS }                        from './config/envs';
import { PrismaGlobalExceptionFilter } from './prisma/prisma-exception.filter';

async function bootstrap(): Promise<void> {
	const logger: Logger        = new Logger( 'Bootstrap' );
	const app: INestApplication = await NestFactory.create( AppModule );

	const expressInstance = app.getHttpAdapter().getInstance() as {
		set : ( key: string, value: unknown ) => void;
	};
	expressInstance.set( 'trust proxy', 1 );

	app.enableShutdownHooks();
	app.useGlobalFilters( new PrismaGlobalExceptionFilter() );

	app.use( helmet() );
	app.use( compression() );

	app.setGlobalPrefix( 'api/v1' );
	app.enableCors({
		origin      : ENVS.ALLOWED_ORIGINS,
		credentials : true,
	});
	app.useGlobalPipes(
		new ValidationPipe({
			whitelist            : true,
			transform            : true,
			forbidNonWhitelisted : true,
		}),
	);

	if ( ENVS.NODE_ENV !== 'production' ) {
		const swaggerConfig: Omit<OpenAPIObject, 'paths'> = new DocumentBuilder()
			.setTitle( 'Glow By Ari API' )
			.setDescription( 'Documentación de la API de Glow By Ari' )
			.setVersion( '1.0' )
			.build();

		const document: OpenAPIObject = SwaggerModule.createDocument( app, swaggerConfig );

		const swaggerCustomOptions: SwaggerCustomOptions = {
			useGlobalPrefix : true,
		};

		SwaggerModule.setup( 'docs', app, document, swaggerCustomOptions );
		logger.log( `Swagger disponible en http://localhost:${ ENVS.PORT }/api/v1/docs` );
	}

	await app.listen( ENVS.PORT );
	logger.log( `Glow By Ari Backend escuchando en http://localhost:${ ENVS.PORT }/api/v1 (${ ENVS.NODE_ENV })` );
}

bootstrap().catch( ( err: unknown ): void => {
	console.error( 'Error fatal al iniciar la aplicación:', err );
	process.exit( 1 );
} );
