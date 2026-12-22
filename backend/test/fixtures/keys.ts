import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK, type JWTVerifyGetKey } from 'jose';
import type { IdentityKeys, IdentityProvider } from '../../src/services/auth/identity-keys';

export const TEST_NONCE = 'nonce-test-1';

interface Pair {
  privateKey: CryptoKey;
  jwk: JWK;
}

async function makePair(kid: string): Promise<Pair> {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = await exportJWK(publicKey);
  return { privateKey, jwk: { ...jwk, kid, alg: 'RS256', use: 'sig' } };
}

let cached: Promise<{ trusted: Pair; stranger: Pair }> | undefined;
function pairs() {
  cached ??= Promise.all([makePair('trusted'), makePair('stranger')]).then(([trusted, stranger]) => ({ trusted, stranger }));
  return cached;
}

/** Khóa công khai cục bộ thay cho JWKS của Google/Microsoft. Chỉ tin khóa "trusted". */
export async function testIdentityKeys(): Promise<IdentityKeys> {
  const { trusted } = await pairs();
  const local: JWTVerifyGetKey = createLocalJWKSet({ keys: [trusted.jwk] });
  return { resolve: (_provider: IdentityProvider) => local };
}

export type Claims = Record<string, unknown>;

function defaults(provider: IdentityProvider): Claims {
  const now = Math.floor(Date.now() / 1000);
  const base = { iat: now, exp: now + 3600, nonce: TEST_NONCE };
  if (provider === 'google') {
    return {
      ...base,
      iss: 'https://accounts.google.com',
      aud: process.env.GOOGLE_CLIENT_ID,
      sub: 'google-sub-1',
      email: 'gv.moi@lecturer.demo.test',
      email_verified: true,
      hd: process.env.LECTURER_GOOGLE_DOMAIN,
      name: 'Giảng Viên Mới',
    };
  }
  return {
    ...base,
    iss: `https://login.microsoftonline.com/${process.env.STUDENT_MS_TENANT_ID}/v2.0`,
    aud: process.env.MS_CLIENT_ID,
    tid: process.env.STUDENT_MS_TENANT_ID,
    oid: 'ms-oid-1',
    sub: 'ms-sub-1',
    preferred_username: 'sv.moi@student.demo.test',
    name: 'Sinh Viên Mới',
  };
}

/**
 * Tự ký id_token như nhà cung cấp. `claims` ghi đè mặc định; giá trị undefined nghĩa là bỏ claim.
 * `signedBy: 'stranger'` ký bằng khóa lạ để thử chữ ký sai.
 */
export async function signToken(
  provider: IdentityProvider,
  claims: Claims = {},
  signedBy: 'trusted' | 'stranger' = 'trusted',
): Promise<string> {
  const merged: Claims = { ...defaults(provider), ...claims };
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  const p = (await pairs())[signedBy];
  return new SignJWT(merged as never).setProtectedHeader({ alg: 'RS256', kid: p.jwk.kid }).sign(p.privateKey);
}
