import { Injectable, BadRequestException, Logger } from '@nestjs/common';

import
connectRequest, {
	isApiError,
}                   from '../fetch.service';
import { ENVS }     from '../../config/envs';
import { METHOD }   from '../http-codes';


interface RespondeFileManager {
	result	: string;
}


export interface IUploadMultiplePayload {
	folder		: string;
	format?		: string;
	width?		: number;
	height?		: number;
	quality?	: string | number;
	auto?		: boolean;
	effects?	: string[];
}


export interface ResponeFileUpload {
	secure_url		: string;
	public_id		: string;
	resource_type	: string;
}


export interface ICloudinaryMultipleUploadFailure {
	filename	: string;
	error		: string;
}


export interface ICloudinaryMultipleUploadResponse {
	successes	: ResponeFileUpload[];
	failures	: ICloudinaryMultipleUploadFailure[];
}


export interface FileManagerErrorPayload {
	message	: string;
	code	: string;
}


export class FileManagerPartialUploadError extends BadRequestException {
	readonly uploadedSoFar	: ResponeFileUpload[];
	readonly errorCode		: string;

	constructor(
		message: string,
		errorCode: string,
		uploadedSoFar: ResponeFileUpload[],
	) {
		const payload: FileManagerErrorPayload = {
			message,
			code	: errorCode,
		};

		super( payload );
		this.uploadedSoFar = uploadedSoFar;
		this.errorCode = errorCode;
	}
}


export type TypeFolder = 'products' | 'kits' | 'labs';


const extensionsImgVideo: string[] = [
	'jpg',
	'jpeg',
	'png',
	'webp',
	'gif',
	'bmp',
	'svg',
	'avif',
	'mp4',
	'mov',
	'webm',
	'avi',
	'mkv',
	'flv',
	'wmv',
];


const UPLOAD_MULTIPLE_TIMEOUT_MS: number = 90_000;
const DEFAULT_FILE_OP_TIMEOUT_MS: number = 60_000;

@Injectable()
export class FileManagerService {
	readonly #logger: Logger = new Logger( FileManagerService.name );

	private readonly baseUrl: string     = ENVS.FILE_MANAGER.URL;
	private readonly folder: string      = ENVS.FILE_MANAGER.FOLDER;
	private readonly token: string       = ENVS.FILE_MANAGER.TOKEN;
	private readonly MAX_RETRIES: number = ENVS.FILE_MANAGER.MAX_RETRIES || 3;
	private readonly RETRY_DELAY: number = ENVS.FILE_MANAGER.RETRY_DELAY || 2000;
	private readonly FORMAT: string      = ENVS.FILE_MANAGER.FORMAT || 'avif';
	private readonly QUALITY: number     = ENVS.FILE_MANAGER.QUALITY || 50;
	private readonly BATCH_SIZE: number  = ENVS.FILE_MANAGER.BATCH_SIZE || 30;


