# Sets up the form and booking tracking in Tag Manager container GTM-TVZZV596 and its GA4 property (G-GDT5RXS400).
#   python gtm_setup.py inspect   read-only: shows the container's tags, triggers and variables and the GA4 property
#   python gtm_setup.py apply     adds what is missing (by name), creates a version, publishes it, and sets the GA4
#                                 key event, the Lead source dimension and Form interactions off
# Uses the token gtm_auth.py saved; prints no secret.
import json, pathlib, sys, urllib.error, urllib.parse, urllib.request

SEC = pathlib.Path.home() / '.claude' / 'secrets' / 'dot-secrets'
client = json.load(open(SEC / 'oauth' / 'google-oauth.json'))['installed']
rt = json.load(open(SEC / 'gtm-ga-token.json'))['refresh_token']
GTM_ID, GA_ID = 'GTM-TVZZV596', 'G-GDT5RXS400'
TM = 'https://tagmanager.googleapis.com/tagmanager/v2/'
ADMIN = 'https://analyticsadmin.googleapis.com/'


def token():
    data = urllib.parse.urlencode({'client_id': client['client_id'], 'client_secret': client['client_secret'], 'refresh_token': rt, 'grant_type': 'refresh_token'}).encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(client['token_uri'], data=data)))['access_token']


AT = token()


def call(method, url, body=None, ok=(200,)):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': 'Bearer ' + AT, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r:
            txt = r.read().decode()
            return json.loads(txt) if txt else {}
    except urllib.error.HTTPError as e:
        msg = e.read().decode()[:600]
        if e.code in ok:
            return {'_status': e.code, '_body': msg}
        raise SystemExit(f'{method} {url} -> {e.code}: {msg}')


def T(k, v):
    return {'type': 'template', 'key': k, 'value': v}


# ---- Tag Manager: find the container and its workspace ----
container = None
for acc in call('GET', TM + 'accounts').get('account', []):
    for c in call('GET', TM + acc['path'] + '/containers').get('container', []):
        if c.get('publicId') == GTM_ID:
            container = c
if not container:
    raise SystemExit('container ' + GTM_ID + ' not visible to this account')
wss = call('GET', TM + container['path'] + '/workspaces').get('workspace', [])
ws = next((w for w in wss if w['name'] == 'Default Workspace'), wss[0])
tags = call('GET', TM + ws['path'] + '/tags').get('tag', [])
trigs = call('GET', TM + ws['path'] + '/triggers').get('trigger', [])
vars_ = call('GET', TM + ws['path'] + '/variables').get('variable', [])
print('container', container['name'], container['publicId'], '| workspace', ws['name'])
for t in tags:
    params = {p['key']: p.get('value') for p in t.get('parameter', []) if 'value' in p}
    print('  tag', repr(t['name']), t['type'], {k: params[k] for k in ('tagId', 'measurementId', 'eventName', 'measurementIdOverride') if k in params}, 'fires on', t.get('firingTriggerId'))
for t in trigs:
    print('  trigger', repr(t['name']), t['type'], t.get('triggerId'))
for v in vars_:
    print('  variable', repr(v['name']), v['type'])

# ---- GA4: find the property behind the measurement ID ----
prop = stream = None
for summ in call('GET', ADMIN + 'v1beta/accountSummaries?pageSize=200').get('accountSummaries', []):
    for ps in summ.get('propertySummaries', []):
        for s in call('GET', ADMIN + 'v1beta/' + ps['property'] + '/dataStreams').get('dataStreams', []):
            if s.get('webStreamData', {}).get('measurementId') == GA_ID:
                prop, stream = ps, s
if prop:
    print('GA4 property', prop['property'], repr(prop.get('displayName')), '| stream', stream['name'], stream['webStreamData'].get('defaultUri'))
    kes = [k['eventName'] for k in call('GET', ADMIN + 'v1beta/' + prop['property'] + '/keyEvents').get('keyEvents', [])]
    dims = [d['parameterName'] for d in call('GET', ADMIN + 'v1beta/' + prop['property'] + '/customDimensions').get('customDimensions', [])]
    em = call('GET', ADMIN + 'v1alpha/' + stream['name'] + '/enhancedMeasurementSettings', ok=(200, 403, 404))
    print('  key events', kes, '| custom dimensions', dims, '| form interactions', em.get('formInteractionsEnabled', em.get('_status')))
else:
    print('GA4 property for', GA_ID, 'not visible to this account')

if len(sys.argv) < 2 or sys.argv[1] != 'apply':
    sys.exit(0)

# ---- Apply: Tag Manager ----
have_tag = {t['name'] for t in tags}
have_trig = {t['name']: t for t in trigs}
have_var = {v['name'] for v in vars_}
made = []


def add_var(name, typ, params):
    if name in have_var:
        return
    call('POST', TM + ws['path'] + '/variables', {'name': name, 'type': typ, 'parameter': params})
    made.append('variable ' + name)


