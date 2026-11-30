import asyncio
from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import select
from app import models, background_jobs, competitor_site_structure as crawl
from app.db import get_db
from app.security import require_auth
from app.site_templates_api import router
from app.template_knowledge_library import save, listing
from app.template_knowledge import attach_sources, source_excerpt
from test_site_templates import db, content
from test_template_knowledge import setup_template

HTML='<html><head><title>Example Lemon Casino</title></head><body><h1>Example brand</h1><p>'+('Original competitor material and useful information. '*15)+'</p><a href="/bonus/">Bonus</a><a href="https://outside.test/page/">Outside</a></body></html>'


def client(db,user):
    app=FastAPI();app.include_router(router)
    app.dependency_overrides[get_db]=lambda:db
    app.dependency_overrides[require_auth]=lambda:{'id':user.id,'is_admin':True}
    return TestClient(app)


def test_upload_scoped_count_dedup_and_automatic_template_snapshot(db):
    user,provider,_=setup_template(db)
    api=client(db,user)
    payload={'brand':'Lemon Casino','geo':'PL','html':HTML,'filename':'competitor.html'}
    saved=api.post('/site-templates/knowledge',json=payload)
    assert saved.status_code==201,saved.text
    assert saved.json()['count']==2  # Existing imported Lemon PL plus this example.
    assert api.post('/site-templates/knowledge',json=payload).json()['source']['duplicate']
    assert api.get('/site-templates/knowledge?brand=Lemon-Casino&geo=pl').json()['count']==2
    assert api.get('/site-templates/knowledge?brand=Lemon-Casino&geo=CZ').json()['count']==0
    assert 'html' not in api.get('/site-templates/knowledge?brand=Lemon-Casino&geo=pl').json()['sources'][0]
    created=api.post('/site-templates',json={'brand':'Lemon Casino','geo':'PL','language':'pl','ai_provider_id':provider.id,'collect_competitors':False})
    assert created.status_code==202,created.text
    sources=api.get('/site-templates/'+created.json()['id']+'/sources').json()
    assert len(sources)==2 and any(s['html']==HTML for s in sources)
    assert len(db.scalars(select(models.TemplateKnowledgeExample)).all())==1


def test_generic_geo_source_structure_and_background_dispatch(db):
    user,provider,_=setup_template(db);api=client(db,user)
    payload={'brand':'Общие ключи','geo':'PL','html':HTML,'url':'https://example.test/','filename':'home.html'}
    result=api.post('/site-templates/knowledge',json=payload)
    assert result.status_code==201,result.text
    row=db.scalar(select(models.TemplateKnowledgeExample))
    assert row.geo=='PL' and row.structure['status']=='queued'
    assert len(row.structure['pages'])==2
    assert api.get('/site-templates/knowledge',params={'brand':'Онлайн казино','geo':'PL'}).json()['count']==1
    assert api.get('/site-templates/knowledge',params={'brand':'Онлайн казино','geo':'CZ'}).json()['count']==0
    assert api.get('/site-templates/knowledge',params={'brand':'Онлайн казино','geo':'DE'}).json()['count']==0
    assert api.get('/site-templates/knowledge',params={'brand':'Other','geo':'PL'}).json()['count']==0
    queued=[];background_jobs.dispatch_pending(db,lambda id,queue:queued.append(queue))
    assert queued==['maintenance']
    template=models.SiteTemplate(created_by_user_id=user.id,brand='Онлайн казино',geo='PL',language='pl',request_data={})
    db.add(template);db.flush();attach_sources(db,template);db.commit()
    source=db.scalar(select(models.TemplateSource).where(models.TemplateSource.template_id==template.id))
    assert source.google_html==HTML and len(source_excerpt(source)['site_structure']['pages'])==2
    row.structure={**row.structure,'status':'completed','pages':[{'url':row.url,'title':'Home'},{'url':row.url+'bonus/','title':'Welcome bonus'}]};db.commit()
    attach_sources(db,template);db.commit()
    assert source.capture['site_structure']['status']=='completed'
    assert len(db.scalars(select(models.TemplateSource).where(models.TemplateSource.template_id==template.id)).all())==1


@pytest.mark.parametrize('change',[{'html':''},{'html':'x'},{'brand':''},{'geo':''},{'html':'x'*10_000_001}])
def test_invalid_upload_never_saved(db,change):
    user,_,_=setup_template(db);api=client(db,user)
    result=api.post('/site-templates/knowledge',json={'brand':'Lemon Casino','geo':'PL','html':HTML,**change})
    assert result.status_code==422
    assert not db.scalar(select(models.TemplateKnowledgeExample.id))


