import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { CreateEmployerDto, CreateJobDto, ListJobsDto, SetFilledDto, SetStatusDto, UpdateJobDto } from './dto';
import { JobsService } from './jobs.service';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  @RequirePermissions('jobs.view')
  list(@Query() query: ListJobsDto) {
    return this.jobs.list(query);
  }

  @Get('overview')
  @RequirePermissions('jobs.view')
  overview() {
    return this.jobs.overview();
  }

  @Get('employers')
  @RequirePermissions('jobs.view')
  employers(@Query('q') q?: string) {
    return this.jobs.listEmployers(q);
  }

  @Post('employers')
  @RequirePermissions('jobs.create')
  createEmployer(@Body() dto: CreateEmployerDto) {
    return this.jobs.createEmployer(dto);
  }

  @Post()
  @RequirePermissions('jobs.create')
  create(@Body() dto: CreateJobDto, @Actor() actor: AuthenticatedActor) {
    return this.jobs.create(dto, actor);
  }

  @Get(':id')
  @RequirePermissions('jobs.view')
  get(@Param('id') id: string) {
    return this.jobs.get(id);
  }

  @Patch(':id')
  @RequirePermissions('jobs.edit')
  update(@Param('id') id: string, @Body() dto: UpdateJobDto, @Actor() actor: AuthenticatedActor) {
    return this.jobs.update(id, dto, actor);
  }

  @Patch(':id/status')
  @RequirePermissions('jobs.manage_status')
  setStatus(@Param('id') id: string, @Body() dto: SetStatusDto, @Actor() actor: AuthenticatedActor) {
    return this.jobs.setStatus(id, dto.status, dto.reason, actor);
  }

  @Patch(':id/filled')
  @RequirePermissions('jobs.edit')
  setFilled(@Param('id') id: string, @Body() dto: SetFilledDto, @Actor() actor: AuthenticatedActor) {
    return this.jobs.setFilled(id, dto.filledVacancies, dto.reason, actor);
  }

  @Delete(':id')
  @RequirePermissions('jobs.delete')
  archive(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.jobs.archive(id, actor);
  }
}