	#getAuthHeaders(): Record<string, string> {
		return {
			'Authorization'	: `Bearer ${ this.token }`,
		};
	}


	#stripKnownExtension( fileName: string ): string {
		const parts: string[] = fileName.split( '.' );

		if ( parts.length <= 1 ) {
			return fileName;
		}

		const lastExtension: string = parts[ parts.length - 1 ].toLowerCase();

		if ( extensionsImgVideo.includes( lastExtension ) ) {
			return parts.slice( 0, -1 ).join( '.' );
		}

		return fileName;
	}


	#formatErrorDetails( error: unknown ): string {
		if ( isApiError( error ) ) {
			return `status=${ error.status ?? 'unknown' } code=${ error.code } message=${ error.message }`;
		}

		if ( error instanceof Error ) {
			return error.message;
		}

		return String( error );
	}


	#isNotFoundApiError( error: unknown ): boolean {
		return isApiError( error ) && error.status === 404;
	}


	#buildErrorException( message: string, code: string ): BadRequestException {
		const payload: FileManagerErrorPayload = {
			message,
			code,
		};

		return new BadRequestException( payload );
	}


	private async withRetry<T>( operation: () => Promise<T> ): Promise<T> {
		let lastError: unknown;

		for ( let attempt: number = 1; attempt <= this.MAX_RETRIES; attempt++ ) {
			try {
				return await operation();
			} catch ( error ) {
				lastError = error;

				if ( attempt < this.MAX_RETRIES ) {
					const delay: number = this.RETRY_DELAY * attempt;
					await new Promise( ( resolve ) => setTimeout( resolve, delay ) );
				}
			}
		}

		throw lastError;
	}


	async uploadMultiple(
		files           : Express.Multer.File[],
		typeFolder      : TypeFolder,
		subfolderId?    : string,
	): Promise<ResponeFileUpload[]> {
		if ( !files || files.length === 0 ) {
			return [];
		}

		const uploadedSoFar : ResponeFileUpload[]   = [];
		const endpoint      : string                = `${ this.baseUrl }/${ ENVS.FILE_MANAGER.MULTIPLE_UPLOAD_ENDPOINT }`;
		const folderPath    : string                = subfolderId
			? `${ this.folder }|${ typeFolder }|${ subfolderId }`
			: this.folder;

		try {
			for ( let start: number = 0; start < files.length; start += this.BATCH_SIZE ) {
				const batch     : Express.Multer.File[] = files.slice( start, start + this.BATCH_SIZE );
				const formData  : FormData              = new FormData();

				const uploadPayload: IUploadMultiplePayload[] = batch.map( ( file: Express.Multer.File ): IUploadMultiplePayload => {
					const isVideo: boolean = file.mimetype.startsWith( 'video/' );

					if ( isVideo ) {
						return {
							folder	: folderPath,
							auto	: true,
						};
					}

					return {
						folder	: folderPath,
						quality	: this.QUALITY,
						format	: this.FORMAT,
					};
				});

				formData.append( 'upload', JSON.stringify( uploadPayload ));

				batch.forEach( ( file: Express.Multer.File ): void => {
					const blob: Blob = new Blob( [ new Uint8Array( file.buffer ) ], { type: file.mimetype });

					formData.append( 'files', blob, file.originalname );
				});

				const response = await connectRequest<ICloudinaryMultipleUploadResponse>({
					endpoint,
					method    : METHOD.POST,
					body      : formData,
					headers   : this.#getAuthHeaders(),
					timeoutMs : UPLOAD_MULTIPLE_TIMEOUT_MS,
				});

				if ( isApiError( response )) {
					this.#logger.error( `Error API en uploadMultiple (${ folderPath }): ${ this.#formatErrorDetails( response ) }` );
					throw new FileManagerPartialUploadError(
						'Error al subir los archivos múltiples',
						'FG-FM-UPLOAD-001',
						uploadedSoFar,
					);
				}

				const batchSuccesses: ResponeFileUpload[] = ( response.successes || [] ).map( ( success: ResponeFileUpload ): ResponeFileUpload => ({
					secure_url		: success.secure_url,
					public_id		: success.public_id,
					resource_type	: success.resource_type,
				}));

				uploadedSoFar.push( ...batchSuccesses );

				if (( response.failures && response.failures.length > 0 ) || batchSuccesses.length !== batch.length ) {
					this.#logger.warn(
						`Subida parcial en uploadMultiple (${ folderPath }, lote ${ start }-${ start + batch.length - 1 }): ${ JSON.stringify( response.failures || [] ) }`,
					);

					throw new FileManagerPartialUploadError(
						'Algunos archivos no se pudieron procesar en el servicio de archivos',
						'FG-FM-UPLOAD-002',
						uploadedSoFar,
					);
				}
			}

			return uploadedSoFar;
		} catch ( error ) {
			if ( error instanceof FileManagerPartialUploadError ) {
				throw error;
			}

			this.#logger.error( `Fallo en uploadMultiple (${ folderPath }): ${ this.#formatErrorDetails( error ) }` );

			throw new FileManagerPartialUploadError(
				'Error en el servicio de archivos múltiples',
				'FG-FM-UPLOAD-001',
				uploadedSoFar,
			);
		}
	}


	async upload( file: Express.Multer.File ): Promise<string> {
		if ( !file ) {
			throw this.#buildErrorException( 'Archivo no proporcionado', 'FG-FM-UPLOAD-004' );
		}

		try {
			return await this.withRetry( async (): Promise<string> => {
				const formData  : FormData  = new FormData();
				const blob      : Blob      = new Blob( [ new Uint8Array( file.buffer ) ], { type: file.mimetype } );
				const endpoint  : string    = `${ this.baseUrl }/upload/${ encodeURIComponent( this.folder ) }?format=${ this.FORMAT }&quality=${ this.QUALITY }`;

				formData.append( 'file', blob, file.originalname );

				const response = await connectRequest<ResponeFileUpload>({
					endpoint,
					method    : METHOD.POST,
					body      : formData,
					headers   : this.#getAuthHeaders(),
					timeoutMs : DEFAULT_FILE_OP_TIMEOUT_MS,
				});

				if ( isApiError( response ) ) {
					throw response;
				}

				return response.secure_url;
			});
		} catch ( error ) {
			this.#logger.error( `Fallo en upload (${ this.folder }): ${ this.#formatErrorDetails( error ) }` );
			throw this.#buildErrorException( 'Error en el servicio de archivos', 'FG-FM-UPLOAD-003' );
		}
	}


	async deleteOneFile(
		typeFolder: TypeFolder,
		subfolderId: string,
		urlId: string,
	): Promise<void> {
		const fileUrl       : string = this.#stripKnownExtension( urlId );
		const deletePath    : string = `${ this.folder }|${ typeFolder }|${ subfolderId }|${ fileUrl }`;
		const endpoint      : string = `${ this.baseUrl }/${ ENVS.FILE_MANAGER.DELETE_ENDPOINT }/${ encodeURIComponent( deletePath ) }`;

		try {
			await this.withRetry( async (): Promise<void> => {
				const response = await connectRequest<RespondeFileManager>({
					endpoint,
					method	: METHOD.DELETE,
					headers	: this.#getAuthHeaders(),
				});

				if ( !response ) {
					throw new Error( 'Respuesta vacía al eliminar archivo' );
				}

				if ( isApiError( response )) {
					throw response;
				}

				if ( response.result === 'not found' ) {
					this.#logger.warn( `Archivo no encontrado en Cloudinary al eliminar (${ deletePath }), se omite` );
					return;
				}

				if ( response.result !== 'ok' ) {
					throw new Error( `Resultado inesperado al eliminar archivo: ${ response.result }` );
				}
			});
		} catch ( error ) {
			this.#logger.error( `Fallo en deleteOneFile (${ deletePath }): ${ this.#formatErrorDetails( error ) }` );
			throw this.#buildErrorException( 'Error al eliminar archivo en el servicio de archivos', 'FG-FM-DEL-001' );
		}
	}


	async deleteFiles(
		typeFolder  : TypeFolder,
		subfolderId : string,
		fileNames   : string[],
	): Promise<void> {
		if ( !fileNames || fileNames.length === 0 ) {
			return;
		}

		const folderPath    : string    = `${ this.folder }|${ typeFolder }|${ subfolderId }`;
		const endpoint      : string    = `${ this.baseUrl }/${ ENVS.FILE_MANAGER.MULTIPLE_DELETE_FILES_ENDPOINT }?path=${ encodeURIComponent( folderPath ) }`;
		const fileIds       : string[]  = fileNames.map( ( id: string ): string => this.#stripKnownExtension( id ) );

		try {
			await this.withRetry( async (): Promise<void> => {
				const response = await connectRequest<unknown>({
					endpoint,
					method    : METHOD.POST,
					body      : { files : fileIds },
					headers   : this.#getAuthHeaders(),
					timeoutMs : DEFAULT_FILE_OP_TIMEOUT_MS,
				});

				if ( isApiError( response ) ) {
					throw response;
				}
			});
		} catch ( error ) {
			this.#logger.error( `Fallo en deleteFiles (${ folderPath }): ${ this.#formatErrorDetails( error ) }` );
			throw this.#buildErrorException( 'Error al eliminar archivos por lote', 'FG-FM-DEL-002' );
		}
	}


	async deleteFolder(
		typeFolder: TypeFolder,
		subfolderId: string,
	): Promise<void> {
		const folderPath: string = `${ this.folder }|${ typeFolder }|${ subfolderId }`;
		const endpoint: string = `${ this.baseUrl }/${ ENVS.FILE_MANAGER.MULTIPLE_DELETE_ENDPOINT }/${ encodeURIComponent( folderPath ) }`;

		try {
			await this.withRetry( async (): Promise<void> => {
				try {
					const response = await connectRequest<unknown>({
						endpoint,
						method    : METHOD.DELETE,
						headers   : this.#getAuthHeaders(),
						timeoutMs : DEFAULT_FILE_OP_TIMEOUT_MS,
					});

					if ( isApiError( response ) ) {
						if ( response.status === 404 ) {
							this.#logger.warn( `Carpeta '${ folderPath }' no encontrada en Cloudinary, se omite eliminación` );
							return;
						}

						throw response;
					}
				} catch ( error ) {
					if ( this.#isNotFoundApiError( error ) ) {
						this.#logger.warn( `Carpeta '${ folderPath }' no encontrada en Cloudinary, se omite eliminación` );
						return;
					}

					throw error;
				}
			});
		} catch ( error ) {
			this.#logger.error( `Fallo en deleteFolder (${ folderPath }): ${ this.#formatErrorDetails( error ) }` );
			throw this.#buildErrorException( 'Error al eliminar la carpeta completa', 'FG-FM-DEL-003' );
		}
	}
}
