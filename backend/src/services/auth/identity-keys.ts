import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { ENV, type Env } from '../../config/env';

export type IdentityProvider = 'google' | 'microsoft';

export const IDENTITY_KEYS = Symbol('IDENTITY_KEYS');

export interface IdentityKeys {
  resolve(provider: IdentityProvider): JWTVerifyGetKey;
}

/** Mặc định: lấy khóa công khai từ JWKS của Google / Microsoft. Kiểm thử thay bằng khóa cục bộ. */
@Injectable()
export class RemoteIdentityKeys implements IdentityKeys {
  private readonly cache = new Map<IdentityProvider, JWTVerifyGetKey>();

  constructor(@Inject(ENV) private readonly env: Env) {}

  resolve(provider: IdentityProvider): JWTVerifyGetKey {
    let keys = this.cache.get(provider);
    if (!keys) {
      const url =
        provider === 'google'
          ? 'https://www.googleapis.com/oauth2/v3/certs'
          : `https://login.microsoftonline.com/${this.env.STUDENT_MS_TENANT_ID ?? 'common'}/discovery/v2.0/keys`;
      keys = createRemoteJWKSet(new URL(url));
      this.cache.set(provider, keys);
    }
    return keys;
  }
}
