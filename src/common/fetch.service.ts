import { METHOD } from './http-codes';

export interface Connect {
	endpoint   : string;
	method?    : METHOD;
	body?      : BodyInit | Record<string, unknown>;
	headers?   : Record<string, string>;
	timeoutMs? : number;
}

export interface ApiError {
	message : string;
	code    : string;
	status? : number;
	data?   : unknown;
}

const DEFAULT_TIMEOUT_MS: number = 15_000;

export const isApiError = ( error: unknown ): error is ApiError =>
	typeof error === 'object' && error !== null && 'message' in error && 'code' in error;

export default async function connectRequest<T>({
	method = METHOD.GET,
	body,
	endpoint,
	headers = {},
	timeoutMs = DEFAULT_TIMEOUT_MS,
}: Connect ): Promise<T | ApiError> {
	const isFullUrl: boolean  = endpoint.startsWith( 'http' );
	const url: string         = isFullUrl ? endpoint : `/api/${ endpoint }`;
	const isFormData: boolean = typeof FormData !== 'undefined' && body instanceof FormData;
	const requestBody: BodyInit | undefined = isFormData
		? ( body as FormData )
		: ( body !== undefined ? ( typeof body === 'string' ? body : JSON.stringify( body ) ) : undefined );

	const response: Response = await fetch( url, {
		method,
		body    : requestBody,
		cache   : 'no-cache',
		signal  : AbortSignal.timeout( timeoutMs ),
		headers : {
			...( !isFormData && { 'Content-Type' : 'application/json' } ),
			Accept : 'application/json',
			...headers,
		},
	});

	if ( !response.ok ) {
		const errorData: { message? : string } = await response.json().catch( () => ({}) );

		throw {
			message : errorData.message || 'Request failed',
			code    : `HTTP_${ response.status }`,
			status  : response.status,
			data    : errorData,
		} as ApiError;
	}

	if ( response.status === 204 ) {
		return true as T;
	}

	return await response.json() as T;
}
