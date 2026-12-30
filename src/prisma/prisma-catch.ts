import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	InternalServerErrorException,
	Logger,
	NotFoundException,
	UnauthorizedException,
	UnprocessableEntityException,
} from '@nestjs/common';

export enum ERROR_MESSAGES {
	ALREADY_EXISTS = 'P2002',
	FOREIGN_KEY    = 'P2003',
	NOT_UNIQUE     = 'P2004',
	NOT_NULL       = 'P2005',
	NOT_EXIST      = 'P2025',
	UNKNOWN        = 'P0000x',
}

interface PrismaErrorLike {
	status?  : number;
	code?    : string;
	message? : string;
	meta?    : {
		modelName?          : string;
		driverAdapterError? : {
			cause? : {
				originalMessage? : string;
			};
		};
	};
}

const asPrismaErrorLike = ( exception: unknown ): PrismaErrorLike => {
	if ( typeof exception === 'object' && exception !== null ) {
		return exception as PrismaErrorLike;
	}

	return {};
};

export class PrismaException {
	static readonly #logger: Logger = new Logger( PrismaException.name );

	static catch( exception: unknown, message?: string ): never {
		const err: PrismaErrorLike = asPrismaErrorLike( exception );
		const internalDetail: string =
			err.meta?.driverAdapterError?.cause?.originalMessage
			|| err.message
			|| ( exception instanceof Error ? exception.message : String( exception ) );

		this.#logger.error( `Database/Service error (status=${ err.status ?? 'n/a' }, code=${ err.code ?? 'n/a' }): ${ internalDetail }` );

		const safeMessage: string = message || 'Error al procesar la solicitud.';

		if ( err.status === 400 ) {
			throw new BadRequestException( safeMessage );
		}

		if ( err.status === 401 ) {
			throw new UnauthorizedException( message || 'No autorizado.' );
		}

		if ( err.status === 403 ) {
			throw new ForbiddenException( message || 'Acceso denegado.' );
		}

		if ( err.status === 404 ) {
			throw new NotFoundException( message || 'Recurso no encontrado.' );
		}

		if ( err.status === 409 ) {
			throw new ConflictException( message || 'El recurso ya existe o presenta un conflicto.' );
		}

		if ( err.status === 422 ) {
			throw new UnprocessableEntityException( safeMessage );
		}

		if ( err.code === ERROR_MESSAGES.ALREADY_EXISTS ) {
			throw new ConflictException( `${ message ?? err.meta?.modelName ?? 'El registro' } ya existe.` );
		}

		if ( err.code === ERROR_MESSAGES.FOREIGN_KEY ) {
			throw new BadRequestException( message ?? 'El registro está en uso o referencia una entidad inválida.' );
		}

		if ( err.code === ERROR_MESSAGES.NOT_EXIST ) {
			throw new NotFoundException( `${ message ?? 'El registro' } no existe.` );
		}

		throw new InternalServerErrorException( `Error interno inesperado (${ ERROR_MESSAGES.UNKNOWN }).` );
	}
}
