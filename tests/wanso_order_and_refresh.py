"""Explicit restaurant choice opens Order; refresh keeps this meal's context.

Uses actual home input, composer and follow-up buttons in Chinese/Vietnamese.
No price mutation or order submission to delivery services is performed.
"""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
BASE=os.getenv('PORTFOLIO_URL','http://127.0.0.1:8765/').rstrip('/')+'/'
OUT=ROOT/'work/wanso-order-and-refresh';OUT.mkdir(parents=True,exist_ok=True)
FILTERS=[s for s in os.getenv('WANSO_CASE_FILTER','').split(',') if s]
passed,failed=[],[]


def replies(page):return page.locator('.rich-chat .ios-chat-reply')
def sheet(page):return page.locator('.wanso-sheet[data-sheet="order"]')
def input_box(page):return page.locator('.ios-composer textarea')
def ids(reply):return reply.locator('.rich-recommendation').evaluate_all('(a)=>a.map(e=>e.dataset.storeId)')
def send(page,prompt):
    before=replies(page).count();input_box(page).fill(prompt);page.locator('.ios-composer .ios-send').click()
    expect(replies(page)).to_have_count(before+1,timeout=15000)
    expect(page.locator('.rich-processing')).to_have_count(0)
    return replies(page).last

def begin(page,lang,quantity=2):
    text=f'推荐5家鸡肉河粉，要{quantity}份，不放香菜，少辣，含配送预算160000đ。' if lang=='zh' else f'Gợi ý 5 quán phở gà, {quantity} phần, không rau mùi, ít cay, ngân sách 160.000đ gồm giao hàng.'
    page.locator('.native-home-query').fill(text);page.locator('.ios-home-search-submit').click()
    expect(replies(page)).to_have_count(1,timeout=15000)
    expect(page.locator('.ios-user-message')).to_have_count(1)
    expect(replies(page).first).to_have_attribute('data-kind','discover')
    expect(replies(page).first.locator('.rich-recommendation')).to_have_count(5)
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    return replies(page).first

def offers(page,identifier,quantity):
    return page.evaluate('([id,n])=>Object.fromEntries(["grab","shopee"].map(k=>[k,wansoOffers.calculate(wansoControls.storeFor(id),k,n)]))',[identifier,quantity])

def verify_order(page,identifier,quantity,platform=None,lang='zh',notes=True):
    modal=sheet(page);expect(modal).to_be_visible(timeout=5000)
    expect(modal).to_have_attribute('data-store-id',identifier)
    expect(modal).to_have_attribute('data-quantity',str(quantity))
    amounts=offers(page,identifier,quantity)
    if platform is None:
        values={k:v['total'] for k,v in amounts.items()}
        assert len(set(values.values()))>1,'Use the tie-specific test when totals are equal'
        platform=min(values,key=values.get)
    expect(modal).to_have_attribute('data-platform',platform)
    for field in ['price','merchantDiscount','couponDiscount','originalFee','deliveryDiscount','total']:
        shown=modal.locator(f'[data-field="{field}"] dd').inner_text()
        assert int(''.join(c for c in shown if c.isdigit()))==amounts[platform][field],(field,shown,amounts[platform][field])
    if notes:
        text=modal.locator('.order-taste-note').inner_text()
        for note in (['不放香菜','少辣'] if lang=='zh' else ['Không rau mùi','Ít cay']):assert note in text,(note,text)
    assert modal.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),'Order overflows the phone width'
    return modal

def close_order(page):
    sheet(page).locator('.sheet-close').click();expect(page.locator('.wanso-sheet')).not_to_be_visible()

def click_turn(page,button):
    before=replies(page).count();button.click()
    expect(replies(page)).to_have_count(before+1,timeout=15000)
    expect(page.locator('.rich-processing')).to_have_count(0)
    return replies(page).last

