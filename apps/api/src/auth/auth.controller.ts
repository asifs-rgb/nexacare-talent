import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { Actor, AuthenticatedActor, Public } from '../common/decorators';
import { BootstrapSuperAdminDto, ChangePasswordDto, LoginDto, RefreshDto } from './dto';

function meta(req: Request) {
  return { ip: req.ip, userAgent: req.headers['user-agent'] };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** One-time Super Admin activation. Requires the setup token issued at install time. */
  @Public()
  @Post('bootstrap')
  bootstrap(@Body() dto: BootstrapSuperAdminDto, @Req() req: Request) {
    return this.auth.bootstrap(dto, meta(req));
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto, meta(req));
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return this.auth.refresh(dto.refreshToken, meta(req));
  }

  @Post('logout')
  logout(@Body() dto: RefreshDto, @Actor() actor: AuthenticatedActor) {
    return this.auth.logout(dto.refreshToken, actor.id);
  }

  @Get('me')
  me(@Actor() actor: AuthenticatedActor) {
    return this.auth.me(actor.id);
  }

  @Post('change-password')
  async changePassword(@Body() dto: ChangePasswordDto, @Actor() actor: AuthenticatedActor, @Req() req: Request) {
    await this.auth.changePassword(actor.id, dto.currentPassword, dto.newPassword);
    return this.auth.issueSession(actor.id, meta(req));
  }
}
