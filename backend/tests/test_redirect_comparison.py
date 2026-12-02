from contextlib import contextmanager
from types import SimpleNamespace

import httpx
import pytest
from app import redirect_comparison as compare
from app.project_network import operation_matches


def test_storage_slash_does_not_change_redirect_operation_but_case_and_query_do():
    op=SimpleNamespace(action='domain_redirect',request_payload={'redirects':[{'url':'old.test','value':'main.test/Offer/?x=1','custom':'keep'}]})
    state={'has_domain_redirects':True,'domain_redirects':[{'url':'old.test','value':'main.test/Offer?x=1','custom':'keep'}]}
    assert operation_matches(op,state)
    state['domain_redirects'][0]['value']='main.test/offer?x=1'
    assert not operation_matches(op,state)
    state['domain_redirects'][0]['value']='main.test/Offer?x=2'
    assert not operation_matches(op,state)


@pytest.mark.parametrize('status,location',[(200,None),(301,'https://main.test/page'),(404,None)])
def test_normalized_storage_checks_exact_requested_url_without_following(monkeypatch,status,location):
    import app.factual_research as research
    urls=[]
    async def validate(url):urls.append(url)
    monkeypatch.setattr(research,'require_public_url',validate)
    class Client:
        def __init__(self,**kwargs):assert kwargs['follow_redirects'] is False
        def __enter__(self):return self
        def __exit__(self,*args):pass
        @contextmanager
        def stream(self,method,url):
            assert method=='GET' and url=='https://main.test/page/'
            yield httpx.Response(status,headers={'Location':location} if location else {})
    monkeypatch.setattr(httpx,'Client',Client)
    request={'action':'domain_redirect','redirect_source':'old.test','redirect_target':'main.test/page/'}
    state={'domain_redirects':[{'url':'old.test','value':'main.test/page'}]}
    if status==200:compare.verify_normalized_target(request,state)
    else:
        with pytest.raises(ValueError,match='REDIRECT_TARGET_HTTP:'):compare.verify_normalized_target(request,state)
    assert urls==['https://main.test/page/']


def test_settings_metadata_and_distinct_routes_remain_significant():
    assert not compare.same_rows([{'url':'old.test','value':'main.test/a','flag':True}],[{'url':'old.test','value':'main.test/a/','flag':False}])
    assert not compare.same_rows([{'url':'old.test','value':'main.test/a'}],[{'url':'old.test','value':'main.test/b/'}])
