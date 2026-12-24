import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Actor, AuthenticatedActor, RequirePermissions } from '../common/decorators';
import { InviteUserDto, ListUsersDto, UpdateRolesDto, UpdateStatusDto } from './dto';
import { UsersService } from './users.service';

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  @RequirePermissions('users.manage')
  list(@Query() query: ListUsersDto) {
    return this.users.list(query);
  }

  @Post('users')
  @RequirePermissions('users.manage')
  invite(@Body() dto: InviteUserDto, @Actor() actor: AuthenticatedActor) {
    return this.users.invite(dto, actor);
  }

  @Patch('users/:id/status')
  @RequirePermissions('users.manage')
  setStatus(@Param('id') id: string, @Body() dto: UpdateStatusDto, @Actor() actor: AuthenticatedActor) {
    return this.users.setStatus(id, dto.status, actor);
  }

  @Patch('users/:id/roles')
  @RequirePermissions('roles.manage')
  setRoles(@Param('id') id: string, @Body() dto: UpdateRolesDto, @Actor() actor: AuthenticatedActor) {
    return this.users.setRoles(id, dto.roles, actor);
  }

  @Post('users/:id/restore')
  @RequirePermissions('users.manage')
  restore(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.users.restore(id, actor);
  }

  @Post('users/:id/reissue-invitation')
  @RequirePermissions('users.manage')
  reissue(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.users.reissueInvitation(id, actor);
  }

  @Delete('users/:id')
  @RequirePermissions('users.manage')
  remove(@Param('id') id: string, @Actor() actor: AuthenticatedActor) {
    return this.users.remove(id, actor);
  }

  @Get('roles')
  @RequirePermissions('users.manage')
  roles() {
    return this.users.roles();
  }
}
