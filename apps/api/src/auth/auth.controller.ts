import { Body, Controller, Get, Headers, Inject, Post, HttpCode } from '@nestjs/common';
import { AuthService, Credentials } from './auth.service';
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @Post('register')
  register(@Body() body: Credentials) { return this.auth.register(body); }
  @Post('login') @HttpCode(200)
  login(@Body() body: Credentials) { return this.auth.login(body); }
  @Get('me')
  me(@Headers('authorization') header?: string) { return this.auth.authenticate(header); }
  @Post('password') @HttpCode(200)
  password(@Headers('authorization') header: string | undefined, @Body() body: { currentPassword?: unknown; newPassword?: unknown } | undefined) {
    return this.auth.changePassword(header, body);
  }
  @Post('logout') @HttpCode(200)
  logout(@Headers('authorization') header?: string) { return this.auth.logout(header); }
}
