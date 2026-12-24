import { Type } from 'class-transformer';
import { IsArray, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { LeadStatus } from '@prisma/client';

export class CreateLeadDto {
  @IsString() @MinLength(2) @MaxLength(120) fullName: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(30) whatsapp?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(80) countryInterest?: string;
  @IsOptional() @IsString() @MaxLength(80) jobCategory?: string;
  @IsOptional() @IsString() @MaxLength(120) qualification?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) experienceYears?: number;
  @IsOptional() @IsIn(['MANUAL', 'WEBSITE_FORM', 'REFERRAL', 'EXCEL_IMPORT', 'EXTERNAL_API']) sourceKind?: string;
  @IsOptional() @IsString() @MaxLength(200) sourceDetail?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class AssignLeadDto {
  @IsString() assignedToId: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class ChangeStatusDto {
  @IsIn(Object.values(LeadStatus)) status: LeadStatus;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class AddNoteDto {
  @IsString() @MinLength(1) @MaxLength(4000) body: string;
}

export class FollowUpDto {
  @IsString() dueAt: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsString() assignedToId?: string;
}

export class LinkJobDto {
  @IsString() jobId: string;
  @IsOptional() @IsString() @MaxLength(40) level?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ListLeadsDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsIn(Object.values(LeadStatus)) status?: LeadStatus;
  @IsOptional() @IsString() assignedToId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) perPage?: number;
}

export class CreatePaymentDto {
  @IsOptional() @IsString() leadId?: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() @MaxLength(8) currency?: string;
  @IsOptional() @IsString() @MaxLength(40) method?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
