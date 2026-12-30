import { timingSafeEqual } from 'node:crypto';
import {
	CanActivate,
	ExecutionContext,
	Injectable,
	ForbiddenException,
} from '@nestjs/common';
import { Request } from 'express';
import { ENVS } from '../../config/envs';

const safeCompareSecret = ( provided: string, expected: string ): boolean => {
	const providedBuffer: Buffer = Buffer.from( provided, 'utf8' );
	const expectedBuffer: Buffer = Buffer.from( expected, 'utf8' );

	if ( providedBuffer.length !== expectedBuffer.length ) {
		return false;
	}

	return timingSafeEqual( providedBuffer, expectedBuffer );
};

@Injectable()
export class XSecretGuard implements CanActivate {
	canActivate( context: ExecutionContext ): boolean {
		const req: Request = context.switchToHttp().getRequest<Request>();
		const secretHeader: string | string[] | undefined = req.headers[ 'x-secret' ];

		if ( typeof secretHeader !== 'string' || secretHeader.length === 0 ) {
			throw new ForbiddenException( 'Acceso denegado: header x-secret inválido o faltante' );
		}

		const matchesPublic: boolean = safeCompareSecret( secretHeader, ENVS.X_SECRET );
		const matchesAdmin: boolean  = safeCompareSecret( secretHeader, ENVS.X_ADMIN_SECRET );

		if ( !matchesPublic && !matchesAdmin ) {
			throw new ForbiddenException( 'Acceso denegado: header x-secret inválido o faltante' );
		}

		return true;
	}
}

@Injectable()
export class XAdminSecretGuard implements CanActivate {
	canActivate( context: ExecutionContext ): boolean {
		const req: Request = context.switchToHttp().getRequest<Request>();
		const secretHeader: string | string[] | undefined = req.headers[ 'x-secret' ];

		if ( typeof secretHeader !== 'string' || secretHeader.length === 0 ) {
			throw new ForbiddenException( 'Acceso denegado: se requiere clave administrativa válida' );
		}

		if ( !safeCompareSecret( secretHeader, ENVS.X_ADMIN_SECRET ) ) {
			throw new ForbiddenException( 'Acceso denegado: se requiere clave administrativa válida' );
		}

		return true;
	}
}
