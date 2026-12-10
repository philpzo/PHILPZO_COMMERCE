import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { AuthRealm } from '@philpzo/contracts';
import { createStructuredLogger } from '@philpzo/observability';
import type { ApiEnv } from '../../../common/env';
import { API_ENV } from '../../../infra/database.module';

export const OTP_PROVIDER = Symbol('OTP_PROVIDER');

export interface OtpDispatchPayload {
  challengeId: string;
  channel: 'email' | 'sms';
  destination: string;
  realm: AuthRealm;
  purpose: 'verify_contact' | 'login' | 'password_reset';
  code: string;
}

export interface OtpDispatchResult {
  provider: 'local_dev' | 'disabled';
  accepted: boolean;
  devCodePreview?: string;
}

export interface OtpProvider {
  dispatch(payload: OtpDispatchPayload): Promise<OtpDispatchResult>;
}

const logger = createStructuredLogger('philpzo-otp');

@Injectable()
export class ConfiguredOtpProvider implements OtpProvider {
  // In-memory inspection buffer solely for local automated tests (never populated in production)
  private readonly lastDevCodes = new Map<string, string>();

  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {}

  async dispatch(payload: OtpDispatchPayload): Promise<OtpDispatchResult> {
    if (this.env.NODE_ENV === 'production' || this.env.OTP_PROVIDER === 'disabled') {
      throw new ServiceUnavailableException({
        code: 'OTP_PROVIDER_UNCONFIGURED',
        message: 'External OTP provider credentials are not configured for this environment',
      });
    }

    this.lastDevCodes.set(payload.challengeId, payload.code);
    logger.info('Dispatched OTP via local_dev adapter', {
      challengeId: payload.challengeId,
      channel: payload.channel,
      realm: payload.realm,
      purpose: payload.purpose,
    });

    return {
      provider: 'local_dev',
      accepted: true,
      devCodePreview: payload.code,
    };
  }

  getLastDevCodeForTesting(challengeId: string): string | undefined {
    if (this.env.NODE_ENV === 'production') {
      return undefined;
    }
    return this.lastDevCodes.get(challengeId);
  }
}
