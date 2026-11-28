"""Real Wanso input journeys: distinguish finding restaurants from comparing platforms.

Uses only the homepage input and conversation composer, in Chinese/Vietnamese.
Each case has an isolated browser context. A failed case is reported together
with the rest, so intent regressions do not hide behind the first wrong reply.
"""
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = os.getenv('PORTFOLIO_URL', 'http://127.0.0.1:8765/').rstrip('/') + '/'
OUT = ROOT / 'work/wanso-intent-journeys'
OUT.mkdir(parents=True, exist_ok=True)
passed, failed = [], []
CASE_FILTERS = [value for value in os.getenv('WANSO_CASE_FILTER', '').split(',') if value]


def replies(page):
    return page.locator('.rich-chat .ios-chat-reply')


def ids(reply, selector='.rich-recommendation'):
    return reply.locator(selector).evaluate_all('(items)=>items.map(item=>item.dataset.storeId)')


def catalog(page, identifiers):
    return page.evaluate('(ids)=>ids.map(id=>window.wansoControls.storeFor(id))', identifiers)


def submit_home(page, prompt):
    page.locator('.native-home-query').fill(prompt)
    page.locator('.ios-home-search-submit').click()
    expect(replies(page).first).to_be_visible(timeout=15000)
    expect(page.locator('.rich-processing')).to_have_count(0, timeout=15000)
    return replies(page).first


def submit(page, prompt):
    count = replies(page).count()
    page.locator('.ios-composer textarea').fill(prompt)
    page.locator('.ios-composer .ios-send').click()
    expect(replies(page)).to_have_count(count + 1, timeout=15000)
    expect(page.locator('.rich-processing')).to_have_count(0)
    expect(page.locator('.ios-user-message').last).to_have_text(prompt)
    return replies(page).last


def verify_and_close_order(page, identifier, quantity):
    order = page.locator('.wanso-sheet[data-sheet="order"]')
    expect(order).to_be_visible(timeout=5000)
    expect(order).to_have_attribute('data-store-id', identifier)
    expect(order).to_have_attribute('data-quantity', str(quantity))
    messages = page.locator('.ios-user-message').all_text_contents()
    order.locator('.sheet-close').click()
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    assert page.locator('.ios-user-message').all_text_contents() == messages, 'Closing Order must preserve the conversation'
    expect(page.locator('.ios-composer textarea')).to_be_visible()


def only_real_turn(page, prompt):
    expect(page.locator('.ios-user-message')).to_have_count(1)
    expect(page.locator('.ios-user-message')).to_have_text(prompt)
    expect(replies(page)).to_have_count(1)


def expect_discovery(reply):
    expect(reply).to_have_attribute('data-kind', 'discover')
    expect(reply.locator('.reply-comparison,.reply-decision,.reply-ranking')).to_have_count(0)


def expect_clarification(reply):
    expect(reply).to_have_attribute('data-kind', 'clarify')
    expect(reply.locator('.reply-comparison,.reply-decision,.reply-ranking,.rich-recommendation')).to_have_count(0)
    assert len(reply.inner_text().strip()) > 12, 'Clarification must ask for a usable comparison object'


HOME_PROMPTS = {
    'zh': '推荐5家鸡肉河粉，两份，含配送总预算150000đ，希望有优惠，GrabFood和ShopeeFood都有。',
    'vi': 'Gợi ý 5 quán phở gà cho 2 phần, tổng ngân sách 150.000đ gồm giao hàng, có ưu đãi và có trên cả GrabFood lẫn ShopeeFood.'
}
FIND_PROMPTS = {
    'zh': [
        '帮我找5家鸡肉河粉，含配送不超过80000đ。',
        '推荐5家有优惠券的鸡肉河粉，预算80000đ。',
        '找5家适合两份鸡肉河粉的店，总预算150000đ。',
        '找5家鸡肉河粉店，GrabFood和ShopeeFood两个平台都有，预算80000đ。',
    ],
    'vi': [
        'Tìm 5 quán phở gà, cả phí giao hàng không quá 80.000đ.',
        'Gợi ý 5 quán phở gà có mã giảm giá, ngân sách 80.000đ.',
        'Tìm 5 quán phở gà cho 2 phần, tổng ngân sách 150.000đ.',
        'Tìm 5 quán phở gà có trên cả GrabFood và ShopeeFood, ngân sách 80.000đ.',
    ],
}


