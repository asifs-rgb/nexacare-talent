import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Actor, AuthenticatedActor, RequireAnyPermissions, RequirePermissions } from '../common/decorators';
import { AddNoteDto, AssignLeadDto, ChangeStatusDto, CreateLeadDto, FollowUpDto, LinkJobDto, ListLeadsDto } from './dto';
import { LeadsService } from './leads.service';
import { LeadImportService } from './lead-import.service';

@Controller('crm/leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService, private readonly leadImport: LeadImportService) {}

  @Post('import/preview')
  @RequirePermissions('leads.import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  importPreview(@UploadedFile() file: { originalname: string; buffer: Buffer; size: number } | undefined) {
    return this.leadImport.preview(file as never);
  }

  @Post('import/commit')
  @RequirePermissions('leads.import')
  importCommit(
    @Body() body: { rows: any[]; fileName?: string },
    @Actor() actor: AuthenticatedActor,
  ) {
    if (!Array.isArray(body?.rows)) throw new BadRequestException('Send the rows from the preview to import.');
    return this.leadImport.commit(body.rows, body.fileName?.trim() || 'leads file', actor);
  }

  @Get()
  @RequireAnyPermissions('leads.view_all', 'leads.view_assigned')
  list(@Query() query: ListLeadsDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.list(query, actor);
  }

  @Post()
  @RequirePermissions('leads.create')
  create(@Body() dto: CreateLeadDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.create(dto, actor);
  }

  @Get('assignable-users')
  @RequirePermissions('leads.assign')
  assignable() {
    return this.leads.assignableUsers();
  }

  @Get(':id')
  @RequireAnyPermissions('leads.view_all', 'leads.view_assigned')
  get(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.leads.get(id, actor);
  }

  @Patch(':id/assign')
  @RequirePermissions('leads.assign')
  assign(@Param('id') id: string, @Body() dto: AssignLeadDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.assign(id, dto.assignedToId, dto.reason, actor);
  }

  @Patch(':id/status')
  @RequirePermissions('leads.edit')
  changeStatus(@Param('id') id: string, @Body() dto: ChangeStatusDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.changeStatus(id, dto.status, dto.reason, actor);
  }

  @Post(':id/convert')
  @RequirePermissions('leads.convert')
  convert(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.leads.convert(id, actor);
  }

  @Post(':id/notes')
  @RequirePermissions('leads.edit')
  note(@Param('id') id: string, @Body() dto: AddNoteDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.addNote(id, dto.body, actor);
  }

  @Post(':id/follow-ups')
  @RequirePermissions('leads.edit')
  followUp(@Param('id') id: string, @Body() dto: FollowUpDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.addFollowUp(id, dto.dueAt, dto.note, dto.assignedToId, actor);
  }

  @Patch(':id/follow-ups/:followUpId/complete')
  @RequirePermissions('leads.edit')
  completeFollowUp(
    @Param('id') id: string,
    @Param('followUpId') followUpId: string,
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.leads.completeFollowUp(id, followUpId, actor);
  }

  @Post(':id/job-interests')
  @RequirePermissions('leads.edit')
  linkJob(@Param('id') id: string, @Body() dto: LinkJobDto, @Actor() actor: AuthenticatedActor) {
    return this.leads.linkJob(id, dto.jobId, dto.level, dto.note, actor);
  }
}
