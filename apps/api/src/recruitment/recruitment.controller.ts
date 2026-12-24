import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CandidateStage } from '@prisma/client';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { RecruitmentService } from './recruitment.service';

@Controller('recruitment')
export class RecruitmentController {
  constructor(private readonly recruitment: RecruitmentService) {}

  @Get('pipeline')
  @RequirePermissions('candidates.view')
  pipeline() {
    return this.recruitment.pipeline();
  }

  @Get('candidates')
  @RequirePermissions('candidates.view')
  list(@Query() query: { stage?: CandidateStage; q?: string; page?: string; perPage?: string }) {
    return this.recruitment.list({
      stage: query.stage,
      q: query.q,
      page: Number(query.page) || 1,
      perPage: Number(query.perPage) || 20,
    });
  }

  @Post('candidates')
  @RequirePermissions('candidates.manage')
  create(
    @Body() dto: { fullName: string; phone?: string; email?: string; country?: string; jobId?: string; notes?: string },
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.recruitment.create(dto, actor);
  }

  @Get('candidates/:id')
  @RequirePermissions('candidates.view')
  get(@Param('id') id: string) {
    return this.recruitment.get(id);
  }

  @Patch('candidates/:id/stage')
  @RequirePermissions('candidates.manage')
  moveStage(
    @Param('id') id: string,
    @Body() dto: { stage: CandidateStage; note?: string },
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.recruitment.moveStage(id, dto.stage, dto.note, actor);
  }
}
