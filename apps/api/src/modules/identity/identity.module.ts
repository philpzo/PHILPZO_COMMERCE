import { Module } from '@nestjs/common';
import { AdminIdentityController } from './admin-identity.controller';
import { AuthController } from './auth.controller';
import { PasswordService } from './crypto/password.service';
import { TokenService } from './crypto/token.service';
import { AuthGuard } from './guards/auth.guard';
import { MfaGuard } from './guards/mfa.guard';
import { PolicyGuard } from './guards/policy.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { RealmGuard } from './guards/realm.guard';
import { IdentityService } from './identity.service';
import { MeController } from './me.controller';
import { ConfiguredOtpProvider, OTP_PROVIDER } from './otp/otp-provider';
import { TenancyController } from './tenancy.controller';

@Module({
  controllers: [AuthController, AdminIdentityController, MeController, TenancyController],
  providers: [
    PasswordService,
    TokenService,
    ConfiguredOtpProvider,
    {
      provide: OTP_PROVIDER,
      useExisting: ConfiguredOtpProvider,
    },
    IdentityService,
    AuthGuard,
    RealmGuard,
    MfaGuard,
    PolicyGuard,
    RateLimitGuard,
  ],
  exports: [
    IdentityService,
    PasswordService,
    TokenService,
    AuthGuard,
    RealmGuard,
    MfaGuard,
    PolicyGuard,
    RateLimitGuard,
  ],
})
export class IdentityModule {}