def real_search(page, lang):
    prompt = HOME_PROMPTS[lang]
    reply = submit_home(page, prompt)
    only_real_turn(page, prompt)
    expect_discovery(reply)
    expect(reply.locator('.rich-recommendation')).to_have_count(5)
    for card in reply.locator('.rich-recommendation').all():
        expect(card.locator('.rich-offer')).to_have_count(2)
        expect(card.locator('.rich-total-label')).to_contain_text('2')


def find_with_qualifier(page, lang, prompt):
    # The explicit #recommend sample may have three turns. A real follow-up
    # still needs to follow the user's intent instead of one matched price word.
    expect(replies(page)).to_have_count(3)
    reply = submit(page, prompt)
    expect_discovery(reply)
    assert ids(reply), 'Finding restaurants must return eligible candidates in this fresh fixture'
    assert all(store['key'] == 'pho' for store in catalog(page, ids(reply)))


def no_object(page, lang):
    prompt = ('帮我比较GrabFood和ShopeeFood，哪个平台更便宜？' if lang == 'zh'
              else 'So sánh GrabFood và ShopeeFood, nền tảng nào rẻ hơn?')
    reply = submit_home(page, prompt)
    only_real_turn(page, prompt)
    expect_clarification(reply)


def unselected_candidates(page, lang):
    prompt = ('推荐5家鸡肉河粉，预算80000đ。' if lang == 'zh'
              else 'Gợi ý 5 quán phở gà, ngân sách 80.000đ.')
    first = submit_home(page, prompt)
    only_real_turn(page, prompt)
    expect_discovery(first)
    original = ids(first)
    reply = submit(page, '这两个平台哪个更便宜？' if lang == 'zh' else 'Hai nền tảng này bên nào rẻ hơn?')
    expect_clarification(reply)
    choices = reply.locator('.reply-context-choice').filter(has_text=re.compile(r'^\d+\.\s'))
    expect(choices).to_have_count(len(original))
    choices.nth(1).click()
    expect(replies(page)).to_have_count(3, timeout=15000)
    expect(page.locator('.ios-user-message')).to_have_count(3)
    chosen = replies(page).last
    expect(chosen).to_have_attribute('data-kind', 'compare')
    expect(chosen.locator('.reply-comparison')).to_have_attribute('data-store-id', original[1])


def selected_comparison_and_notes(page, lang):
    expect(replies(page)).to_have_count(3)
    first_ids = ids(replies(page).first)
    selected = submit(page, '选第2家。' if lang == 'zh' else 'Chọn quán thứ hai.')
    expect(selected).to_have_attribute('data-kind', 'decision')
    expect(selected.locator('.reply-decision')).to_have_attribute('data-store-id', first_ids[1])
    verify_and_close_order(page, first_ids[1], 1)
    comparison = submit(page, '比较这家两个平台两份的到手价。' if lang == 'zh'
                        else 'So sánh hai nền tảng của quán này cho 2 phần.')
    expect(comparison).to_have_attribute('data-kind', 'compare')
    expect(comparison.locator('.reply-comparison')).to_have_attribute('data-store-id', first_ids[1])
    expect(comparison.locator('.reply-comparison')).to_have_attribute('data-quantity', '2')
    expect(comparison.locator('.reply-platform')).to_have_count(2)
    note = submit(page, '少辣，香菜不要放。' if lang == 'zh' else 'Ít cay, không rau mùi nhé.')
    expect(note).to_have_attribute('data-kind', 'decision')
    expect(note.locator('.reply-decision')).to_have_attribute('data-store-id', first_ids[1])
    expect(note.locator('.reply-decision')).to_have_attribute('data-quantity', '2')
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    expect(note.locator('img,.rich-recommendation,.reply-comparison')).to_have_count(0)
    text = note.inner_text().lower()
    assert ('少辣' in text and '香菜' in text) if lang == 'zh' else ('ít cay' in text and 'rau mùi' in text)