def test_generic_requires_source_url_and_plain_text_supported(db):
    user,_,_=setup_template(db);api=client(db,user)
    result=api.post('/site-templates/knowledge',json={'brand':'Общие ключи','html':HTML})
    assert result.status_code==422
    assert api.post('/site-templates/knowledge',json={'brand':'Other','geo':'CZ','html':'Useful content. '*30,'filename':'source.txt'}).status_code==201


def test_generic_internal_url_is_preserved_and_relative_links_use_its_path(db):
    user,_,_=setup_template(db);api=client(db,user)
    url='https://example.test/pl/casino/'
    html=HTML.replace('<head>','<head><link rel="canonical" href="https://other.test/">')
    html=html.replace('href="/bonus/"','href="bonus/"')
    payload={'brand':'Общие ключи','geo':'PL','html':html,'url':url}
    response=api.post('/site-templates/knowledge',json=payload)
    assert response.status_code==201,response.text
    source=response.json()['source']
    assert source['url']==url
    assert [page['url'] for page in source['structure']['pages']]==[url,url+'bonus/']
    row=db.get(models.TemplateKnowledgeExample,source['id'])
    assert row.url==url and row.html==html
    assert api.post('/site-templates/knowledge',json=payload).json()['source']['duplicate']
    assert len(db.scalars(select(models.TemplateKnowledgeExample)).all())==1
    assert len(db.scalars(select(models.BackgroundJob)).all())==1


def test_generic_source_url_with_query_is_not_rewritten_to_domain_root(db):
    user,_,_=setup_template(db);api=client(db,user)
    url='https://example.test/index.php?page=casino&lang=pl'
    result=api.post('/site-templates/knowledge',json={'brand':'Общие ключи','geo':'PL','html':HTML,'url':url})
    assert result.status_code==201,result.text
    assert result.json()['source']['url']==url
    assert result.json()['source']['structure']['pages'][0]['url']==url


@pytest.mark.parametrize('url',['javascript:alert(1)','ftp://example.test/casino/','https://user:pass@example.test/casino/'])
def test_generic_internal_sources_still_require_http_without_credentials(db,url):
    user,_,_=setup_template(db);api=client(db,user)
    result=api.post('/site-templates/knowledge',json={'brand':'Общие ключи','geo':'PL','html':HTML,'url':url})
    assert result.status_code==422
    assert not db.scalar(select(models.TemplateKnowledgeExample))
    assert not db.scalar(select(models.BackgroundJob))


def test_parser_uses_home_and_sitemap_without_cross_domain_or_query_traps(monkeypatch):
    calls=[]
    async def public(url):
        assert 'outside.test' not in url and '127.0.0.1' not in url
    monkeypatch.setattr(crawl,'require_public_url',public)
    def response(request):
        calls.append(str(request.url))
        if request.url.path=='/sitemap.xml':return httpx.Response(200,text='<urlset><url><loc>https://example.test/terms/</loc></url><url><loc>http://127.0.0.1/private</loc></url></urlset>')
        return httpx.Response(200,text=f'<html><title>{request.url.path}</title><h1>Inner page</h1><h2>Conditions</h2></html>')
    original=httpx.AsyncClient
    monkeypatch.setattr(crawl.httpx,'AsyncClient',lambda **kw:original(transport=httpx.MockTransport(response),**kw))
    structure=asyncio.run(crawl.collect(HTML+'<a href="/?q=1">trap</a><a href="http://example.test:invalid/">invalid</a>','https://example.test/'))
    assert structure['status']=='completed'
    assert {p['path'] for p in structure['pages']}=={'/','/bonus/','/terms/'}
    assert structure['pages'][1]['headings']==[{'level':'h1','text':'Inner page'},{'level':'h2','text':'Conditions'}]
    assert not any('outside.test' in url or '?q' in url for url in calls)


