import { json } from '../../_jiim.js';

export default function handler(req: any, res: any) {
  const origin = 'https://jiim-app.vercel.app';
  return json(res, 200, {
    issuer: origin,
    authorization_endpoint: origin + '/api/oauth/authorize',
    token_endpoint: origin + '/api/oauth/token',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['fitness.read'],
  });
}