def ranking_and_choice(page, lang):
    expect(replies(page)).to_have_count(3)
    original = set(ids(replies(page).first))
    ranked = submit(page, '这些餐厅哪家最便宜？' if lang == 'zh' else 'Trong các quán này, quán nào rẻ nhất?')
    expect(ranked).to_have_attribute('data-kind', 'ranking')
    ranked_ids = ids(ranked, '.reply-ranking-row')
    assert set(ranked_ids) == original, 'Restaurant ranking must preserve its comparison set'
    totals = ranked.locator('.reply-ranking-row').evaluate_all('(items)=>items.map(item=>Number(item.dataset.total))')
    assert totals == sorted(totals)
    selected = submit(page, '帮我选一家最合适的。' if lang == 'zh' else 'Chọn giúp mình một quán phù hợp nhất.')
    expect(selected).to_have_attribute('data-kind', 'decision')
    assert selected.locator('.reply-decision').get_attribute('data-store-id') in original
    verify_and_close_order(page, selected.locator('.reply-decision').get_attribute('data-store-id'), 1)
    expect(selected.locator('img,.rich-chat-rail')).to_have_count(0)


def refind_budget(page, lang):
    prompt = ('预算改成50000đ，请重新找5家含配送不超过预算的鸡肉河粉店。' if lang == 'zh'
              else 'Đổi ngân sách thành 50.000đ, tìm lại 5 quán phở gà không vượt ngân sách gồm phí giao hàng.')
    reply = submit(page, prompt)
    expect_discovery(reply)
    assert ids(reply), 'The fixture contains eligible restaurants under 50,000đ'
    values = page.evaluate('(ids)=>ids.map(id=>Math.min(...["grab","shopee"].map(key=>window.wansoOffers.summary(window.wansoControls.storeFor(id),key,1).total)))', ids(reply))
    assert all(value <= 50000 for value in values), values


def refind_food(page, lang):
    prompt = ('不想吃河粉了，改成素食，重新找5家，预算80000đ含配送。' if lang == 'zh'
              else 'Không muốn ăn phở nữa, đổi sang món chay, tìm lại 5 quán, ngân sách 80.000đ gồm giao hàng.')
    reply = submit(page, prompt)
    expect_discovery(reply)
    assert ids(reply)
    assert all(store['vegetarian'] for store in catalog(page, ids(reply)))


def refine_unselected(page, lang):
    prompt = ('推荐5家鸡肉河粉，预算80000đ。' if lang == 'zh'
              else 'Gợi ý 5 quán phở gà, ngân sách 80.000đ.')
    first = submit_home(page, prompt)
    only_real_turn(page, prompt)
    original = ids(first)
    note = submit(page, '少辣，不放香菜。' if lang == 'zh' else 'Ít cay, không rau mùi nhé.')
    expect(note).to_have_attribute('data-kind', 'refine')
    expect(note.locator('img,.rich-recommendation,.reply-decision')).to_have_count(0)
    quantity = submit(page, '改成两份，总预算150000đ。' if lang == 'zh'
                      else 'Đổi thành 2 phần, tổng ngân sách 150.000đ.')
    expect(quantity).to_have_attribute('data-kind', 'refine')
    expect(quantity.locator('img,.rich-recommendation,.reply-comparison')).to_have_count(0)
    assert ids(first) == original
    selected = submit(page, '选第2家。' if lang == 'zh' else 'Chọn quán thứ hai.')
    expect(selected).to_have_attribute('data-kind', 'decision')
    expect(selected.locator('.reply-decision')).to_have_attribute('data-store-id', original[1])
    expect(selected.locator('.reply-decision')).to_have_attribute('data-quantity', '2')
    verify_and_close_order(page, original[1], 2)
    text = selected.inner_text().lower()
    assert ('少辣' in text and '香菜' in text) if lang == 'zh' else ('ít cay' in text and 'rau mùi' in text)


