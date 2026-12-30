import 'dotenv/config';
import * as joi from 'joi';

export type NodeEnv = 'development' | 'production' | 'test';

interface EnvVars {
	NODE_ENV                                   : NodeEnv;
	PORT                                       : number;
	DATABASE_URL                               : string;
	ALLOWED_ORIGINS                            : string;
	X_SECRET                                   : string;
	X_ADMIN_SECRET?                            : string;
	ENABLE_SEED                                : boolean;

	FILE_UPLOAD_LIMIT                          : number;
	FILE_MANAGER_URL                           : string;
	FILE_MANAGE_DELETE_ENDPOINT                : string;
	FILE_MANAGE_MULTIPLE_UPLOAD_ENDPOINT       : string;
	FILE_MANAGE_MULTIPLE_DELETE_ENDPOINT       : string;
	FILE_MANAGE_MULTIPLE_DELETE_FILES_ENDPOINT : string;
	FILE_MANAGER_FOLDER                        : string;
	FILE_MANAGER_FORMAT?                       : string;
	FILE_MANAGER_QUALITY?                      : number;
	FILE_MANAGER_MAX_RETRIES?                  : number;
	FILE_MANAGER_RETRY_DELAY?                  : number;
	FILE_MANAGER_TOKEN                         : string;
	FILE_MANAGER_BATCH_SIZE                    : number;
	CLOUDINARY_BASE_URL                        : string;
	ALLOW_NEGATIVE_STOCK                       : boolean;

	EMAIL_FROM                                 : string;
	RESEND_API_KEY                             : string;
	ADMIN_EMAILS                               : string;
	ABUSE_TO                                   : string;
}

const DEFAULT_X_SECRET: string       = 'fashion_glow_x_secret_change_me';
const MIN_PROD_SECRET_LENGTH: number = 32;

const envsSchema = joi.object({
	NODE_ENV                                   : joi.string().valid( 'development', 'production', 'test' ).default( 'development' ),
	PORT                                       : joi.number().required(),
	DATABASE_URL                               : joi.string().required(),
	ALLOWED_ORIGINS                            : joi.string().default( 'http://localhost:5173,http://localhost:5174' ),
	X_SECRET                                   : joi.string().default( DEFAULT_X_SECRET ),
	X_ADMIN_SECRET                             : joi.string().optional().allow( '' ),
	ENABLE_SEED                                : joi.boolean().default( false ),

	FILE_UPLOAD_LIMIT                          : joi.number().default( 20 ),
	FILE_MANAGER_URL                           : joi.string().required(),
	FILE_MANAGE_DELETE_ENDPOINT                : joi.string().required(),
	FILE_MANAGE_MULTIPLE_UPLOAD_ENDPOINT       : joi.string().required(),
	FILE_MANAGE_MULTIPLE_DELETE_ENDPOINT       : joi.string().required(),
	FILE_MANAGE_MULTIPLE_DELETE_FILES_ENDPOINT : joi.string().required(),
	FILE_MANAGER_FOLDER                        : joi.string().required(),
	FILE_MANAGER_FORMAT                        : joi.string().optional(),
	FILE_MANAGER_QUALITY                       : joi.number().optional(),
	FILE_MANAGER_MAX_RETRIES                   : joi.number().optional(),
	FILE_MANAGER_RETRY_DELAY                   : joi.number().optional(),
	FILE_MANAGER_TOKEN                         : joi.string().required(),
	FILE_MANAGER_BATCH_SIZE                    : joi.number().integer().min( 1 ).default( 30 ),
	CLOUDINARY_BASE_URL                        : joi.string().uri().required(),
	ALLOW_NEGATIVE_STOCK                       : joi.boolean().default( false ),

	EMAIL_FROM                                 : joi.string().required(),
	RESEND_API_KEY                             : joi.string().required(),
	ADMIN_EMAILS                               : joi.string().required(),
	ABUSE_TO                                   : joi.string().required(),
})
.unknown( true );

