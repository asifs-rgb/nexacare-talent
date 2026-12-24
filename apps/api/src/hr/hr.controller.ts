import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { HrService } from './hr.service';

@Controller('hr')
export class HrController {
  constructor(private readonly hr: HrService) {}

  @Get('departments')
  @RequirePermissions('employees.view')
  departments() {
    return this.hr.departments();
  }

  @Post('departments')
  @RequirePermissions('employees.manage')
  createDepartment(@Body() dto: { name: string }) {
    return this.hr.createDepartment(dto.name);
  }

  @Get('employees')
  @RequirePermissions('employees.view')
  employees(@Query() query: { q?: string; status?: string; departmentId?: string }) {
    return this.hr.listEmployees(query);
  }

  @Post('employees')
  @RequirePermissions('employees.manage')
  createEmployee(
    @Body()
    dto: {
      fullName: string;
      email?: string;
      phone?: string;
      departmentName?: string;
      designationTitle?: string;
      joinedAt?: string;
    },
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.hr.createEmployee(dto, actor);
  }

  @Get('leave')
  @RequirePermissions('employees.view')
  listLeave(@Query() query: { status?: string; employeeId?: string }) {
    return this.hr.listLeave(query);
  }

  @Post('leave')
  @RequirePermissions('employees.manage', 'attendance.manage')
  requestLeave(
    @Body() dto: { employeeId: string; type?: string; fromDate: string; toDate: string; reason?: string },
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.hr.requestLeave(dto, actor);
  }

  @Patch('leave/:id/decide')
  @RequirePermissions('leave.approve')
  decide(@Param('id') id: string, @Body() dto: { approve: boolean; note?: string }, @Actor() actor: AuthenticatedActor) {
    return this.hr.decideLeave(id, dto.approve, dto.note, actor);
  }
}
