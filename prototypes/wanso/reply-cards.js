'use strict';

// Follow-up replies use the same settlement engine as the restaurant page.
// They deliberately omit covers: a price question should compare an order,
// rather than repeat the restaurant discovery carousel.
window.wansoReplyCards = (() => {
  const say = (zh, vi) => window.wansoI18n?.chinese ? zh : vi;
  const translated = value => window.wansoI18n?.text?.(String(value || '')) || String(value || '');
  const money = value => new Intl.NumberFormat(window.wansoI18n?.locale || 'vi-VN').format(value) + 'đ';
  function node(tag, className, text) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (text !== undefined) result.textContent = text;
    return result;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', {arrow:'M5 12h14m-5-5 5 5-5 5', share:'M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8', check:'m5 12 4 4L19 6', chevron:'m8 5 7 7-7 7', compare:'M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4'}[name] || 'M5 12h14');
    svg.append(path);
    return svg;
  }
  function button(label, className, action, iconName = 'arrow') {
    const result = node('button', className);
    result.type = 'button';
    result.append(node('span', '', label), icon(iconName));
    result.addEventListener('click', action);
    return result;
  }
  const platformName = (key, offer) => offer.name || (key === 'grab' ? 'GrabFood' : key === 'shopee' ? 'ShopeeFood' : key);
  function offersFor(store, request) {
    return Object.keys(store.platforms || {}).map(key => ({key, offer:window.wansoNative.offerFor(store, key, request)}));
  }
  const rankedOffers = entries => [...entries].sort((a, b) => a.offer.total - b.offer.total);
  function dishLine(store, quantity) {
    return translated(store.dish) + ' · ' + say(`${quantity} 份`, `${quantity} phần`);
  }
  function storeHeader(card, store, quantity, label) {
    const header = node('header', 'reply-card-heading');
    const eyebrow = node('span', 'reply-card-eyebrow', label);
    header.append(eyebrow, node('h3', 'reply-store-name', translated(store.name)), node('p', 'reply-dish', dishLine(store, quantity)));
    card.append(header);
  }
  function platformTile(entry, best, tied) {
    const {key, offer} = entry;
    const tile = node('div', 'reply-platform' + (best ? ' is-best' : ''));
    tile.dataset.platform = key;
    tile.dataset.total = offer.total;
    tile.append(node('span', 'reply-platform-name', platformName(key, offer)), node('strong', 'reply-platform-total', money(offer.total)));
    const badge = node('span', 'reply-platform-note', best && !tied ? say('本单更省', 'Tiết kiệm hơn') : tied ? say('本单同价', 'Cùng tổng tiền') : say('含配送费', 'Đã gồm phí giao'));
    if (best && !tied) badge.prepend(icon('check'));
    tile.append(badge);
    return tile;
  }
  function differenceText(winner, other) {
    const changes = [
      [other.price - winner.price, say('菜品价格', 'Giá món'), false],
      [winner.merchantDiscount - other.merchantDiscount, say('店铺折扣', 'Ưu đãi từ quán'), true],
      [winner.couponDiscount - other.couponDiscount, say('平台券', 'Mã ưu đãi'), true],
      [other.netDeliveryFee - winner.netDeliveryFee, say('实付配送费', 'Phí giao thực trả'), false]
    ].filter(([amount]) => amount !== 0);
    if (!changes.length) return say('菜品、折扣和配送费都相同，可按常用平台选择。', 'Giá món, ưu đãi và phí giao giống nhau. Bạn có thể chọn nền tảng quen dùng.');
    return changes.map(([amount, label, reduction]) => {
      const direction = reduction ? say(amount > 0 ? '多减' : '少减', amount > 0 ? 'giảm thêm' : 'giảm ít hơn') : say(amount > 0 ? '少付' : '多付', amount > 0 ? 'thấp hơn' : 'cao hơn');
      return `${label}${say('', ' ')}${direction} ${money(Math.abs(amount))}`;
    }).join(say('；', '; ')) + say('。', '.');
  }
  function couponDescription(offer) {
    const coupon = offer.couponOptions?.find(item => item.selected);
    if (!coupon) return say('本单没有使用平台券。', 'Đơn này chưa áp dụng mã nền tảng.');
    const benefit = coupon.type === 'rate'
      ? say(`减 ${coupon.rateBps / 100}%，最多 ${money(coupon.cap)}`, `giảm ${coupon.rateBps / 100}%, tối đa ${money(coupon.cap)}`)
      : say(`减 ${money(coupon.amount)}`, `giảm ${money(coupon.amount)}`);
    return `${translated(coupon.name)} · ${say(`店铺折扣后满 ${money(coupon.minSpend)}，${benefit}`, `Tiền món sau giảm của quán từ ${money(coupon.minSpend)}: ${benefit}`)}`;
  }
  function ledger(entries) {
    const details = node('details', 'reply-ledger');
    const summary = node('summary', 'reply-ledger-toggle');
    summary.append(node('span', '', say('展开费用与用券明细', 'Xem chi tiết phí & mã giảm')), icon('chevron'));
    details.append(summary);
    const scroll = node('div', 'reply-ledger-body');
    const table = node('table', 'reply-ledger-table');
    const caption = node('caption', '', say('同一菜品与份数的费用明细', 'Chi phí cho cùng món và số phần'));
    table.append(caption);
    const head = node('thead');
    const headings = node('tr');
    headings.append(node('th', '', say('费用', 'Chi phí')));
    entries.forEach(({key, offer}) => { const th = node('th', '', platformName(key, offer)); th.scope = 'col'; headings.append(th); });
    head.append(headings);
    table.append(head);
    const body = node('tbody');
    [
      ['price', say('菜品小计', 'Tiền món'), false],
      ['merchantDiscount', say('店铺折扣', 'Giảm từ quán'), true],
      ['couponDiscount', say('平台优惠券', 'Mã ưu đãi'), true],
      ['originalFee', say('配送费', 'Phí giao'), false],
      ['deliveryDiscount', say('配送优惠', 'Giảm phí giao'), true],
      ['total', say('实付合计', 'Tổng cộng'), false]
    ].forEach(([key, label, reduction]) => {
      const tr = node('tr', key === 'total' ? 'reply-ledger-total' : '');
      tr.dataset.field = key;
      const th = node('th', '', label); th.scope = 'row'; tr.append(th);
      entries.forEach(({offer}) => {
        const value = offer[key];
        tr.append(node('td', reduction && value ? 'reply-reduction' : '', (reduction && value ? '−' : '') + money(value)));
      });
      body.append(tr);
    });
    table.append(body);
    scroll.append(table);
    const rules = node('div', 'reply-coupon-rules');
    entries.forEach(({key, offer}) => {
      const row = node('p');
      row.append(node('strong', '', platformName(key, offer)), node('span', '', couponDescription(offer)));
      rules.append(row);
    });
    rules.append(node('p', 'reply-qualification', say('每个平台只选一张符合门槛的优惠券；店铺折扣和配送优惠已一并计入。', 'Mỗi nền tảng áp dụng một mã đủ điều kiện; tổng tiền đã gồm ưu đãi từ quán và phí giao.')));
    scroll.append(rules);
    details.append(scroll);
    return details;
  }
  function compare({stores, request, open}) {
    const store = stores[0];
    const entries = offersFor(store, request);
    const [best, other] = rankedOffers(entries);
    const saving = other ? other.offer.total - best.offer.total : 0;
    const card = node('section', 'reply-card reply-comparison');
    card.dataset.storeId = store.id;
    card.dataset.quantity = best.offer.quantity;
    storeHeader(card, store, best.offer.quantity, say('同一家店 · 双平台比价', 'Cùng một quán · So sánh hai nền tảng'));
    const platforms = node('div', 'reply-platforms');
    platforms.append(...entries.map(entry => platformTile(entry, entry.key === best.key, !!other && saving === 0)));
    card.append(platforms);
    if (other) {
      const insight = node('div', 'reply-price-insight');
      const title = saving ? say(`${platformName(best.key, best.offer)} 少付 ${money(saving)}`, `${platformName(best.key, best.offer)} tiết kiệm ${money(saving)}`) : say('双平台最终实付相同', 'Cùng tổng tiền sau ưu đãi');
      insight.append(node('strong', '', title), node('p', '', differenceText(best.offer, other.offer)));
      card.append(insight);
    }
    card.append(ledger(entries));
    const actions = node('div', 'reply-card-actions');
    actions.append(button(say('查看店铺', 'Xem quán'), 'reply-secondary', () => open('catalogStore', {id:store.id, request, section:'.native-store-platforms'})), button(say('查看费用', 'Xem đơn'), 'reply-primary', () => open('catalogOrder', {id:store.id, platform:best.key, request})));
    card.append(actions);
    return card;
  }
  function tasteNotes(request) {
    const text = String(request || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
    // Resolve each preference independently, in conversation order. Longer
    // overlapping phrases win: “不要香菜” must not become “要香菜”.
    const groups = [
      [
        [/不放香菜|不要香菜|不加香菜|不吃香菜|去掉香菜|去香菜|免香菜|香菜(?:不要|别|不)(?:放|加|要)|khong (?:an |them |cho )?(?:rau mui|ngo ri|ngo)\b/g, ['不放香菜', 'Không rau mùi']],
        [/可以(?:放|加|吃)香菜|允许香菜|香菜(?:可以|照常|正常)|(?:正常|照常)(?:放|加)香菜|要香菜|加香菜|放香菜|吃香菜|(?:co|them|cho|an) (?:rau mui|ngo ri|ngo)\b|(?:rau mui|ngo ri) (?:binh thuong|nhu cu)\b/g, ['可以放香菜', 'Có rau mùi']]
      ],
      [
        [/不辣|无辣|免辣|不要辣(?:椒)?|不放辣(?:椒)?|不加辣(?:椒)?|不吃辣(?:椒)?|辣椒(?:不要|别|不)(?:放|加)|khong (?:cay|ot)|khong (?:them|cho|an) ot/g, ['不辣', 'Không cay']],
        [/少辣|微辣|少(?:放|加)辣(?:椒)?|(?:it|bot|giam) (?:cay|ot)/g, ['少辣', 'Ít cay']],
        [/正常辣|普通辣|辣度正常|照常辣|(?:do )?cay (?:binh thuong|nhu cu)/g, ['正常辣', 'Cay bình thường']]
      ],
      [
        [/无糖|零糖|0\s*%?\s*糖|不加糖|不放糖|不要糖|免糖|khong (?:them |cho )?duong|(?:0\s*%|zero)\s*duong/g, ['无糖', 'Không đường']],
        [/少糖|低糖|少(?:放|加)糖|(?:it|bot|giam) duong/g, ['少糖', 'Ít đường']],
        [/全糖|100\s*%\s*糖|(?:100\s*%|du|nguyen)\s*duong/g, ['全糖', '100% đường']],
        [/正常糖|标准糖|正常甜(?:度)?|糖(?:量|度)正常|duong (?:binh thuong|nhu cu)|(?:do )?ngot binh thuong/g, ['正常糖', 'Đường bình thường']]
      ],
      [
        [/去冰|无冰|免冰|不加冰|不放冰|不要冰|khong (?:them |cho )?da|bo da/g, ['去冰', 'Không đá']],
        [/少冰|微冰|少(?:放|加)冰|(?:it|bot|giam) da/g, ['少冰', 'Ít đá']],
        [/正常冰|标准冰|正常(?:加|放)冰|冰(?:量)?正常|照常(?:加|放)冰|da (?:binh thuong|nhu cu)/g, ['正常冰', 'Đá bình thường']]
      ]
    ];
    return groups.flatMap(rules => {
      const matches = rules.flatMap(([pattern, label]) => [...text.matchAll(pattern)].map(match => ({end:match.index + match[0].length, length:match[0].length, label})));
      matches.sort((a, b) => b.end - a.end || b.length - a.length);
      return matches.length ? [say(...matches[0].label)] : [];
    });
  }
  function decision({stores, request, open}) {
    const store = stores[0];
    const [best, other] = rankedOffers(offersFor(store, request));
    const card = node('section', 'reply-card reply-decision');
    card.dataset.storeId = store.id;
    card.dataset.quantity = best.offer.quantity;
    storeHeader(card, store, best.offer.quantity, say('收好这份选餐方案', 'Lựa chọn cho bữa ăn này'));
    if (store.tags?.length) {
      const tags = node('div', 'reply-decision-tags');
      store.tags.slice(0, 3).forEach(tag => tags.append(node('span', '', translated(tag))));
      card.append(tags);
    }
    const notes = tasteNotes(request);
    if (notes.length) {
      const note = node('div', 'reply-taste-note');
      note.append(node('strong', '', say('口味要求', 'Khẩu vị đã chọn')), node('span', '', notes.join(' · ')));
      card.append(note);
    }
    const chosen = node('div', 'reply-chosen-offer reply-platform');
    chosen.dataset.platform = best.key;
    chosen.dataset.total = best.offer.total;
    const label = node('div', 'reply-chosen-label');
    label.append(node('span', 'reply-platform-name', platformName(best.key, best.offer)), node('small', '', other?.offer.total === best.offer.total ? say('双平台同价 · 含配送', 'Hai nền tảng cùng giá · Gồm phí giao') : say('已计入优惠与配送费', 'Đã tính ưu đãi & phí giao')));
    chosen.append(label, node('strong', 'reply-platform-total', money(best.offer.total)));
    card.append(chosen);
    const actions = node('div', 'reply-card-actions reply-decision-actions');
    actions.append(button(say('查看菜单', 'Xem thực đơn'), 'reply-primary', () => open('catalogStore', {id:store.id, request, section:'.native-store-menu'})), button(say('分享', 'Chia sẻ'), 'reply-secondary', () => open('catalogShare', {id:store.id, request}), 'share'));
    card.append(actions);
    return card;
  }
  function ranking({stores, request, open, byPlatform = false}) {
    const rows = stores.map(store => ({store, entries:offersFor(store, request)})).map(row => ({...row, best:rankedOffers(row.entries)[0]}));
    const sorted = (byPlatform ? rows : rows.sort((a, b) => a.best.offer.total - b.best.offer.total)).slice(0, 5);
    const card = node('section', 'reply-card ' + (byPlatform ? 'reply-multi-platform' : 'reply-ranking'));
    card.dataset.quantity = sorted[0].best.offer.quantity;
    const heading = node('header', 'reply-card-heading');
    heading.append(node('span', 'reply-card-eyebrow', byPlatform ? say('同店双平台 · 逐家核算', 'Hai nền tảng · So từng quán') : say('换一种方式挑选', 'Chọn theo tổng tiền')), node('h3', 'reply-store-name', byPlatform ? say('这几家分别在哪个平台更省', 'Mỗi quán nên đặt ở nền tảng nào?') : say('这几家，实付从低到高', 'Tổng tiền từ thấp đến cao')), node('p', 'reply-dish', say(`每家 ${sorted[0].best.offer.quantity} 份 · 包含配送与适用优惠`, `${sorted[0].best.offer.quantity} phần mỗi quán · Đã gồm phí giao & ưu đãi`)));
    card.append(heading);
    const list = node(byPlatform ? 'ul' : 'ol', 'reply-ranking-list');
    sorted.forEach(({store, entries, best}, index) => {
      const row = node('li', 'reply-ranking-row' + (byPlatform ? ' reply-platform-row' : ''));
      const ordered = rankedOffers(entries);
      const saving = ordered[1] ? ordered[1].offer.total - best.offer.total : 0;
      const tied = ordered.length > 1 && saving === 0;
      row.dataset.storeId = store.id;
      row.dataset.total = best.offer.total;
      const number = node('span', 'reply-rank', byPlatform ? undefined : String(index + 1));
      if (byPlatform) {
        number.append(icon('compare'));
        row.dataset.bestPlatform = tied ? 'tie' : best.key;
        row.dataset.saving = saving;
      }
      number.setAttribute('aria-hidden', 'true');
      const content = node('div', 'reply-ranking-content');
      const detail = button(translated(store.name), 'reply-ranking-detail', () => open('catalogStore', {id:store.id, request, section:'.native-store-platforms'}), 'chevron');
      detail.setAttribute('aria-label', say('查看店铺：', 'Xem quán: ') + translated(store.name));
      content.append(detail, node('p', 'reply-ranking-dish', translated(store.dish)));
      const prices = node('div', 'reply-ranking-prices');
      entries.forEach(({key, offer}) => {
        const price = node('div', 'reply-platform' + (byPlatform && tied ? ' is-tied' : key === best.key ? ' is-best' : ''));
        price.dataset.platform = key;
        price.dataset.total = offer.total;
        price.append(node('span', 'reply-platform-name', platformName(key, offer)), node('strong', 'reply-platform-total', money(offer.total)));
        prices.append(price);
      });
      content.append(prices);
      if (byPlatform) {
        const result = node('p', 'reply-platform-result');
        const conclusion = ordered.length < 2
          ? say(`目前仅有 ${platformName(best.key, best.offer)} 的报价`, `Hiện chỉ có giá từ ${platformName(best.key, best.offer)}`)
          : tied ? say('双平台实付相同', 'Hai nền tảng cùng tổng tiền')
            : say(`${platformName(best.key, best.offer)} 少付 ${money(saving)}`, `${platformName(best.key, best.offer)} tiết kiệm ${money(saving)}`);
        result.append(icon(tied ? 'compare' : 'check'), node('span', '', conclusion));
        content.append(result);
      }
      row.append(number, content);
      list.append(row);
    });
    card.append(list);
    return card;
  }
  function render({kind, stores = [], request = '', open = () => {}} = {}) {
    const usable = stores.filter(store => store && Object.keys(store.platforms || {}).length);
    if (!usable.length) return node('p', 'reply-empty', say('暂时没有可比较的店铺，可以调整条件再试。', 'Chưa có quán phù hợp để so sánh. Bạn có thể đổi điều kiện.'));
    return ({compare, decision, ranking, platforms:args => ranking({...args, byPlatform:true})}[kind] || compare)({stores:usable, request, open});
  }
  return {render, tasteNotes};
})();
