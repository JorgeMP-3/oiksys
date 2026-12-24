"""Drive only the synthetic account through real OAuth browser redirects."""
import argparse,json,re
from pathlib import Path
from urllib.parse import urlsplit
import httpx

parser=argparse.ArgumentParser()
parser.add_argument('authorize_url')
parser.add_argument('--session',default='/e2e/session.json')
args=parser.parse_args()
fixture=json.loads(Path(args.session).read_text())
host=urlsplit(args.authorize_url).hostname
with httpx.Client(timeout=20,trust_env=False,follow_redirects=False) as browser:
    browser.cookies.set('session-id',fixture['session_cookie'])
    response=browser.get(args.authorize_url)
    assert response.status_code==302,(response.status_code,response.text)
    consent_url=response.headers['location']
    assert urlsplit(consent_url).hostname==host
    response=browser.get(consent_url)
    assert response.status_code==200,(response.status_code,response.text)
    reference=re.search(r'name="request" value="([^"]+)"',response.text)[1]
    csrf=browser.cookies.get('csrftoken')
    response=browser.post(consent_url,data={'csrfmiddlewaretoken':csrf,'request':reference,'decision':'allow',
                          'work':'write','structure':'write','analysis':'none','grapheus':'none'})
    # The consent leaves by Refresh, not 302: form-action 'self' blocks redirects after a POST (#522).
    assert response.status_code==200 and 'location' not in response.headers,(response.status_code,response.text)
    response=browser.get(response.headers['refresh'].split('url=',1)[1])
    assert response.status_code==303,(response.status_code,response.text)
    print(response.headers['location'])
