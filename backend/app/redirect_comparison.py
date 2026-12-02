"""Compare Webdev redirect storage without mistaking a removed final slash for an edit."""
from urllib.parse import urlsplit

from app.domain_redirects import redirect_address
from app.network_state import domain_name


def address_key(value):
    value = redirect_address(value)
    url = urlsplit('https://' + value)
    path = url.path[:-1] if url.path.endswith('/') else url.path
    return url.hostname.lower(), path, url.query, url.fragment


def same_rows(actual, expected):
    if not isinstance(actual, list) or not isinstance(expected, list) or len(actual) != len(expected):
        return False
    try:
        return all({**a, 'value': address_key(a['value'])} == {**b, 'value': address_key(b['value'])}
                   for a, b in zip(actual, expected))
    except (ValueError, KeyError, TypeError):
        return False


def request_satisfied(request, state):
    if request.get('action') != 'domain_redirect' or not state.get('redirects_verified', state.get('has_domain_redirects')):
        return False
    rows = state.get('domain_redirects')
    if not isinstance(rows, list):
        return False
    source = domain_name(request.get('redirect_source'))
    original = domain_name(request.get('redirect_original_source'))
    if request.get('redirect_delete'):
        return bool(original) and not any(domain_name(row['url']) == original for row in rows)
    if original and original != source and any(domain_name(row['url']) == original for row in rows):
        return False
    matching = [row for row in rows if domain_name(row['url']) == source]
    try:
        return len(matching) == 1 and address_key(matching[0]['value']) == address_key(request.get('redirect_target'))
    except (ValueError, TypeError):
        return False


def verify_normalized_target(request, state):
    """Only a storage slash difference needs HTTP confirmation; never follow redirects."""
    if request.get('action') != 'domain_redirect' or request.get('redirect_delete'):
        return
    target = redirect_address(request.get('redirect_target'))
    matching = [r for r in state.get('domain_redirects', []) if domain_name(r['url']) == domain_name(request.get('redirect_source'))]
    if len(matching) != 1 or redirect_address(matching[0]['value']) == target:
        return
    if address_key(matching[0]['value']) != address_key(target):
        return
    import asyncio
    import httpx
    from app.factual_research import require_public_url
    url = 'https://' + target
    asyncio.run(require_public_url(url))
    with httpx.Client(timeout=10, follow_redirects=False, trust_env=False,
                      headers={'User-Agent': 'PagePilot-Redirect-Check/1.0'}) as client:
        with client.stream('GET', url) as response:
            if response.status_code != 200:
                location = response.headers.get('location')
                raise ValueError(f'REDIRECT_TARGET_HTTP: {url} — HTTP {response.status_code}'
                                 + (f', Location: {location}' if location else '') + '. Настройки сохранены; проверьте страницу назначения.')