def footer_choice(page,lang):
    first=begin(page,lang);identifier=ids(first)[0]
    compare=click_turn(page,page.locator('.chat-next-question'))
    expect(compare).to_have_attribute('data-kind','compare');expect(page.locator('.wanso-sheet')).not_to_be_visible()
    expect(page.locator('.chat-next-question')).to_have_attribute('data-followup','choose-store')
    draft='再帮我确认营业时间，先不要发送。' if lang=='zh' else 'Kiểm tra giờ mở cửa giúp mình, chưa gửi nhé.'
    input_box(page).fill(draft)
    decision=click_turn(page,page.locator('.chat-next-question'))
    expect(decision).to_have_attribute('data-kind','decision')
    verify_order(page,identifier,2,lang=lang)
    expect(input_box(page)).to_have_value(draft)
    texts=page.locator('.ios-user-message').all_text_contents()
    page.locator('.screen').screenshot(path=str(OUT/f'{lang}-choose-order-screen.png'))
    sheet(page).screenshot(path=str(OUT/f'{lang}-choose-order.png'))
    close_order(page)
    expect(replies(page)).to_have_count(3)
    assert page.locator('.ios-user-message').all_text_contents()==texts
    expect(input_box(page)).to_have_value(draft)
    expect(page.locator('.ios-composer .ios-send')).to_be_enabled()
    expect(page.locator('.chat-refresh-question')).to_be_visible()

def ordinal_choice(page,lang):
    first=begin(page,lang);identifier=ids(first)[1]
    decision=send(page,'就选第2家。' if lang=='zh' else 'Chốt quán thứ hai nhé.')
    expect(decision).to_have_attribute('data-kind','decision')
    verify_order(page,identifier,2,lang=lang);close_order(page)
    expect(replies(page)).to_have_count(2);expect(input_box(page)).to_have_value('')

def expensive_platform(page,lang):
    first=begin(page,lang)
    eligible=[(i,k) for i,k in enumerate(ids(first)) if offers(page,k,2)['shopee']['total']>offers(page,k,2)['grab']['total']]
    assert eligible,'Fixture needs a restaurant with a higher ShopeeFood total'
    index,identifier=eligible[0]
    prompt=f'就选第{index+1}家，用ShopeeFood下单，不用换到更便宜的平台。' if lang=='zh' else f'Chốt quán thứ {index+1}, chọn ShopeeFood, không đổi sang nền tảng rẻ hơn.'
    send(page,prompt);verify_order(page,identifier,2,'shopee',lang)

def tied_platform(page,lang):
    prompt='推荐5家鸡肉法棍，一份，不放香菜，少辣，预算160000đ。' if lang=='zh' else 'Gợi ý 5 quán bánh mì gà, 1 phần, không rau mùi, ít cay, ngân sách 160.000đ.'
    page.locator('.native-home-query').fill(prompt);page.locator('.ios-home-search-submit').click()
    expect(replies(page)).to_have_count(1,timeout=15000)
    tie=page.evaluate('''()=>{const s=wansoCatalog.find(s=>s.city==='hanoi'&&s.key==='banh'&&wansoOffers.summary(s,'grab').total===wansoOffers.summary(s,'shopee').total);return {id:s.id,name:wansoI18n.text(s.name)}}''')
    send(page,f'就选这家店：{tie["name"]}，保留一份和原来的口味要求。' if lang=='zh' else f'Chốt quán này: {tie["name"]}, giữ 1 phần và khẩu vị đã chọn.')
    modal=sheet(page);expect(modal).to_be_visible(timeout=5000)
    expect(modal).to_have_attribute('data-store-id',tie['id'])
    expect(modal).to_have_attribute('data-platform','unselected')
    expect(modal.locator('.order-platform-choice')).to_have_count(2)
    assert modal.locator('.order-platform-choice').evaluate_all('(a)=>a.every(e=>e.getAttribute("aria-pressed")!=="true")')
    expect(modal.locator('[data-field="total"]')).to_have_count(0)
    modal.locator('.order-platform-choice[data-platform="shopee"]').click()
    verify_order(page,tie['id'],1,'shopee',lang)

