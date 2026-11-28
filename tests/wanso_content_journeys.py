"""Semantic checks through the real Chinese/Vietnamese conversation UI."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'work/wanso-content-journeys';OUT.mkdir(parents=True,exist_ok=True)
BASE=os.getenv('PORTFOLIO_URL','http://127.0.0.1:8765/').rstrip('/')
passed=[];failed=[]
FILTER=os.getenv('WANSO_CASE_FILTER','')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 def case(name,lang,action):
  if FILTER and FILTER not in name:return
  context=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
  page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   page.goto(BASE+f'/prototypes/wanso/?embed=1&device=1&lang={lang}#home',wait_until='networkidle')
   action(page,lang)
   assert not errors,errors
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   passed.append(name)
  except Exception as e:
   failed.append({'case':name,'error':str(e)[:1600]})
   page.screenshot(path=str(OUT/(name+'-failure.png')))
  finally:context.close()
 def replies(page):return page.locator('.ios-chat-reply')
 def start(page,q):
  page.locator('.native-home-query').fill(q);page.locator('.ios-home-search-submit').click()
  expect(replies(page)).to_have_count(1,timeout=15000)
  return replies(page).last
 def send(page,q):
  n=replies(page).count();page.locator('.ios-composer textarea').fill(q);page.locator('.ios-send').click()
  expect(replies(page)).to_have_count(n+1,timeout=15000)
  return replies(page).last
 def cards(reply):return reply.locator('.rich-recommendation')
 def stores(page,reply):return page.evaluate('(ids)=>ids.map(id=>wansoControls.storeFor(id))',cards(reply).evaluate_all('(es)=>es.map(e=>e.dataset.storeId)'))
 bad={
 'beef':['想吃牛肉河粉，预算80000đ，推荐5家店。','Gợi ý 5 quán phở bò, ngân sách 80.000đ.'],
 'milk-tea':['想喝奶茶，不要柠檬茶，预算80000đ。','Muốn uống trà sữa, không trà chanh, ngân sách 80.000đ.'],
 'milk-allergy':['想喝咖啡，牛奶过敏，预算80000đ。','Muốn uống cà phê, dị ứng sữa, ngân sách 80.000đ.'],
 'peanut-allergy':['想吃拌河粉，花生过敏，预算80000đ。','Muốn ăn phở trộn, dị ứng lạc, ngân sách 80.000đ.'],
 'black-coffee':['想喝无糖黑咖啡，不加奶，预算80000đ。','Muốn cà phê đen không đường, không sữa, ngân sách 80.000đ.'],
 'pizza':['想吃披萨，推荐5家店，预算150000đ。','Muốn ăn pizza, gợi ý 5 quán, ngân sách 150.000đ.']}
 for lang in ['zh','vi']:
  for key,qs in bad.items():
   def blocked(page,l,q=qs[0 if lang=='zh' else 1]):
    r=start(page,q);expect(cards(r)).to_have_count(0)
    expect(r.locator('.reply-comparison,.reply-decision')).to_have_count(0)
    assert len(r.inner_text())>60
    expect(page.locator('.chat-next-question')).to_have_count(0)
   case(lang+'-'+key,lang,blocked)
  def recover(page,l):
   start(page,bad['beef'][0 if l=='zh' else 1])
   r=send(page,'那就换成鸡肉河粉，其他条件不变。' if l=='zh' else 'Vậy đổi sang phở gà, giữ các điều kiện khác.')
   expect(r).to_have_attribute('data-kind','discover');assert cards(r).count()>0
   assert all(s['key']=='pho' for s in stores(page,r))
  case(lang+'-explicit-food-change',lang,recover)
  def persons(page,l):
   r=start(page,'两个人每人1份鸡肉河粉，每人预算80000đ，推荐5家。' if l=='zh' else 'Hai người mỗi người 1 phần phở gà, ngân sách mỗi người 80.000đ, gợi ý 5 quán.')
   expect(cards(r)).to_have_count(5)
   expect(cards(r).first.locator('.rich-total-label')).to_contain_text('2')
   assert '160' in r.inner_text()
   r=send(page,'改成五个人每人1份，总预算400000đ，重新找店。' if l=='zh' else 'Đổi thành năm người mỗi người 1 phần, tổng ngân sách 400.000đ, tìm quán khác.')
   assert cards(r).count()>0
   expect(cards(r).first.locator('.rich-total-label')).to_contain_text('5')
  case(lang+'-people-and-budget',lang,persons)
  def limits(page,l):
   r=start(page,'推荐5家鸡肉河粉，预算80000đ，1公里以内，20分钟内送达。' if l=='zh' else 'Gợi ý 5 quán phở gà, ngân sách 80.000đ, trong 1 km và trong 20 phút.')
   selected=stores(page,r);assert selected
   assert all(s['distance']<=1 and s['eta']<=20 for s in selected),selected
   r=send(page,'只看更近的，0.5公里以内。' if l=='zh' else 'Chỉ xem quán gần hơn, trong 0,5 km.')
   assert all(s['distance']<=.5 for s in stores(page,r))
  case(lang+'-hard-delivery-limits',lang,limits)
  def coupon_budget(page,l):
   q='推荐5家鸡肉河粉，预算80000đ，不放香菜。' if l=='zh' else 'Gợi ý 5 quán phở gà, ngân sách 80.000đ, không rau mùi.'
   first=start(page,q);identifier=cards(first).first.get_attribute('data-store-id')
   page.locator('.chat-next-question').click();expect(replies(page)).to_have_count(2,timeout=15000)
   q2='这家店满100000đ减20000đ的优惠券能用吗？' if l=='zh' else 'Quán này dùng mã giảm 20.000đ cho đơn từ 100.000đ được không?'
   r=send(page,q2)
   expect(r).to_have_attribute('data-kind','compare')
   expect(r.locator('.reply-comparison')).to_have_attribute('data-store-id',identifier)
   assert page.evaluate('(q)=>wansoNative.criteria(q).budget',q+'。'+q2)==80000
   assert '20,000đ 的预算' not in r.inner_text()
   assert ('当前仅计入' if l=='zh' else 'Hiện chỉ tính') in r.inner_text()
   page.locator('.screen').screenshot(path=str(OUT/(l+'-same-store-coupon.png')))
  case(lang+'-coupon-keeps-budget',lang,coupon_budget)
  def exact_named_branch(page,l):
   first=start(page,'推荐5家鸡肉河粉，预算80000đ。' if l=='zh' else 'Gợi ý 5 quán phở gà, ngân sách 80.000đ.')
   identifier=cards(first).first.get_attribute('data-store-id')
   name=cards(first).first.locator('.ios-restaurant-name').inner_text()
   send(page,'同样条件换一批餐厅。' if l=='zh' else 'Cùng điều kiện, gợi ý 5 quán khác.')
   assert identifier not in cards(replies(page).last).evaluate_all('(es)=>es.map(e=>e.dataset.storeId)')
   r=send(page,f'比较{name}这家店的两个平台，哪个便宜？' if l=='zh' else f'So sánh hai nền tảng cho {name}, bên nào rẻ hơn?')
   expect(r.locator('.reply-comparison')).to_have_attribute('data-store-id',identifier)
  case(lang+'-exact-named-branch',lang,exact_named_branch)
 browser.close()
report={'passed':len(passed),'checks':passed,'failed':failed}
(OUT/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False,indent=2))
assert not failed,failed