def test_generic_knowledge_and_structure_reach_gemini_in_matching_geo(db,monkeypatch):
    from app import services,site_templates as templates
    user,provider,_=setup_template(db)
    save(db,'Общие ключи','PL',HTML,'https://example.test/','home.html',user.id)
    request=templates.TemplateRequest(brand='Онлайн казино',geo='PL',language='pl',ai_provider_id=provider.id,collect_competitors=False)
    template=models.SiteTemplate(created_by_user_id=user.id,brand=request.brand,geo=request.geo,language=request.language,request_data=request.model_dump())
    db.add(template);db.commit();prompts=[]
    async def gemini(provider,prompt,**kwargs):
        prompts.append(prompt)
        assert 'Original competitor material' in prompt
        if len(prompts)==1:
            assert 'site_structure' in prompt and '/bonus/' in prompt
            return {'candidates':[{'content':{'parts':[{'text':'Useful analysis. '*30}]}}]}
        import json
        return {'candidates':[{'content':{'parts':[{'text':json.dumps(content().model_dump())}]}}]}
    monkeypatch.setattr(services,'call_gemini',gemini)
    assert asyncio.run(templates.generate(db,template,content_only=True))['status']=='content_ready'
    assert len(prompts)==2


def test_same_generic_html_can_belong_to_separate_geo_groups(db):
    user,_,_=setup_template(db)
    pl=save(db,'Общие ключи','PL',HTML,'https://example.test/casino/','reference.html',user.id)
    cz=save(db,'Общие ключи','CZ',HTML,'https://example.test/casino/','reference.html',user.id)
    assert pl['id']!=cz['id'] and not cz['duplicate']
    assert listing(db,'Общие ключи','PL')['sources'][0]['id']==pl['id']
    assert listing(db,'Общие ключи','CZ')['sources'][0]['id']==cz['id']
    assert save(db,'Общие ключи','PL',HTML,'https://example.test/casino/','reference.html',user.id)['duplicate']


def test_legacy_unscoped_examples_are_preserved_but_not_assigned_to_a_country(db):
    import hashlib
    user,_,_=setup_template(db)
    row=models.TemplateKnowledgeExample(brand='Общие ключи',brand_key='general',geo='*',
        url='https://legacy.test/',title='Legacy',filename='legacy.html',html=HTML,
        sha256=hashlib.sha256(HTML.encode()).hexdigest(),created_by_user_id=user.id,structure={})
    db.add(row);db.commit()
    assert listing(db,'Общие ключи','*')['sources'][0]['id']==row.id
    assert listing(db,'Общие ключи','PL')['count']==listing(db,'Общие ключи','CZ')['count']==0
    from app.template_knowledge_library import entries
    assert any(item['id']==row.id for item in entries(db))


def test_library_accepts_more_than_thirty_examples(db):
    user,_,_=setup_template(db)
    for index in range(31):
        save(db,'Other','CZ',HTML.replace('Example brand',f'Example brand {index}'),
            f'https://competitor-{index}.test/','reference.html',user.id,commit=False)
    db.commit()
    assert listing(db,'Other','CZ')['count']==31


def test_full_html_above_old_two_megabyte_limit_is_saved_exactly(db):
    import hashlib
    user,_,_=setup_template(db);api=client(db,user)
    html=HTML.replace('</body>', '<!--'+'x'*3_700_000+'--></body>')
    result=api.post('/site-templates/knowledge',json={
        'brand':'Общие ключи','geo':'CZ','html':html,'url':'https://large.test/casino/'})
    assert result.status_code==201,result.text
    row=db.get(models.TemplateKnowledgeExample,result.json()['source']['id'])
    assert row.html==html and row.sha256==hashlib.sha256(html.encode()).hexdigest()
    template=db.scalar(select(models.SiteTemplate).where(models.SiteTemplate.status=='sources_ready'))
    assert db.scalar(select(models.TemplateSource).where(models.TemplateSource.template_id==template.id)).google_html==html


def test_structure_refresh_preserves_first_screen_and_selection_evidence(db,monkeypatch):
    from types import SimpleNamespace
    user,_,_=setup_template(db)
    saved=save(db,'Общие ключи','CZ',HTML,'https://example.test/casino/','reference.html',user.id)
    row=db.get(models.TemplateKnowledgeExample,saved['id'])
    evidence={'purpose':'mobile_first_screen','width':390,'reference_only':True}
    row.structure={**row.structure,'first_screen':evidence,'selection_rule_version':'2026-11-30'}
    db.commit()
    async def collect(html,url):
        assert html==HTML and url==row.url
        return {'status':'completed','pages':[{'url':url,'title':'Updated structure'}],'errors':[]}
    monkeypatch.setattr(crawl,'collect',collect)
    result=crawl.execute(db,SimpleNamespace(payload={'example_id':row.id}))
    assert result['pages']==1 and row.structure['status']=='completed'
    assert row.structure['first_screen']==evidence and row.structure['selection_rule_version']=='2026-11-30'
