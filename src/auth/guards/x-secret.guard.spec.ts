import { ExecutionContext, ForbiddenException } from '@nestjs/common';

import { XSecretGuard, XAdminSecretGuard } from './x-secret.guard';
import { ENVS }                            from '../../config/envs';

const createMockContext = ( secretHeader?: string | string[] ): ExecutionContext => {
	const headers: Record<string, string | string[] | undefined> = {
		'x-secret' : secretHeader,
	};

	return {
		switchToHttp : () => ({
			getRequest : () => ({ headers }),
		}),
	} as unknown as ExecutionContext;
};

describe( 'XSecretGuard & XAdminSecretGuard', (): void => {
	const originalPublic: string = ENVS.X_SECRET;
	const originalAdmin: string  = ENVS.X_ADMIN_SECRET;

	beforeEach( (): void => {
		ENVS.X_SECRET       = 'public_secret_value_1234567890';
		ENVS.X_ADMIN_SECRET = 'admin_secret_value_0987654321';
	});

	afterAll( (): void => {
		ENVS.X_SECRET       = originalPublic;
		ENVS.X_ADMIN_SECRET = originalAdmin;
	});

	it( 'permite acceso en XSecretGuard con clave pública o admin', (): void => {
		const guard: XSecretGuard = new XSecretGuard();

		expect( guard.canActivate( createMockContext( ENVS.X_SECRET ) ) ).toBe( true );
		expect( guard.canActivate( createMockContext( ENVS.X_ADMIN_SECRET ) ) ).toBe( true );
	});

	it( 'rechaza en XSecretGuard si falta el header o es inválido', (): void => {
		const guard: XSecretGuard = new XSecretGuard();

		expect( () => guard.canActivate( createMockContext( undefined ) ) ).toThrow( ForbiddenException );
		expect( () => guard.canActivate( createMockContext( 'wrong' ) ) ).toThrow( ForbiddenException );
	});

	it( 'permite en XAdminSecretGuard solo la clave administrativa', (): void => {
		const guard: XAdminSecretGuard = new XAdminSecretGuard();

		expect( guard.canActivate( createMockContext( ENVS.X_ADMIN_SECRET ) ) ).toBe( true );
		expect( () => guard.canActivate( createMockContext( ENVS.X_SECRET ) ) ).toThrow( ForbiddenException );
		expect( () => guard.canActivate( createMockContext( undefined ) ) ).toThrow( ForbiddenException );
	});
});
