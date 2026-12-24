import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { CreatePaymentDto } from '../leads/dto';
import { FinanceService } from './finance.service';

@Controller('finance/payments')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  @RequirePermissions('payments.view')
  list(@Query('status') status?: PaymentStatus) {
    return this.finance.list(status);
  }

  @Get('summary')
  @RequirePermissions('payments.view')
  summary() {
    return this.finance.summary();
  }

  @Post()
  @RequirePermissions('payments.submit')
  create(@Body() dto: CreatePaymentDto, @Actor() actor: AuthenticatedActor) {
    return this.finance.create(dto, actor);
  }

  @Patch(':id/submit')
  @RequirePermissions('payments.submit')
  submit(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.finance.submit(id, actor);
  }

  @Patch(':id/verify')
  @RequirePermissions('payments.verify')
  verify(@Param('id') id: string, @Body() body: { approve: boolean; reason?: string }, @Actor() actor: AuthenticatedActor) {
    return this.finance.verify(id, actor, body.approve, body.reason);
  }
}