def no_automatic_order(page,lang):
    expect(replies(page)).to_have_count(3)
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    note=send(page,'这家少辣，不放香菜。' if lang=='zh' else 'Quán này ít cay, không rau mùi nhé.')
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    assert note.get_attribute('data-kind') in ['decision','refine']
    send(page,'看看这家菜单，我还没有决定选哪家。' if lang=='zh' else 'Cho xem thực đơn quán này, mình chưa quyết định chọn quán.')
    expect(page.locator('.wanso-sheet[data-sheet="order"]')).not_to_be_visible()

def scene_set(page,identifiers):
    return set(page.evaluate('(ids)=>ids.map(id=>{const s=wansoControls.storeFor(id);return s.imageScene||s.image})',identifiers))

def displayed_scenes(page,reply):
    photo_ids=reply.locator('.rich-recommendation').filter(has=page.locator('img')).evaluate_all('(a)=>a.map(e=>e.dataset.storeId)')
    scenes=scene_set(page,photo_ids)
    assert len(scenes)==len(photo_ids),'A single new batch repeats a displayed photograph'
    return scenes

def footer_layout(page):
    page.wait_for_function('''()=>{
      const box=s=>document.querySelector(s)?.getBoundingClientRect();
      const main=box('.chat-next-question'),refresh=box('.chat-refresh-question'),input=box('.chat-input-row'),composer=box('.ios-composer'),nav=box('.phone-nav'),chat=box('.ios-chat');
      return main&&refresh&&input&&composer&&nav&&chat
        &&(main.right<=refresh.left+1||refresh.right<=main.left+1||main.bottom<=refresh.top+1||refresh.bottom<=main.top+1)
        &&Math.max(main.bottom,refresh.bottom)<=input.top+1&&input.bottom<=composer.bottom+1
        &&composer.bottom<=nav.top+1&&chat.bottom<=composer.top+1
        &&document.documentElement.scrollWidth<=innerWidth+1;
    }''',timeout=5000)
    for control in ['.chat-next-question','.chat-refresh-question']:
        assert page.locator(control).evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),control+' label is clipped'

def verify_fresh(page,reply,old_ids,old_scenes,quantity=2):
    expect(reply).to_have_attribute('data-kind','discover')
    new_ids=ids(reply);assert 1<=len(new_ids)<=5
    assert not set(old_ids)&set(new_ids),'Refresh reused a restaurant'
    scenes=displayed_scenes(page,reply)
    assert not scenes&old_scenes,'Refresh reused a displayed food photograph'
    stores=page.evaluate('(ids)=>ids.map(id=>wansoControls.storeFor(id))',new_ids)
    assert all(s['key']=='pho' for s in stores)
    for identifier in new_ids:
        values=offers(page,identifier,quantity);assert min(v['total'] for v in values.values())<=160000
    for line in reply.locator('.rich-total-label').all():expect(line).to_contain_text(str(quantity))
    text=reply.inner_text();assert '香菜' in text or 'rau mùi' in text.lower()
    expect(page.locator('.chat-refresh-question')).to_be_visible()
    footer_layout(page)
    return new_ids

def persistent_refresh(page,lang):
    first=begin(page,lang);old_ids=ids(first);old_scenes=scene_set(page,old_ids)
    button=page.locator('.chat-refresh-question');expect(button).to_be_visible();expect(button).to_be_enabled()
    assert button.inner_text().strip()
    click_turn(page,page.locator('.chat-next-question'));expect(button).to_be_visible()
    draft='这段草稿先保留。' if lang=='zh' else 'Giữ bản nháp này giúp mình.'
    input_box(page).fill(draft)
    before=replies(page).count();button.click();expect(button).to_be_disabled()
    expect(replies(page)).to_have_count(before+1,timeout=15000)
    verify_fresh(page,replies(page).last,old_ids,old_scenes)
    expect(input_box(page)).to_have_value(draft);expect(page.locator('.ios-composer .ios-send')).to_be_enabled()
    expect(page.locator('.wanso-sheet')).not_to_be_visible()

