import { ArrayNotEmpty, IsArray, IsEmail, IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { UserStatus } from '@prisma/client';

export class InviteUserDto {
  @IsEmail() email: string;
  @IsString() @MinLength(2) @MaxLength(120) fullName: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsArray() @ArrayNotEmpty() @IsString({ each: true }) roles: string[];
}

export class UpdateRolesDto {
  @IsArray() @ArrayNotEmpty() @IsString({ each: true }) roles: string[];
}

export class UpdateStatusDto {
  @IsEnum(UserStatus) status: UserStatus;
}

export class ListUsersDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
  @IsOptional() @IsIn(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']) page?: string;
  @IsOptional() @IsIn(['0', '1', 'true', 'false']) deleted?: string;
}
