import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { LmsService } from './lms.service';

@Controller('lms')
export class LmsController {
  constructor(private readonly lms: LmsService) {}

  @Get('categories')
  @RequirePermissions('courses.view')
  categories() {
    return this.lms.categories();
  }

  @Get('courses')
  @RequirePermissions('courses.view')
  courses(@Query('q') q?: string) {
    return this.lms.listCourses(q);
  }

  @Post('courses')
  @RequirePermissions('courses.manage')
  createCourse(
    @Body()
    dto: { title: string; categoryName?: string; description?: string; priceAmount?: number; durationHours?: number; publish?: boolean },
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.lms.createCourse(dto, actor);
  }

  @Get('students')
  @RequirePermissions('students.view')
  students(@Query('q') q?: string) {
    return this.lms.listStudents(q);
  }

  @Post('students')
  @RequirePermissions('students.manage')
  createStudent(
    @Body() dto: { fullName: string; phone?: string; email?: string; source?: string },
    @Actor() actor: AuthenticatedActor,
  ) {
    return this.lms.createStudent(dto, actor);
  }

  @Get('enrollments')
  @RequirePermissions('students.view', 'courses.view')
  enrollments(@Query() query: { courseId?: string; status?: string }) {
    return this.lms.listEnrollments(query);
  }

  @Post('enrollments')
  @RequirePermissions('admissions.manage', 'students.manage')
  enroll(@Body() dto: { studentId: string; courseId: string; batchId?: string }, @Actor() actor: AuthenticatedActor) {
    return this.lms.enroll(dto, actor);
  }

  @Patch('enrollments/:id/progress')
  @RequirePermissions('students.manage', 'courses.manage')
  progress(@Param('id') id: string, @Body() dto: { progressPct: number }) {
    return this.lms.setProgress(id, dto.progressPct);
  }
}