def text_refresh_old_binding(page,lang):
    first=begin(page,lang);old_ids=ids(first);old_scenes=scene_set(page,old_ids)
    compare=send(page,'比较第2家两个平台的费用。' if lang=='zh' else 'So giá hai nền tảng của quán thứ hai.')
    old_choose=replies(page).nth(1).locator('[data-followup="choose-store"]')
    expect(old_choose).to_have_attribute('data-followup-store-id',old_ids[1])
    fresh=send(page,'换一组。' if lang=='zh' else 'Đổi nhóm quán khác nhé.')
    new_ids=verify_fresh(page,fresh,old_ids,old_scenes)
    assert len(new_ids)>=2,'Fixture needs at least two fresh restaurants for ordinal checking'
    click_turn(page,old_choose);verify_order(page,old_ids[1],2,lang=lang);close_order(page)
    send(page,'就选第2家。' if lang=='zh' else 'Chốt quán thứ hai nhé.')
    verify_order(page,new_ids[1],2,lang=lang)

def many_refreshes(page,lang):
    first=begin(page,lang)
    seen_ids=set(ids(first));seen_scenes=displayed_scenes(page,first)
    text_only=False
    footer_layout(page)
    for index in range(5):
        fresh=click_turn(page,page.locator('.chat-refresh-question'))
        new_ids=verify_fresh(page,fresh,seen_ids,seen_scenes)
        assert len(new_ids)==5,'This large catalogue still contains at least five eligible unseen restaurants'
        seen_ids.update(new_ids);seen_scenes.update(displayed_scenes(page,fresh))
        text_only=text_only or fresh.locator('.rich-restaurant--text-only').count()>0
        expect(page.locator('.wanso-sheet')).not_to_be_visible()
        expect(page.locator('.chat-refresh-question')).to_be_enabled()
    assert len(seen_ids)==30
    assert text_only,'The bounded photo pool should fall back to text cards instead of recycling photos'
    page.locator('.screen').screenshot(path=str(OUT/f'{lang}-320-many-refreshes.png'))

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for lang in ['zh','vi']:
        for label,action,route in [('footer-choice',footer_choice,'home'),('ordinal-choice',ordinal_choice,'home'),('expensive-platform',expensive_platform,'home'),('tied-platform',tied_platform,'home'),('no-auto-order',no_automatic_order,'recommend'),('persistent-refresh',persistent_refresh,'home'),('text-refresh-old-binding',text_refresh_old_binding,'home'),('many-refreshes',many_refreshes,'home')]:
            name=lang+'-'+label
            if FILTERS and not any(f in name for f in FILTERS):continue
            ctx=browser.new_context(viewport={'width':320,'height':844},reduced_motion='reduce')
            page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            try:
                page.goto(BASE+f'prototypes/wanso/?embed=1&device=1&lang={lang}#{route}',wait_until='networkidle')
                action(page,lang)
                assert not errors,errors
                passed.append(name)
            except Exception as e:
                detail={'case':name,'error':str(e)[:2000]}
                try:
                    detail['kinds']=replies(page).evaluate_all('(a)=>a.map(e=>e.dataset.kind)')
                    detail['messages']=page.locator('.ios-user-message').all_text_contents()
                    detail['last_reply']=replies(page).last.inner_text()[:1500]
                    detail['sheet']=page.locator('.wanso-sheet').inner_text()[:1500]
                    page.screenshot(path=str(OUT/(name+'-failure.png')))
                except Exception:pass
                failed.append(detail)
            finally:ctx.close()
    browser.close()
report={'passed':len(passed),'failed':len(failed),'checks':passed,'failures':failed}
(OUT/'checks.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False,indent=2));raise SystemExit(bool(failed))
