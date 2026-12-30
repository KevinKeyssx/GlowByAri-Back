import {
	Injectable,
	UnauthorizedException,
	ConflictException,
	NotFoundException,
	ForbiddenException,
	BadRequestException,
} from '@nestjs/common';

import { User, Role, Prisma } from '@prisma/client';

import { PrismaService }  from '../prisma/prisma.service';
import { LoginAdminDto }  from './dto/login-admin.dto';
import { CreateUserDto }  from './dto/create-user.dto';
import { UpdateUserDto }  from './dto/update-user.dto';
import { FilterUsersDto } from './dto/filter-users.dto';

export interface LoginAdminResponse {
	authorized : boolean;
	user       : User;
}

@Injectable()
export class AuthService {
	constructor(
		private readonly prisma: PrismaService,
	) {}

	async #requireActiveAdminRequester( requesterId?: string ): Promise<User> {
		const trimmedId: string = requesterId?.trim() ?? '';

		if ( !trimmedId ) {
			throw new ForbiddenException( 'Se requiere identificación de administrador autorizado (x-requester-id)' );
		}

		const requester: User | null = await this.prisma.user.findUnique({
			where : { id : trimmedId },
		});

		if (
			!requester
			|| !requester.isActive
			|| ( requester.role !== Role.ADMIN && requester.role !== Role.SUPER_ADMIN )
		) {
			throw new ForbiddenException( 'El solicitante no tiene permisos de administrador activos' );
		}

		return requester;
	}

	async loginAdmin( dto: LoginAdminDto ): Promise<LoginAdminResponse> {
		const user: User | null = await this.prisma.user.findUnique({
			where : { email : dto.email.toLowerCase().trim() },
		});

		if ( !user || ( user.role !== Role.ADMIN && user.role !== Role.SUPER_ADMIN ) || !user.isActive ) {
			throw new UnauthorizedException( 'Acceso denegado: usuario no autorizado o sin privilegios de administrador' );
		}

		return {
			authorized : true,
			user,
		};
	}

	async findAllUsers( filters?: FilterUsersDto ): Promise<User[]> {
		const andConditions: Prisma.UserWhereInput[] = [];

		if ( filters?.status === 'ACTIVE' ) {
			andConditions.push({ isActive : true });
		} else if ( filters?.status === 'INACTIVE' ) {
			andConditions.push({ isActive : false });
		}

		if ( filters?.role && filters.role !== 'ALL' ) {
			andConditions.push({ role : filters.role as Role });
		}

		if ( filters?.query ) {
			const q: string = filters.query.trim();
			andConditions.push({
				OR : [
					{ name  : { contains : q, mode : 'insensitive' } },
					{ email : { contains : q, mode : 'insensitive' } },
				],
			});
		}

		const where: Prisma.UserWhereInput = andConditions.length > 0 ? { AND : andConditions } : {};

		const hasPagination: boolean = filters?.page !== undefined || filters?.pageSize !== undefined;
		const pageSize: number       = Math.min( 200, Math.max( 1, filters?.pageSize ?? 50 ) );
		const page: number           = Math.max( 1, filters?.page ?? 1 );

		return await this.prisma.user.findMany({
			where,
			orderBy : { createdAt : 'desc' },
			take    : hasPagination ? pageSize : 200,
			skip    : hasPagination ? ( page - 1 ) * pageSize : 0,
		});
	}

	async createUser( dto: CreateUserDto, requesterId?: string ): Promise<User> {
		const requester: User = await this.#requireActiveAdminRequester( requesterId );

		const existingUser: User | null = await this.prisma.user.findUnique({
			where : { email : dto.email.toLowerCase().trim() },
		});

		if ( existingUser ) {
			throw new ConflictException( `Ya existe un usuario registrado con el correo ${ dto.email }` );
		}

		if ( requester.role === Role.ADMIN && dto.role === Role.SUPER_ADMIN ) {
			throw new ForbiddenException( 'Un administrador no tiene permisos para crear usuarios con rol Super Admin' );
		}

		return await this.prisma.user.create({
			data : {
				email     : dto.email.toLowerCase().trim(),
				name      : dto.name.trim(),
				avatarUrl : dto.avatarUrl ?? null,
				role      : ( dto.role as Role ) ?? Role.ADMIN,
				isActive  : dto.isActive ?? true,
			},
		});
	}

	async updateUser( id: string, dto: UpdateUserDto, requesterId?: string ): Promise<User> {
		const requester: User = await this.#requireActiveAdminRequester( requesterId );

		const targetUser: User | null = await this.prisma.user.findUnique({
			where : { id },
		});

		if ( !targetUser ) {
			throw new NotFoundException( `Usuario con ID '${ id }' no encontrado` );
		}

		if ( requester.id === id ) {
			if ( dto.isActive === false ) {
				throw new BadRequestException( 'No puedes desactivar tu propia cuenta en sesión' );
			}

			if ( requester.role === Role.ADMIN && dto.role === Role.SUPER_ADMIN ) {
				throw new ForbiddenException( 'No puedes auto-ascenderte al rol de Super Admin' );
			}
		} else if ( requester.role === Role.ADMIN ) {
			if ( targetUser.role === Role.ADMIN || targetUser.role === Role.SUPER_ADMIN ) {
				throw new ForbiddenException( 'Un administrador no tiene permisos para modificar a otro administrador ni a un Super Admin' );
			}

			if ( dto.role === Role.SUPER_ADMIN ) {
				throw new ForbiddenException( 'Un administrador no tiene permisos para asignar el rol de Super Admin' );
			}
		}

		return await this.prisma.user.update({
			where : { id },
			data  : {
				name      : dto.name !== undefined ? dto.name.trim() : undefined,
				avatarUrl : dto.avatarUrl !== undefined ? ( dto.avatarUrl ? dto.avatarUrl.trim() : null ) : undefined,
				role      : dto.role !== undefined ? ( dto.role as Role ) : undefined,
				isActive  : dto.isActive !== undefined ? dto.isActive : undefined,
			},
		});
	}

	async removeUser( id: string, requesterId?: string ): Promise<User> {
		const requester: User = await this.#requireActiveAdminRequester( requesterId );

		const targetUser: User | null = await this.prisma.user.findUnique({
			where : { id },
		});

		if ( !targetUser ) {
			throw new NotFoundException( `Usuario con ID '${ id }' no encontrado` );
		}

		if ( requester.id === id ) {
			throw new BadRequestException( 'No puedes eliminar tu propia cuenta de usuario en sesión' );
		}

		if ( requester.role === Role.ADMIN ) {
			if ( targetUser.role === Role.ADMIN || targetUser.role === Role.SUPER_ADMIN ) {
				throw new ForbiddenException( 'Un administrador no tiene permisos para eliminar a otro administrador ni a un Super Admin' );
			}
		}

		return await this.prisma.user.delete({
			where : { id },
		});
	}
}
