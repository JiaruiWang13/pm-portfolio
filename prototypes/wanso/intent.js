'use strict';

// Identify the requested action and its object before considering order modifiers.
window.wansoIntent = (() => {
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
  const platform = text => /平台|\bapp\b|nen tang|grab(?:food)?|shopee(?:food)?/.test(text);
  const platformQuestion = text => platform(text) && /哪个|哪家|哪边|推荐|选|换|比较|对比|比价|便宜|划算|优惠|都有|多少钱|分别|各自|比较|\bnao\b|chon|so sanh|re\b|dat|ca hai|uu dai|goi y/.test(text)
    || /(?:这家|这单|刚才那家).{0,10}(?:在哪|从哪|哪里).{0,8}下单|dat o dau/.test(text);
  function fresh(prompt) {
    const text=normalize(prompt);
    const requests=/换(?:一组|组|一批|批|[一二两三四五六七八九十\d]+家|几家|些店)|另外.{0,5}家|其他(?:店|餐厅)|再(?:推荐|找|来).{0,5}家|doi.{0,12}quan|quan khac|quan moi|them \d+ quan|nhom (?:quan )?khac|doi (?:sang )?(?:mot )?nhom/g;
    return [...text.matchAll(requests)].some(match=>!/(?:不要|不用|不需要|不想|别|不)(?:再)?$|(?:khong|dung|chua)(?: can| muon)?\s*$/.test(text.slice(Math.max(0,match.index-24),match.index)));
  }
  function isConfirmSelection(prompt) {
    const text=normalize(prompt);
    if(fresh(text))return false;
    // A question about where/how to order is not consent to open an order.
    const questions=text.replace(/\b(?:khong|dung)(?: can| muon)?\s+(?:doi|chuyen)(?:\s+sang)?\s+(?:app|nen tang)\s+re hon\b/g,'');
    if(/(?:哪个|哪边|哪家|哪里|在哪|从哪).{0,18}(?:平台|下单)|平台.{0,18}(?:哪个|哪边|便宜|划算)|(?:app|nen tang).{0,18}(?:nao|re hon)|dat o dau/.test(questions))return false;
    return text.split(/[，,。.!?？;；\n]/).some(clause=>{
      if(/吗|么|怎么样|怎么|如何|要不要|是否|能不能|可不可以|下单.{0,10}(?:更便宜|划算|价格|费用|优惠|折扣|多少钱|多久|流程|步骤|需要)|\b(?:nao|nen|gi|bao nhieu|bao lau|the nao|duoc khong|co nen|hay)\b|\bco\b.{0,30}\bkhong\b/.test(clause))return false;
      const actions=/(?:就(?:选|要|定)?|确定(?:选择|选|要)?|确认(?:选择|选)?|选择|选|定)(?:第?[一二两三四五六七八九十\d]+家|这家|那家|一家)|(?:帮我|替我)(?:选|定)一家|(?:用|通过|从)\s*(?:grab(?:food)?|shopee(?:food)?)\s*(?:平台)?下单|(?:确认|确定|直接|帮我|我要|现在)?下单(?:吧)?|(?:chon|chot|dat)(?:\s+(?:luon|ngay|giup (?:toi|minh)))?\s+(?:quan (?:nay|do|thu\s*(?:\d+|mot|hai|ba|bon|nam)|so\s*\d+)|mot quan)|(?:chot|dat)\s+(?:don|mon)|dat\s+(?:qua|tren|bang)\s+(?:grab(?:food)?|shopee(?:food)?)/g;
      return [...clause.matchAll(actions)].some(match=>!/(?:不要|不用|不需要|不想|不能|不敢|不|别|先别|暂不|还没|尚未)(?:再|急着|确定|马上|直接)?(?:帮我|替我)?\s*$|(?:khong|dung|chua)(?: can| muon| nen| the)?\s*$/.test(clause.slice(Math.max(0,match.index-24),match.index)));
    });
  }
  function discovery(text, context) {
    const positive=text
      .replace(/(?:不要|不用|不需要|别)(?:再)?(?:推荐|找|换).{0,10}?(?:餐厅|饭店|店铺|店|家)|khong (?:can|muon) (?:goi y|tim|doi) [^,.。;]{0,20}?quan/g,'')
      .replace(/(?:刚才|之前|上面|先前|已经)(?:你)?推荐(?:的)?|(?:你)?推荐的|(?:vua|da|truoc do) goi y/g,'');
    if(fresh(positive))return true;
    if(/(?:推荐|找|看看|想看|看一下|有哪些|有什么|换).{0,35}(?:[一二两三四五六几123456]\s*家|餐厅|饭店|店铺|店)|(?:goi y|tim|de xuat|xem them).{0,35}\bquan\b/.test(positive))return true;
    if(/(?:餐厅|饭店|店铺|店).{0,12}(?:推荐|找|看看).{0,4}(?:几[个家]|[一二两三四五12345]家|一下)|\bquan\b.{0,40}(?:goi y|de xuat) (?:vai|them|giup)/.test(positive))return true;
    const sameOrder=context.focused&&/这家|这单|刚才那家|quan nay|don nay/.test(positive);
    return !context.reference && !sameOrder && context.foodRequest && /想吃|想喝|想要|推荐|找|换成|改吃|改喝|来(?:一|两|份|碗|杯)|吃点|喝点|\bmuon (?!biet|hoi|so sanh|tinh)|cho (?:toi|minh)|goi y|doi sang/.test(positive);
  }
  function classify(prompt,context={}) {
    const text=normalize(prompt),hasObject=Boolean(context.reference||context.focused),hasCandidates=Boolean(context.candidates);
    // Cost, delivery, platform availability and party size may qualify a search.
    if(discovery(text,context))return 'discover';
    if(context.invalidReference)return 'clarify';
    if(isConfirmSelection(text)) {
      const delegatesChoice=/(?:选|定)一家|(?:chon|chot).{0,20}mot quan/.test(text);
      return hasObject||hasCandidates&&delegatesChoice?'decision':'clarify';
    }
    const asksPlatform=platformQuestion(text);
    const count=text.match(/(?:这|上述|以上|前面)([二两三四五六七八九十]|\d+)家|(hai|ba|bon|nam|sau|bay|tam|chin|muoi|\d+) quan (?:nay|tren)/);
    const numbers={二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,hai:2,ba:3,bon:4,nam:5,sau:6,bay:7,tam:8,chin:9,muoi:10};
    const countMatches=count&&(numbers[count[1]||count[2]]||Number(count[1]||count[2]))===context.candidates;
    const plural=countMatches||/这些|这几家|各家|每家|所有(?:店|餐厅)|分别|各自|cac quan|tung quan|moi quan|tat ca/.test(text);
    if(asksPlatform)return (plural||context.multipleReferences)&&hasCandidates?'platforms':hasObject?'compare':'clarify';
    const choose=/(?:帮我|替我)?(?:选|定|决定|就要|就选).{0,14}(?:一家|这家|那家|第|家店)|就这家|选哪个店|chon.{0,30}(?:mot quan|quan nay|quan do|quan thu)|chot/.test(text);
    if(choose)return hasObject||hasCandidates?'decision':'clarify';
    const rank=/哪家(?:店|餐厅)?|这些(?:店)?|这几家|所有(?:店|餐厅)|几家店|quan nao|cac quan|tung quan/.test(text)
      && /便宜|划算|最低|排序|对比|比较|\bre\b|thap nhat|tiet kiem|so sanh/.test(text)
      || /按.{0,8}(?:价格|总价).{0,5}排|xep hang/.test(text);
    if(rank||context.multipleReferences)return hasCandidates?'ranking':'discover';
    const price=/多少钱|价格|费用|怎么(?:算|减)|便宜|划算|优惠券|折扣|优惠|到手|总价|配送|运费|\bgia\b|\bre\b|bao nhieu|chi phi|tong tien|giao hang|uu dai|ma giam/.test(text);
    const quantity=/(?:\d+|一|二|两|三|四|mot|hai|ba|bon)\s*(?:个人|人|份|nguoi\b|phan\b|suat\b)/.test(text);
    const budget=/预算|不超过|ngan sach|khong qua/.test(text);
    const taste=/香菜|辣|糖|冰|清淡|少油|rau mui|ngo ri|\bcay\b|\bot\b|duong|\bda\b|it dau/.test(text);
    if(context.foodChanged&&!context.reference)return 'discover';
    if(price&&!budget)return hasObject?'compare':hasCandidates&&quantity?'refine':'clarify';
    if(quantity||budget)return hasObject?'compare':hasCandidates?'refine':'clarify';
    if(taste)return hasObject?'decision':hasCandidates?'refine':'clarify';
    if(/菜单|点什么|什么菜|菜品|thuc don|mon nao|goi mon/.test(text))return hasObject?'decision':'clarify';
    if(context.reference)return 'decision';
    return 'clarify';
  }
  return {classify,normalize,fresh,isConfirmSelection,platformQuestion:text=>platformQuestion(normalize(text))};
})();