add_var('SGS - GA4 measurement ID', 'c', [T('value', GA_ID)])
add_var('SGS - DLV lead_source', 'v', [{'type': 'integer', 'key': 'dataLayerVersion', 'value': '2'}, {'type': 'boolean', 'key': 'setDefaultValue', 'value': 'false'}, T('name', 'lead_source')])
add_var('SGS - DLV interests', 'v', [{'type': 'integer', 'key': 'dataLayerVersion', 'value': '2'}, {'type': 'boolean', 'key': 'setDefaultValue', 'value': 'false'}, T('name', 'interests')])


def add_trig(name, event):
    if name in have_trig:
        return have_trig[name]['triggerId']
    t = call('POST', TM + ws['path'] + '/triggers', {'name': name, 'type': 'customEvent', 'customEventFilter': [{'type': 'equals', 'parameter': [T('arg0', '{{_event}}'), T('arg1', event)]}]})
    made.append('trigger ' + name)
    return t['triggerId']


lead_t = add_trig('SGS - event generate_lead', 'generate_lead')
view_t = add_trig('SGS - event booking_view', 'booking_view')


def row(k, v):
    return {'type': 'map', 'map': [T('parameter', k), T('parameterValue', v)]}


def add_ga4_event(name, event, trig, rows):
    if name in have_tag:
        return
    call('POST', TM + ws['path'] + '/tags', {'name': name, 'type': 'gaawe', 'tagFiringOption': 'oncePerEvent', 'firingTriggerId': [trig], 'parameter': [
        {'type': 'boolean', 'key': 'sendEcommerceData', 'value': 'false'}, T('eventName', event), T('measurementIdOverride', '{{SGS - GA4 measurement ID}}'),
        {'type': 'list', 'key': 'eventSettingsTable', 'list': [row(k, v) for k, v in rows]}]})
    made.append('tag ' + name)


add_ga4_event('SGS - GA4 generate_lead (form or booking)', 'generate_lead', lead_t, [('lead_source', '{{SGS - DLV lead_source}}'), ('interests', '{{SGS - DLV interests}}')])
add_ga4_event('SGS - GA4 booking_view', 'booking_view', view_t, [('lead_source', '{{SGS - DLV lead_source}}')])

# A Google tag for G-GDT5RXS400 on every page, only if the container has none.
has_gtag = any(t['type'] in ('googtag', 'dest_ga') and GA_ID in json.dumps(t.get('parameter', [])) for t in tags)
if not has_gtag:
    call('POST', TM + ws['path'] + '/tags', {'name': 'SGS - Google tag ' + GA_ID, 'type': 'googtag', 'firingTriggerId': ['2147479573'], 'parameter': [T('tagId', GA_ID)]})
    made.append('tag SGS - Google tag ' + GA_ID + ' (Initialization - All Pages)')
# The site shows its own cookie banner and loads this container only after Accept, so the CookieYes banner tag
# would ask a second time: pause it (reversible in Tag Manager: unpause the tag).
for t in tags:
    if t['type'].startswith('cvt_') and 'CookieYes' in t['name'] and not t.get('paused'):
        t['paused'] = True
        call('PUT', TM + t['path'], t)
        made.append('paused tag ' + t['name'])
print('changed:', made or 'nothing, all present')

if made:
    v = call('POST', TM + ws['path'] + ':create_version', {'name': 'SGS form and booking tracking', 'notes': 'generate_lead (contact form, Cal.com booking) and booking_view as GA4 events'})
    cv = v.get('containerVersion')
    if not cv:
        raise SystemExit('version not created: ' + json.dumps(v)[:500])
    pub = call('POST', TM + cv['path'] + ':publish')
    print('published version', pub.get('containerVersion', {}).get('containerVersionId'))

# ---- Apply: GA4 ----
if prop:
    p = prop['property']
    r = call('POST', ADMIN + 'v1beta/' + p + '/keyEvents', {'eventName': 'generate_lead', 'countingMethod': 'ONCE_PER_EVENT'}, ok=(200, 409))
    print('key event generate_lead:', 'exists' if r.get('_status') == 409 else 'created')
    for pn, dn in (('lead_source', 'Lead source'), ('interests', 'Interests')):
        r = call('POST', ADMIN + 'v1beta/' + p + '/customDimensions', {'parameterName': pn, 'displayName': dn, 'scope': 'EVENT'}, ok=(200, 409))
        print('custom dimension', pn + ':', 'exists' if r.get('_status') == 409 else 'created')
    r = call('PATCH', ADMIN + 'v1alpha/' + stream['name'] + '/enhancedMeasurementSettings?updateMask=formInteractionsEnabled', {'formInteractionsEnabled': False}, ok=(200, 403, 404))
    print('form interactions off:', 'done' if not r.get('_status') else 'not changed (' + str(r.get('_status')) + ')')
