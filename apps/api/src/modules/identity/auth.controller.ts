import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AccountRecoveryConfirmSchema,
  LoginRequestSchema,
  LogoutRequestSchema,
  OtpRequestSchema,
  OtpVerifySchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  type AccountRecoveryConfirm,
  type LoginRequest,
  type LogoutRequest,
  type OtpRequest,
  type OtpVerify,
  type RefreshRequest,
  type RegisterRequest,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from './guards/auth.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { IdentityService, type RequestContextMeta } from './identity.service';
import type { RequestWithPrincipal } from './identity.types';

function extractMeta(req: RequestWithPrincipal): RequestContextMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Auth')
@Controller('auth')
@UseGuards(RateLimitGuard)
export class AuthController {
  constructor(@Inject(IdentityService) private readonly identityService: IdentityService) {}

  @Post('register')
  @ApiOperation({ summary: 'Register customer, vendor, or delivery account (never admin)' })
  register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.register(body, extractMeta(req));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with Argon2id credentials into a specific realm' })
  login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.login(body, extractMeta(req));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token with reuse detection' })
  refresh(
    @Body(new ZodValidationPipe(RefreshRequestSchema)) body: RefreshRequest,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.refresh(body.refreshToken, extractMeta(req));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current or all sessions for the authenticated user/realm' })
  logout(
    @Body(new ZodValidationPipe(LogoutRequestSchema)) body: LogoutRequest,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.logout(req.principal!, body, extractMeta(req));
  }

  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request OTP challenge via configured provider adapter' })
  requestOtp(
    @Body(new ZodValidationPipe(OtpRequestSchema)) body: OtpRequest,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.requestOtp(body, extractMeta(req));
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify OTP challenge' })
  verifyOtp(
    @Body(new ZodValidationPipe(OtpVerifySchema)) body: OtpVerify,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.verifyOtp(body, extractMeta(req));
  }

  @Post('recovery/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using verified recovery OTP and revoke sessions' })
  confirmRecovery(
    @Body(new ZodValidationPipe(AccountRecoveryConfirmSchema)) body: AccountRecoveryConfirm,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.confirmAccountRecovery(body, extractMeta(req));
  }
}
