import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  IsIn,
} from 'class-validator';
import { JobStatus } from '@prisma/client';

export class CreateJobDto {
  @IsString() @MinLength(2) @MaxLength(180) title: string;
  @IsString() @MinLength(2) @MaxLength(80) country: string;
  @IsOptional() @IsString() @MaxLength(80) destination?: string;
  @IsOptional() @IsString() @MaxLength(120) employerName?: string;
  @IsOptional() @IsString() employerId?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salaryAmount?: number;
  @IsOptional() @IsString() @MaxLength(8) salaryCurrency?: string;
  @IsOptional() @IsString() @MaxLength(30) salaryPeriod?: string;
  @IsOptional() @IsString() @MaxLength(120) qualification?: string;
  @IsOptional() @IsString() @MaxLength(60) experience?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(16) @Max(80) ageMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(16) @Max(80) ageMax?: number;
  @IsOptional() @IsString() @MaxLength(40) genderRequirement?: string;
  @IsOptional() @IsString() @MaxLength(60) language?: string;
  @IsOptional() @IsString() benefits?: string;
  @IsOptional() @IsString() accommodation?: string;
  @IsOptional() @IsString() food?: string;
  @IsOptional() @IsString() @MaxLength(60) workingHours?: string;
  @Type(() => Number) @IsInt() @Min(0) totalVacancies: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) filledVacancies?: number;
  @IsOptional() @IsEnum(JobStatus) status?: JobStatus;
  @IsOptional() @IsString() @MaxLength(120) sourceLabel?: string;
  @IsOptional() @IsString() externalJobId?: string;
}

export class UpdateJobDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(180) title?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) country?: string;
  @IsOptional() @IsString() @MaxLength(80) destination?: string;
  @IsOptional() @IsString() @MaxLength(120) employerName?: string;
  @IsOptional() @IsString() employerId?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salaryAmount?: number;
  @IsOptional() @IsString() @MaxLength(8) salaryCurrency?: string;
  @IsOptional() @IsString() @MaxLength(30) salaryPeriod?: string;
  @IsOptional() @IsString() @MaxLength(120) qualification?: string;
  @IsOptional() @IsString() @MaxLength(60) experience?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) skills?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(16) @Max(80) ageMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(16) @Max(80) ageMax?: number;
  @IsOptional() @IsString() @MaxLength(40) genderRequirement?: string;
  @IsOptional() @IsString() @MaxLength(60) language?: string;
  @IsOptional() @IsString() benefits?: string;
  @IsOptional() @IsString() accommodation?: string;
  @IsOptional() @IsString() food?: string;
  @IsOptional() @IsString() @MaxLength(60) workingHours?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) totalVacancies?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) filledVacancies?: number;
  @IsOptional() @IsEnum(JobStatus) status?: JobStatus;
  @IsOptional() @IsString() @MaxLength(120) sourceLabel?: string;
  @IsOptional() @IsString() externalJobId?: string;
}

export class SetStatusDto {
  @IsEnum(JobStatus) status: JobStatus;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class SetFilledDto {
  @Type(() => Number) @IsInt() @Min(0) filledVacancies: number;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class ListJobsDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() country?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsEnum(JobStatus) status?: JobStatus;
  @IsOptional() @IsString() qualification?: string;
  @IsOptional() @IsString() skills?: string;
  @IsOptional() @Type(() => Number) @IsNumber() salaryMin?: number;
  @IsOptional() @Type(() => Number) @IsNumber() salaryMax?: number;
  @IsOptional() @IsIn(['open_only', 'all']) availability?: 'open_only' | 'all';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) perPage?: number;
  @IsOptional() @IsIn(['newest', 'salary_desc', 'vacancies_desc', 'title']) sort?: string;
}

export class CreateEmployerDto {
  @IsString() @MinLength(2) @MaxLength(160) name: string;
  @IsOptional() @IsString() @MaxLength(80) country?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;
  @IsOptional() @IsString() @MaxLength(160) contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) contactPhone?: string;
  @IsOptional() @IsString() notes?: string;
}
