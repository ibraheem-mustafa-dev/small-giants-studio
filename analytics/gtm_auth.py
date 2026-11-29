# One-time Google sign-in for Tag Manager and Analytics admin access (desktop OAuth with PKCE and a loopback
# redirect). Prints the URL to open, waits up to 15 minutes for the approval, then writes the tokens to
# ~/.claude/secrets/dot-secrets/gtm-ga-token.json (never printed).
import base64, hashlib, http.server, json, os, secrets, threading, urllib.parse, urllib.request, pathlib, sys

SEC = pathlib.Path.home() / '.claude' / 'secrets' / 'dot-secrets'
client = json.load(open(SEC / 'oauth' / 'google-oauth.json'))['installed']
PORT = 8765
REDIRECT = f'http://localhost:{PORT}/'
SCOPES = ['https://www.googleapis.com/auth/tagmanager.edit.containers',
          'https://www.googleapis.com/auth/tagmanager.edit.containerversions',
          'https://www.googleapis.com/auth/tagmanager.publish',
          'https://www.googleapis.com/auth/tagmanager.readonly',
          'https://www.googleapis.com/auth/analytics.edit',
          'https://www.googleapis.com/auth/analytics.readonly']
verifier = secrets.token_urlsafe(64)
challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
state = secrets.token_urlsafe(16)
url = client['auth_uri'] + '?' + urllib.parse.urlencode({
    'client_id': client['client_id'], 'redirect_uri': REDIRECT, 'response_type': 'code', 'scope': ' '.join(SCOPES),
    'access_type': 'offline', 'prompt': 'consent', 'login_hint': 'admin@ibraheemmustafa.com',
    'code_challenge': challenge, 'code_challenge_method': 'S256', 'state': state})
open(pathlib.Path(__file__).with_name('gtm_auth_url.txt'), 'w').write(url)
print('OPEN:', url, flush=True)
result = {}


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        if q.get('state', [''])[0] != state or 'code' not in q:
            self.send_response(400); self.end_headers(); self.wfile.write(b'Sign-in did not complete. You can close this tab.'); return
        result['code'] = q['code'][0]
        self.send_response(200); self.send_header('Content-Type', 'text/html'); self.end_headers()
        self.wfile.write(b'<p style="font:18px system-ui;padding:40px">Done. Tag Manager access is granted. You can close this tab.</p>')
        threading.Thread(target=self.server.shutdown).start()

    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(('127.0.0.1', PORT), H)
threading.Timer(900, srv.shutdown).start()
srv.serve_forever()
if 'code' not in result:
    print('TIMEOUT: no approval within 15 minutes'); sys.exit(1)
data = urllib.parse.urlencode({'code': result['code'], 'client_id': client['client_id'], 'client_secret': client['client_secret'],
                               'redirect_uri': REDIRECT, 'grant_type': 'authorization_code', 'code_verifier': verifier}).encode()
tok = json.load(urllib.request.urlopen(urllib.request.Request(client['token_uri'], data=data)))
out = SEC / 'gtm-ga-token.json'
json.dump({'refresh_token': tok.get('refresh_token'), 'scope': tok.get('scope'), 'account_hint': 'admin@ibraheemmustafa.com'}, open(out, 'w'))
print('SAVED', out, 'scopes:', tok.get('scope'))