def compare_all_platforms(page, lang):
    prompt = ('推荐5家鸡肉河粉，预算80000đ。' if lang == 'zh'
              else 'Gợi ý 5 quán phở gà, ngân sách 80.000đ.')
    first = submit_home(page, prompt)
    only_real_turn(page, prompt)
    original = ids(first)
    comparison = submit(page, '把这些店在GrabFood和ShopeeFood两个平台的两份费用分别算清楚，总预算150000đ。' if lang == 'zh'
                        else 'So sánh GrabFood và ShopeeFood cho từng quán trong danh sách, tính 2 phần, tổng ngân sách 150.000đ.')
    expect(comparison).to_have_attribute('data-kind', 'platforms')
    expect(comparison.locator('.reply-multi-platform')).to_have_count(1)
    expect(comparison.locator('.reply-ranking,img,.rich-recommendation')).to_have_count(0)
    rows = comparison.locator('.reply-platform-row')
    assert ids(comparison, '.reply-platform-row') == original, 'Per-restaurant platform comparison must preserve restaurant order'
    expect(comparison.locator('.reply-multi-platform')).to_have_attribute('data-quantity', '2')
    for row, identifier in zip(rows.all(), original):
        actual = row.locator('.reply-platform').evaluate_all('(items)=>Object.fromEntries(items.map(item=>[item.dataset.platform,Number(item.dataset.total)]))')
        expected = page.evaluate('(id)=>Object.fromEntries(["grab","shopee"].map(key=>[key,window.wansoOffers.summary(window.wansoControls.storeFor(id),key,2).total]))', identifier)
        assert actual == expected, (identifier, actual, expected)
        assert int(row.get_attribute('data-saving')) == abs(expected['grab'] - expected['shopee'])


def quantity_without_context(page, lang):
    prompt = '两份。' if lang == 'zh' else '2 phần.'
    reply = submit_home(page, prompt)
    only_real_turn(page, prompt)
    expect_clarification(reply)


def old_choice_after_ranking(page, lang):
    prompt = ('推荐附近5家鸡肉河粉，优先送得快，预算80000đ。' if lang == 'zh'
              else 'Gợi ý 5 quán phở gà gần đây, ưu tiên giao nhanh, ngân sách 80.000đ.')
    first = submit_home(page, prompt)
    only_real_turn(page, prompt)
    original = ids(first)
    submit(page, '这两个平台哪个更便宜？' if lang == 'zh' else 'Hai nền tảng bên nào rẻ hơn?')
    clarification = replies(page).nth(1)
    expect_clarification(clarification)
    old_button = clarification.locator('.reply-context-choice').filter(has_text=re.compile(r'^2\.\s'))
    visible_name = old_button.inner_text().split('. ', 1)[1]
    ranked = submit(page, '这些店哪家最便宜？' if lang == 'zh' else 'Trong các quán này, quán nào rẻ nhất?')
    ranked_ids = ids(ranked, '.reply-ranking-row')
    assert set(ranked_ids) == set(original)
    assert ranked_ids[1] != original[1], 'This fixture must move the second restaurant to expose stale-ordinal callbacks'
    old_button.click()
    expect(replies(page)).to_have_count(4, timeout=15000)
    expect(page.locator('.ios-user-message')).to_have_count(4)
    chosen = replies(page).last
    expect(chosen).to_have_attribute('data-kind', 'compare')
    expect(chosen.locator('.reply-comparison')).to_have_attribute('data-store-id', original[1])
    expect(chosen.locator('.reply-store-name')).to_have_text(visible_name)
    expect(page.locator('.ios-user-message').last).to_contain_text(visible_name)


