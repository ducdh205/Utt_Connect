import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, type JWTPayload } from 'jose';
import { randomBytes } from 'node:crypto';
import { ENV, type Env } from '../../config/env';
import { RedisService } from '../../config/redis.service';
import type { User } from '../../generated/prisma/client';
import { AppError, forbidden, notFound } from '../../utils/errors';
import { UsersService } from '../users/users.service';
import { IDENTITY_KEYS, type IdentityKeys, type IdentityProvider } from './identity-keys';

const OAUTH_TTL_SECONDS = 600;
const oauthKey = (state: string) => `oauth:${state}`;

const notConfigured = () => notFound('Hệ thống chưa bật hình thức đăng nhập này.');
const invalidToken = () => new AppError(401, 'UNAUTHENTICATED', 'Thông tin đăng nhập không hợp lệ hoặc đã hết hạn.');

export function isProvider(v: string): v is IdentityProvider {
  return v === 'google' || v === 'microsoft';
}

/** Tên trong token; thiếu thì lấy phần trước @ của email. */
const displayName = (p: JWTPayload, email: string) =>
  (typeof p.name === 'string' && p.name.trim()) || email.split('@')[0];

/** Đăng nhập bằng tài khoản trường: giảng viên qua Google, sinh viên qua Microsoft. */
@Injectable()
export class AuthService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(IDENTITY_KEYS) private readonly keys: IdentityKeys,
    private readonly users: UsersService,
    private readonly redis: RedisService,
  ) {}

  /** Cấu hình từng nhà cung cấp; thiếu biến nào thì coi như chưa bật (không bao giờ bỏ qua kiểm tra aud/iss). */
  private config(provider: IdentityProvider) {
    const e = this.env;
    if (provider === 'google') {
      if (!e.GOOGLE_CLIENT_ID || !e.GOOGLE_CLIENT_SECRET || !e.LECTURER_GOOGLE_DOMAIN) throw notConfigured();
      return {
        clientId: e.GOOGLE_CLIENT_ID,
        clientSecret: e.GOOGLE_CLIENT_SECRET,
        issuer: 'https://accounts.google.com',
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        scope: 'openid email profile',
      };
    }
    if (!e.MS_CLIENT_ID || !e.MS_CLIENT_SECRET || !e.STUDENT_MS_TENANT_ID) throw notConfigured();
    const tenant = e.STUDENT_MS_TENANT_ID;
    return {
      clientId: e.MS_CLIENT_ID,
      clientSecret: e.MS_CLIENT_SECRET,
      issuer: `https://login.microsoftonline.com/${tenant}/v2.0`,
      authorizeUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
      scope: 'openid profile',
    };
  }

  private redirectUri(provider: IdentityProvider) {
    return `${this.env.APP_ORIGIN.replace(/\/$/, '')}/api/auth/${provider}/callback`;
  }

  /** Bước 1 của OAuth: tạo state và nonce, giữ trong Redis 10 phút, trả địa chỉ chuyển hướng. */
  async startLogin(provider: IdentityProvider): Promise<{ url: string; state: string }> {
    const cfg = this.config(provider);
    const state = randomBytes(24).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    await this.redis.client.set(oauthKey(state), JSON.stringify({ provider, nonce }), 'EX', OAUTH_TTL_SECONDS);
    const url = new URL(cfg.authorizeUrl);
    url.searchParams.set('client_id', cfg.clientId);
    url.searchParams.set('redirect_uri', this.redirectUri(provider));
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', cfg.scope);
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    if (provider === 'google') url.searchParams.set('hd', this.env.LECTURER_GOOGLE_DOMAIN!);
    return { url: url.toString(), state };
  }

  /** Bước 2 của OAuth: state dùng một lần, đổi code lấy id_token rồi xác minh. */
  async completeLogin(provider: IdentityProvider, code: string, state: string): Promise<User> {
    const raw = await this.redis.client.getdel(oauthKey(state));
    if (!raw) throw invalidToken();
    const saved = JSON.parse(raw) as { provider: IdentityProvider; nonce: string };
    if (saved.provider !== provider) throw invalidToken();

    const cfg = this.config(provider);
    let idToken: string | undefined;
    try {
      const res = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: this.redirectUri(provider),
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) idToken = ((await res.json()) as { id_token?: string }).id_token;
    } catch {
      // Lỗi mạng hoặc phản hồi hỏng: xử lý chung bên dưới.
    }
    if (!idToken) throw invalidToken();
    return this.verifyIdentity(provider, idToken, saved.nonce);
  }

  async verifyIdentity(provider: IdentityProvider, idToken: string, expectedNonce: string): Promise<User> {
    const cfg = this.config(provider);
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(idToken, this.keys.resolve(provider), {
        audience: cfg.clientId,
        issuer: cfg.issuer,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iss', 'aud'],
      }));
    } catch {
      throw invalidToken();
    }
    if (!expectedNonce || payload.nonce !== expectedNonce) throw invalidToken();
    return provider === 'google' ? this.matchGoogle(payload) : this.matchMicrosoft(payload);
  }

  private async matchGoogle(p: JWTPayload): Promise<User> {
    if (p.hd !== this.env.LECTURER_GOOGLE_DOMAIN) {
      throw forbidden('Chỉ tài khoản Google của trường mới được đăng nhập bằng cách này.');
    }
    if (p.email_verified !== true && p.email_verified !== 'true') throw forbidden('Email Google chưa được xác minh.');
    if (typeof p.email !== 'string' || typeof p.sub !== 'string') throw forbidden('Thiếu thông tin tài khoản Google.');

    const existing = await this.users.findByEmail(p.email);
    if (existing) {
      if (existing.role === 'STUDENT') throw forbidden('Sinh viên hãy đăng nhập bằng tài khoản Microsoft.');
      if (existing.providerSubject) {
        if (existing.provider !== 'google' || existing.providerSubject !== p.sub) {
          throw forbidden('Tài khoản này đã gắn với một tài khoản Google khác.');
        }
        return existing;
      }
      return this.users.bindProvider(existing.id, 'google', p.sub);
    }
    return this.users.createPending({
      email: p.email,
      name: displayName(p, p.email),
      role: 'LECTURER',
      provider: 'google',
      providerSubject: p.sub,
    });
  }

  private async matchMicrosoft(p: JWTPayload): Promise<User> {
    if (p.tid !== this.env.STUDENT_MS_TENANT_ID)
      throw forbidden('Chỉ tài khoản Microsoft của sinh viên trường mới được đăng nhập.');
    if (typeof p.oid !== 'string' || typeof p.preferred_username !== 'string') {
      throw forbidden('Thiếu thông tin tài khoản Microsoft.');
    }
    // Không dùng claim `email`: người dùng có thể tự đặt, chỉ `oid` và `preferred_username` do tenant cấp.
    const bound = await this.users.findByProviderSubject('microsoft', p.oid);
    if (bound) {
      if (bound.role !== 'STUDENT') throw forbidden('Giảng viên hãy đăng nhập bằng tài khoản Google.');
      return bound;
    }
    const email = p.preferred_username.toLowerCase();
    const listed = await this.users.findUnboundByEmail(email, 'STUDENT');
    if (listed) return this.users.bindProvider(listed.id, 'microsoft', p.oid);
    if (await this.users.findByEmail(email)) {
      throw forbidden('Tài khoản này không đăng nhập được bằng Microsoft.');
    }
    return this.users.createPending({
      email,
      name: displayName(p, email),
      role: 'STUDENT',
      provider: 'microsoft',
      providerSubject: p.oid,
    });
  }
}
