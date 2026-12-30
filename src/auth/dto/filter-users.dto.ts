import { IsOptional, IsString, IsIn, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class FilterUsersDto {
	@IsOptional()
	@IsString()
	query?: string;

	@IsOptional()
	@IsIn( [ 'ALL', 'ACTIVE', 'INACTIVE' ] )
	status?: 'ALL' | 'ACTIVE' | 'INACTIVE';

	@IsOptional()
	@IsIn( [ 'ALL', 'SUPER_ADMIN', 'ADMIN', 'CUSTOMER' ] )
	role?: 'ALL' | 'SUPER_ADMIN' | 'ADMIN' | 'CUSTOMER';

	@IsOptional()
	@Type( () => Number )
	@IsInt()
	@Min( 1 )
	page?: number;

	@IsOptional()
	@Type( () => Number )
	@IsInt()
	@Min( 1 )
	@Max( 200 )
	pageSize?: number;
}