def two_ordinal_restaurants(page, lang):
    expect(replies(page)).to_have_count(3)
    original = ids(replies(page).first)
    result = submit(page, '第一、第二家哪个更便宜？' if lang == 'zh'
                    else 'Quán thứ nhất và thứ hai, quán nào rẻ hơn?')
    expect(result).to_have_attribute('data-kind', 'ranking')
    expect(result.locator('.reply-ranking-row')).to_have_count(2)
    assert set(ids(result, '.reply-ranking-row')) == set(original[:2])
    expect(result.locator('img,.reply-comparison,.reply-multi-platform')).to_have_count(0)


def all_five_platforms(page, lang):
    expect(replies(page)).to_have_count(3)
    original = ids(replies(page).first)
    result = submit(page, '这五家店在哪个平台更便宜？' if lang == 'zh'
                    else 'Năm quán này trên nền tảng nào rẻ hơn?')
    expect(result).to_have_attribute('data-kind', 'platforms')
    expect(result.locator('.reply-platform-row')).to_have_count(5)
    assert ids(result, '.reply-platform-row') == original
    expect(result.locator('.reply-platform')).to_have_count(10)
    expect(result.locator('img,.reply-ranking')).to_have_count(0)


def object_first_discovery(page, lang):
    expect(replies(page)).to_have_count(3)
    result = submit(page, '两平台都有的店推荐几个。' if lang == 'zh'
                    else 'Những quán có trên cả hai nền tảng, gợi ý cho mình vài quán.')
    expect_discovery(result)
    expect(result.locator('.rich-recommendation')).to_have_count(5)
    for card in result.locator('.rich-recommendation').all():
        expect(card.locator('.rich-offer')).to_have_count(2)


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)

    def case(name, lang, route, action):
        if CASE_FILTERS and not any(value in name for value in CASE_FILTERS):
            return
        context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        try:
            page.goto(BASE + f'prototypes/wanso/?embed=1&device=1&lang={lang}#{route}', wait_until='networkidle')
            action(page, lang)
            assert not errors, errors
            passed.append(name)
        except Exception as error:
            details = {'case': name, 'error': str(error)[:1800]}
            try:
                details['kinds'] = replies(page).evaluate_all('(items)=>items.map(item=>item.dataset.kind)')
                details['user_messages'] = page.locator('.ios-user-message').all_text_contents()
                page.locator('.screen').screenshot(path=str(OUT / (name + '.png')))
            except Exception:
                pass
            failed.append(details)
        finally:
            context.close()

    for lang in ['zh', 'vi']:
        case(f'{lang}-real-search-one-turn', lang, 'home', real_search)
        case(f'{lang}-compare-without-object', lang, 'home', no_object)
        case(f'{lang}-candidate-list-not-a-selection', lang, 'home', unselected_candidates)
        for index, prompt in enumerate(FIND_PROMPTS[lang]):
            case(f'{lang}-find-qualifier-{index + 1}', lang, 'recommend', lambda page, language, value=prompt: find_with_qualifier(page, language, value))
        case(f'{lang}-selected-compare-note', lang, 'recommend', selected_comparison_and_notes)
        case(f'{lang}-ranking-decision', lang, 'recommend', ranking_and_choice)
        case(f'{lang}-refind-budget', lang, 'recommend', refind_budget)
        case(f'{lang}-refind-food', lang, 'recommend', refind_food)
        case(f'{lang}-refine-unselected', lang, 'home', refine_unselected)
        case(f'{lang}-compare-each-platform', lang, 'home', compare_all_platforms)
        case(f'{lang}-quantity-without-context', lang, 'home', quantity_without_context)
        case(f'{lang}-edge-old-choice-after-ranking', lang, 'home', old_choice_after_ranking)
        case(f'{lang}-edge-two-ordinal-restaurants', lang, 'recommend', two_ordinal_restaurants)
        case(f'{lang}-edge-all-five-platforms', lang, 'recommend', all_five_platforms)
        case(f'{lang}-edge-object-first-discovery', lang, 'recommend', object_first_discovery)
    browser.close()

report = {'passed': len(passed), 'failed': len(failed), 'checks': passed, 'failures': failed}
(OUT / 'checks.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
print(json.dumps(report, ensure_ascii=False, indent=2))
raise SystemExit(1 if failed else 0)
