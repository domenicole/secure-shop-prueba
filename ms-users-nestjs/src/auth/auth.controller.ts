import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { EmailCodeDto, GoogleCompleteDto, GoogleRegisterDto } from './verification.dto.js';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { Public } from './decorators/public/public.decorator.js';
import { LoginDto } from './dto/login.dto/login.dto.js';
import { CurrentUser } from './decorators/current-user/current-user.decorator.js';
import type { AuthenticatedUser } from './interfaces/authenticated-user/authenticated-user.interface.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService, private readonly config: ConfigService) {}

  @Public()
  @Get('google')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  async google(@Res() response: Response) {
    const { state, url } = await this.authService.startGoogle();
    const secure = this.config.getOrThrow<string>('GOOGLE_REDIRECT_URI').startsWith('https:');
    response.cookie('secureshop_google_state', state, { httpOnly: true, sameSite: 'lax', secure, maxAge: 600000, path: '/api/v1/auth/google' });
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(url);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('state') state: string | undefined,
    @Query('code') code: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (typeof state === 'string' && state.startsWith('gmail.')) {
      response.type('text').send('Copia la URL completa de esta pagina en la terminal local de configuracion de Gmail.');
      return;
    }
    const target = new URL('/auth/login', this.config.getOrThrow<string>('AUTH_FRONTEND_URL'));
    const cookie = request.headers.cookie?.match(/(?:^|;\s*)secureshop_google_state=([a-f0-9-]+)(?:;|$)/)?.[1];
    response.clearCookie('secureshop_google_state', { path: '/api/v1/auth/google' });
    try {
      if (typeof code !== 'string' || !code || typeof state !== 'string' || state !== cookie) throw new Error();
      target.hash = new URLSearchParams({ googleTicket: await this.authService.finishGoogle(state, code) }).toString();
    } catch {
      target.hash = 'googleError=1';
    }
    response.redirect(target.toString());
  }

  @Public()
  @Post('google/complete')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  completeGoogle(@Body() dto: GoogleCompleteDto) {
    return this.authService.completeGoogle(dto);
  }

  @Public()
  @Post('google/register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  registerGoogle(@Body() dto: GoogleRegisterDto) {
    return this.authService.registerGoogle(dto);
  }

  @Public()
  @Post('email-code/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  verifyEmail(@Body() dto: EmailCodeDto) {
    return this.authService.verifyEmail(dto);
  }

  /*
   * Ruta pública.
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({
    default: {
      limit: 5,
      ttl: 60_000,
    },
  })
  login(
    @Body()
    dto: LoginDto,
  ) {
    return this.authService.login(dto);
  }

  /*
   * Requiere JWT.
   *
   * No requiere rol particular.
   */
  @Get('me')
  me(
    @CurrentUser()
    user: AuthenticatedUser,
  ) {
    return user;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentUser()
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.authService.logout(user.userId);
  }
}