const { error, value } = envsSchema.validate( process.env );

if ( error ) {
	throw new Error( `Config validation error: ${ error.message }` );
}

const envVars: EnvVars = value;

if ( envVars.NODE_ENV === 'production' ) {
	if ( !envVars.X_SECRET || envVars.X_SECRET === DEFAULT_X_SECRET || envVars.X_SECRET.length < MIN_PROD_SECRET_LENGTH ) {
		throw new Error(
			`Config validation error: X_SECRET en producción debe tener al menos ${ MIN_PROD_SECRET_LENGTH } caracteres y no usar el valor de ejemplo.`,
		);
	}

	const trimmedAdminSecret: string | undefined = envVars.X_ADMIN_SECRET?.trim();
	if ( !trimmedAdminSecret || trimmedAdminSecret.length < MIN_PROD_SECRET_LENGTH ) {
		throw new Error(
			`Config validation error: X_ADMIN_SECRET en producción es obligatoria y debe tener al menos ${ MIN_PROD_SECRET_LENGTH } caracteres.`,
		);
	}

	if ( trimmedAdminSecret === envVars.X_SECRET ) {
		throw new Error(
			'Config validation error: X_ADMIN_SECRET en producción debe ser distinta de X_SECRET.',
		);
	}
}

export const ENVS = {
	NODE_ENV             : envVars.NODE_ENV,
	PORT                 : envVars.PORT,
	DATABASE_URL         : envVars.DATABASE_URL,
	ALLOWED_ORIGINS      : envVars.ALLOWED_ORIGINS.split( ',' ).map( ( item: string ): string => item.trim() ).filter( Boolean ),
	X_SECRET             : envVars.X_SECRET,
	X_ADMIN_SECRET       : envVars.X_ADMIN_SECRET?.trim() || envVars.X_SECRET,
	ENABLE_SEED          : envVars.ENABLE_SEED,

	FILE_MANAGER         : {
		URL                            : envVars.FILE_MANAGER_URL,
		DELETE_ENDPOINT                : envVars.FILE_MANAGE_DELETE_ENDPOINT,
		MULTIPLE_UPLOAD_ENDPOINT       : envVars.FILE_MANAGE_MULTIPLE_UPLOAD_ENDPOINT,
		MULTIPLE_DELETE_ENDPOINT       : envVars.FILE_MANAGE_MULTIPLE_DELETE_ENDPOINT,
		MULTIPLE_DELETE_FILES_ENDPOINT : envVars.FILE_MANAGE_MULTIPLE_DELETE_FILES_ENDPOINT,
		FOLDER                         : envVars.FILE_MANAGER_FOLDER,
		FORMAT                         : envVars.FILE_MANAGER_FORMAT,
		QUALITY                        : envVars.FILE_MANAGER_QUALITY,
		MAX_RETRIES                    : envVars.FILE_MANAGER_MAX_RETRIES,
		RETRY_DELAY                    : envVars.FILE_MANAGER_RETRY_DELAY,
		UPLOAD_LIMIT                   : envVars.FILE_UPLOAD_LIMIT,
		TOKEN                          : envVars.FILE_MANAGER_TOKEN,
		BATCH_SIZE                     : envVars.FILE_MANAGER_BATCH_SIZE,
	},
	CLOUDINARY_BASE_URL  : envVars.CLOUDINARY_BASE_URL.replace( /\/+$/, '' ),
	ALLOW_NEGATIVE_STOCK : envVars.ALLOW_NEGATIVE_STOCK,

	EMAIL                : {
		FROM           : envVars.EMAIL_FROM,
		RESEND_API_KEY : envVars.RESEND_API_KEY,
		ADMINS         : envVars.ADMIN_EMAILS.split( ',' ).map( ( item: string ): string => item.trim() ).filter( Boolean ),
		ABUSE_TO       : envVars.ABUSE_TO,
	},
};
