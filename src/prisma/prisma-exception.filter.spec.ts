import { ArgumentsHost, HttpStatus } from '@nestjs/common';
import { Prisma }                    from '@prisma/client';

import { PrismaGlobalExceptionFilter } from './prisma-exception.filter';

interface MockResponseState {
	statusCode : number | null;
	body       : unknown;
}

const createMockHost = (): { host : ArgumentsHost; state : MockResponseState } => {
	const state: MockResponseState = {
		statusCode : null,
		body       : null,
	};

	const response = {
		status : ( code: number ) => {
			state.statusCode = code;
			return response;
		},
		json   : ( payload: unknown ) => {
			state.body = payload;
			return response;
		},
	};

	const host = {
		switchToHttp : () => ({
			getResponse : () => response,
		}),
	} as unknown as ArgumentsHost;

	return { host, state };
};

describe( 'PrismaGlobalExceptionFilter', (): void => {
	const filter: PrismaGlobalExceptionFilter = new PrismaGlobalExceptionFilter();

	it( 'mapea P2002 a 409 Conflict', (): void => {
		const { host, state } = createMockHost();
		const error = new Prisma.PrismaClientKnownRequestError( 'Unique failed', {
			code          : 'P2002',
			clientVersion : '7.10.1',
			meta          : { target : [ 'slug' ] },
		});

		filter.catch( error, host );

		expect( state.statusCode ).toBe( HttpStatus.CONFLICT );
		expect( state.body ).toMatchObject({ statusCode : 409, code : 'P2002' });
	});

	it( 'mapea P2003 a 400 Bad Request', (): void => {
		const { host, state } = createMockHost();
		const error = new Prisma.PrismaClientKnownRequestError( 'FK failed', {
			code          : 'P2003',
			clientVersion : '7.10.1',
		});

		filter.catch( error, host );

		expect( state.statusCode ).toBe( HttpStatus.BAD_REQUEST );
		expect( state.body ).toMatchObject({ statusCode : 400, code : 'P2003' });
	});

	it( 'mapea P2025 a 404 Not Found', (): void => {
		const { host, state } = createMockHost();
		const error = new Prisma.PrismaClientKnownRequestError( 'Not found', {
			code          : 'P2025',
			clientVersion : '7.10.1',
		});

		filter.catch( error, host );

		expect( state.statusCode ).toBe( HttpStatus.NOT_FOUND );
		expect( state.body ).toMatchObject({ statusCode : 404, code : 'P2025' });
	});

	it( 'mapea PrismaClientValidationError a 400 Bad Request', (): void => {
		const { host, state } = createMockHost();
		const error = new Prisma.PrismaClientValidationError( 'Invalid arg', {
			clientVersion : '7.10.1',
		});

		filter.catch( error, host );

		expect( state.statusCode ).toBe( HttpStatus.BAD_REQUEST );
		expect( state.body ).toMatchObject({ statusCode : 400, code : 'PRISMA_VALIDATION_ERROR' });
	});
});
