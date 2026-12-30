import connectRequest from '../fetch.service';
import {
	FileManagerService,
	FileManagerPartialUploadError,
} from './file-manager.service';

jest.mock( '../fetch.service', () => {
	const actual = jest.requireActual( '../fetch.service' );
	return {
		...actual,
		__esModule : true,
		default    : jest.fn(),
	};
});

const mockedConnectRequest = connectRequest as jest.MockedFunction<typeof connectRequest>;

const createMockFile = ( index: number ): Express.Multer.File => ({
	fieldname    : 'files',
	originalname : `img-${ index }.png`,
	encoding     : '7bit',
	mimetype     : 'image/png',
	size         : 4,
	buffer       : Buffer.from( [ 1, 2, 3, 4 ] ),
} as Express.Multer.File);

describe( 'FileManagerService', (): void => {
	let service: FileManagerService;

	beforeEach( (): void => {
		jest.clearAllMocks();
		service = new FileManagerService();
	});

	it( 'divide 35 archivos en lotes de 30 y 5 con Authorization Bearer y timeoutMs 90000', async (): Promise<void> => {
		const files: Express.Multer.File[] = Array.from( { length : 35 }, ( _v, i: number ) => createMockFile( i ) );

		mockedConnectRequest
			.mockResolvedValueOnce({
				successes : Array.from( { length : 30 }, ( _v, i: number ) => ({
					secure_url    : `https://res.cloudinary.com/demo/image/upload/img-${ i }.avif`,
					public_id     : `img-${ i }`,
					resource_type : 'image',
				}) ),
				failures  : [],
			})
			.mockResolvedValueOnce({
				successes : Array.from( { length : 5 }, ( _v, i: number ) => ({
					secure_url    : `https://res.cloudinary.com/demo/image/upload/img-${ 30 + i }.avif`,
					public_id     : `img-${ 30 + i }`,
					resource_type : 'image',
				}) ),
				failures  : [],
			});

		const result = await service.uploadMultiple( files, 'products', 'test-slug' );

		expect( result.length ).toBe( 35 );
		expect( mockedConnectRequest ).toHaveBeenCalledTimes( 2 );
		expect( mockedConnectRequest.mock.calls[ 0 ][ 0 ].timeoutMs ).toBe( 90_000 );
		expect( mockedConnectRequest.mock.calls[ 0 ][ 0 ].headers?.Authorization ).toMatch( /^Bearer / );
	});

	it( 'lanza FileManagerPartialUploadError con uploadedSoFar cuando falla el segundo lote', async (): Promise<void> => {
		const files: Express.Multer.File[] = Array.from( { length : 32 }, ( _v, i: number ) => createMockFile( i ) );

		mockedConnectRequest
			.mockResolvedValueOnce({
				successes : Array.from( { length : 30 }, ( _v, i: number ) => ({
					secure_url    : `https://res.cloudinary.com/demo/image/upload/img-${ i }.avif`,
					public_id     : `img-${ i }`,
					resource_type : 'image',
				}) ),
				failures  : [],
			})
			.mockResolvedValueOnce({
				successes : [
					{
						secure_url    : 'https://res.cloudinary.com/demo/image/upload/img-30.avif',
						public_id     : 'img-30',
						resource_type : 'image',
					},
				],
				failures  : [ { filename : 'img-31.png', error : 'failed' } ],
			});

		await expect( service.uploadMultiple( files, 'products', 'test-slug' ) ).rejects.toThrow( FileManagerPartialUploadError );

		try {
			mockedConnectRequest
				.mockResolvedValueOnce({
					successes : Array.from( { length : 30 }, ( _v, i: number ) => ({
						secure_url    : `https://res.cloudinary.com/demo/image/upload/img-${ i }.avif`,
						public_id     : `img-${ i }`,
						resource_type : 'image',
					}) ),
					failures  : [],
				})
				.mockResolvedValueOnce({
					successes : [],
					failures  : [ { filename : 'img-31.png', error : 'failed' } ],
				});

			await service.uploadMultiple( files, 'products', 'test-slug' );
		} catch ( error ) {
			expect( error ).toBeInstanceOf( FileManagerPartialUploadError );
			expect( ( error as FileManagerPartialUploadError ).uploadedSoFar.length ).toBe( 30 );
		}
	});

	it( 'quita solo la última extensión conocida en deleteOneFile y maneja 404 en deleteFolder', async (): Promise<void> => {
		mockedConnectRequest.mockResolvedValueOnce({ result : 'ok' });
		await service.deleteOneFile( 'products', 'slug-1', 'foto.v2.AVIF' );

		const calledEndpoint: string = mockedConnectRequest.mock.calls[ 0 ][ 0 ].endpoint;
		expect( decodeURIComponent( calledEndpoint ) ).toContain( 'products|slug-1|foto.v2' );

		mockedConnectRequest.mockRejectedValueOnce({
			message : 'Not found',
			code    : 'HTTP_404',
			status  : 404,
		});

		await expect( service.deleteFolder( 'products', 'slug-inexistente' ) ).resolves.toBeUndefined();
	});
});
