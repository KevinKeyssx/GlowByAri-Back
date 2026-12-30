import {
	ArgumentsHost,
	Catch,
	ExceptionFilter,
	HttpStatus,
	Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

export interface PrismaErrorResponseBody {
	statusCode : number;
	message    : string;
	code       : string;
}

@Catch( Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError )
export class PrismaGlobalExceptionFilter implements ExceptionFilter {
	readonly #logger: Logger = new Logger( PrismaGlobalExceptionFilter.name );

	catch(
		exception : Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientValidationError,
		host      : ArgumentsHost,
	): void {
		const res: Response = host.switchToHttp().getResponse<Response>();

		if ( exception instanceof Prisma.PrismaClientValidationError ) {
			this.#logger.warn( `Prisma validation error: ${ exception.message }` );

			const body: PrismaErrorResponseBody = {
				statusCode : HttpStatus.BAD_REQUEST,
				message    : 'Los datos o filtros enviados no son válidos.',
				code       : 'PRISMA_VALIDATION_ERROR',
			};

			res.status( body.statusCode ).json( body );
			return;
		}

		const code: string = exception.code;
		let body: PrismaErrorResponseBody;

		switch ( code ) {
			case 'P2002': {
				const rawTarget: unknown = exception.meta?.target;
				const targetList: string = Array.isArray( rawTarget )
					? rawTarget.map( ( item: unknown ): string => String( item ) ).join( ', ' )
					: ( typeof rawTarget === 'string' ? rawTarget : '' );

				this.#logger.warn( `Prisma unique constraint violation (${ code }): ${ targetList || exception.message }` );

				body = {
					statusCode : HttpStatus.CONFLICT,
					message    : targetList
						? `Ya existe un registro con ese valor único (${ targetList }).`
						: 'Ya existe un registro con ese valor único.',
					code,
				};
				break;
			}
			case 'P2003': {
				this.#logger.warn( `Prisma foreign key violation (${ code }): ${ exception.message }` );

				body = {
					statusCode : HttpStatus.BAD_REQUEST,
					message    : 'Referencia inválida o registro en uso por otra entidad.',
					code,
				};
				break;
			}
			case 'P2025': {
				this.#logger.warn( `Prisma record not found (${ code }): ${ exception.message }` );

				body = {
					statusCode : HttpStatus.NOT_FOUND,
					message    : 'El registro solicitado no existe.',
					code,
				};
				break;
			}
			default: {
				this.#logger.error( `Prisma known request error (${ code }): ${ exception.message }` );

				body = {
					statusCode : HttpStatus.BAD_REQUEST,
					message    : 'No se pudo completar la operación en la base de datos.',
					code,
				};
				break;
			}
		}

		res.status( body.statusCode ).json( body );
	}
}
