import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { ImportsService } from './imports.service';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

@Controller('jobs/import')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Post('preview')
  @RequirePermissions('jobs.import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  preview(
    @UploadedFile() file: { originalname: string; buffer: Buffer; size: number } | undefined,
    @Body() body: { profileId?: string; sheetName?: string; mapping?: string },
    @Actor() actor: AuthenticatedActor,
  ) {
    let mapping: Record<string, string> | undefined;
    if (body?.mapping) {
      try {
        mapping = typeof body.mapping === 'string' ? JSON.parse(body.mapping) : body.mapping;
      } catch {
        throw new BadRequestException('The column mapping is not valid JSON.');
      }
    }
    return this.imports.preview(file as any, actor, { profileId: body?.profileId, sheetName: body?.sheetName, mapping });
  }

  @Post(':batchId/commit')
  @RequirePermissions('jobs.import')
  commit(@Param('batchId') batchId: string, @Actor() actor: AuthenticatedActor) {
    return this.imports.commit(batchId, actor);
  }

  @Get('batches')
  @RequirePermissions('jobs.import')
  batches() {
    return this.imports.listBatches();
  }

  @Get('batches/:batchId')
  @RequirePermissions('jobs.import')
  batch(@Param('batchId') batchId: string) {
    return this.imports.getBatch(batchId);
  }

  @Get('profiles')
  @RequirePermissions('jobs.import')
  profiles() {
    return this.imports.listProfiles();
  }

  @Post('profiles')
  @RequirePermissions('jobs.import')
  saveProfile(@Body() body: { name: string; mapping: Record<string, string>; id?: string }) {
    return this.imports.saveProfile(body, body?.id);
  }
}
