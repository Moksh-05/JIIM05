export async function GET() {
  const origin = 'https://jiim-app.vercel.app';
  return new Response(JSON.stringify({
    issuer: origin,
    authorization_endpoint: origin + '/api/oauth/authorize',
    token_endpoint: origin + '/api/oauth/token',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['fitness.read'],
  }), { status: 200, headers: { 'content-type': 'application/json' } });
}
