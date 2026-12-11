import assert from 'node:assert/strict';
import test from 'node:test';
import launch from '../netlify/functions/microsoft-office.mjs';
import { officeTemplate } from '../src/studio/officeTemplates.mjs';

const origin = 'https://ag-study-studioo.netlify.app';

test('launches the genuine Microsoft editors when Graph is unconfigured', async () => {
  for (const app of ['word', 'powerpoint', 'excel']) {
    const response = await launch(new Request(`${origin}/.netlify/functions/microsoft-office?app=${app}`));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), `https://${app}.new/`);
  }
  const unknown = await launch(new Request(`${origin}/.netlify/functions/microsoft-office?app=unknown`));
  assert.equal(unknown.status, 400);
});

test('requires the matching OAuth state before creating an Excel workbook through Graph', async (t) => {
  process.env.MS_OFFICE_CLIENT_ID = 'fixture-client-id';
  process.env.MS_OFFICE_CLIENT_SECRET = 'fixture-secret';
  process.env.MS_OFFICE_STATE_SECRET = 'private-fixture-state-secret-at-least-32-characters';
  t.after(() => {
    delete process.env.MS_OFFICE_CLIENT_ID;
    delete process.env.MS_OFFICE_CLIENT_SECRET;
    delete process.env.MS_OFFICE_STATE_SECRET;
  });

  const start = await launch(new Request(`${origin}/.netlify/functions/microsoft-office?app=excel`));
  const authorize = new URL(start.headers.get('location'));
  assert.equal(authorize.hostname, 'login.microsoftonline.com');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  const cookies = start.headers.get('set-cookie').split(';')[0];
  const callback = authorize.searchParams.get('redirect_uri');
  const state = authorize.searchParams.get('state');
  const request = (oauthState) => new Request(`${callback}?code=fixture-code&state=${oauthState}`, { headers: { Cookie: cookies } });

  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/token')) {
      assert.match(options.body.get('code_verifier'), /^[A-Za-z0-9_-]{43}$/);
      return Response.json({ access_token: 'fixture-token' });
    }
    assert.match(url, /^https:\/\/graph.microsoft.com\/v1.0\/me\/drive\/root:.*\.xlsx:\/content$/);
    assert.equal(options.method, 'PUT');
    assert.deepEqual(options.body, officeTemplate('xlsx', 'blank'));
    return Response.json({ webUrl: 'https://contoso.sharepoint.com/workbook' });
  });
  const invalid = await launch(request('invalid'));
  assert.match(invalid.headers.get('location'), /office=cancelled/);
  assert.equal(fetchMock.mock.callCount(), 0);
  const valid = await launch(request(state));
  assert.equal(valid.headers.get('location'), 'https://contoso.sharepoint.com/workbook');
  assert.equal(fetchMock.mock.callCount(), 2);
});
