import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12,72}$/;
const STRONG_MESSAGE = 'Use at least 12 characters with an uppercase letter, a lowercase letter and a number.';

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @IsNotEmpty() @MaxLength(72) password: string;
}

export class BootstrapSuperAdminDto {
  @IsString() @IsNotEmpty() token: string;
  @IsEmail() email: string;
  @IsString() @Matches(STRONG, { message: STRONG_MESSAGE }) password: string;
  @IsOptional() @IsString() fullName?: string;
}

export class RefreshDto {
  @IsString() @IsNotEmpty() refreshToken: string;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty() currentPassword: string;
  @IsString() @Matches(STRONG, { message: STRONG_MESSAGE }) newPassword: string;
}
