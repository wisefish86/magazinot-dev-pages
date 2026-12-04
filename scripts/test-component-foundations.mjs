import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const css=fs.readFileSync('magazinot_gen.css','utf8').replace(/@import[^;]+;/g,'');
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1200,height:900},reducedMotion:'reduce'});
  await page.route('**/*',route=>route.abort());
  const frame='.mot-card,.mot-feature-card,.mot-stat-card,.mot-product-card,.mot-testimonial';
  for(const kit of [false,true]){
    await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>
      <main class="mk-ui${kit?' mot-kit':''}">
        <article class="mot-card"><div class="mot-card__icon"></div><p>Card</p></article>
        <article class="mot-feature-card"><div class="mot-feature-card__icon"></div><p>Feature</p></article>
        <article class="mot-stat-card">Stat</article>
        <article class="mot-product-card">Product</article>
        <article class="mot-testimonial">Testimonial</article>
        <div class="mot-field"><input class="mot-input"><textarea class="mot-textarea"></textarea></div>
        <div class="mot-selectbox"><button class="mot-selectbox__button">Select</button><ul class="mot-selectbox__list" hidden></ul></div>
        <button class="mot-icon-btn">Icon</button>
        <button class="mot-btn mot-btn--primary">Action</button>
      </main></body></html>`);
    await page.addStyleTag({content:'*,*::before,*::after{transition:none!important;animation:none!important}'});
    const defaults=await page.locator(frame).evaluateAll(elements=>elements.map(el=>{
      const style=getComputedStyle(el);
      return {border:style.borderTopWidth,radius:style.borderTopLeftRadius,background:style.backgroundColor};
    }));
    for(const [index,value] of defaults.entries()){
      assert.equal(value.border,'1px');assert.equal(value.radius,'16px');
      assert.equal(value.background,index===4?'rgb(250, 246, 242)':'rgb(255, 255, 255)');
    }
    // State tokens must be available on ordinary .mk-ui pages, not just the gallery.
    for(const [state,color] of [['is-error','rgb(168, 79, 79)'],['is-success','rgb(63, 118, 93)']]){
      await page.locator('.mot-field').evaluate((el,state)=>el.classList.add(state),state);
      assert.equal(await page.locator('.mot-input').evaluate(el=>getComputedStyle(el).borderTopColor),color);
      await page.locator('.mot-field').evaluate((el,state)=>el.classList.remove(state),state);
    }
    await page.keyboard.press('Tab');
    for(const [selector,opacity] of [['.mot-input','0.12'],['.mot-textarea','0.12'],['.mot-selectbox__button','0.11']]){
      await page.locator(selector).focus();
      const shadow=await page.locator(selector).evaluate(el=>getComputedStyle(el).boxShadow);
      assert.ok(shadow.includes(opacity)&&shadow.includes('3px'),selector+': wrong focus ring '+shadow);
    }
    await page.locator('.mot-selectbox').evaluate(el=>el.classList.add('is-open'));
    assert.ok((await page.locator('.mot-selectbox__button').evaluate(el=>getComputedStyle(el).boxShadow)).includes('0.08'));

    // A family token must update every participant, including connected control parts.
    await page.locator('.mk-ui').evaluate(root=>{
      const tokens={'--mot-card-border':'2px solid rgb(30,60,90)','--mot-card-radius':'21px',
        '--mot-card-surface':'rgb(240,242,244)','--c-warm-soft':'rgb(246,239,232)',
        '--mot-card-icon-size':'52px','--mot-control-radius':'19px',
        '--mot-field-border':'2px solid rgb(20,40,60)','--mot-field-surface':'rgb(248,249,250)',
        '--mot-field-focus-color':'40,80,120',
        '--mot-focus-outline':'3px solid rgb(150,80,40)'};
      for(const [name,value] of Object.entries(tokens))root.style.setProperty(name,value);
    });
    const themed=await page.locator(frame).evaluateAll(elements=>elements.map(el=>{
      const style=getComputedStyle(el);
      return {border:style.borderTopWidth,color:style.borderTopColor,radius:style.borderTopLeftRadius,background:style.backgroundColor};
    }));
    for(const [index,value] of themed.entries()){
      assert.equal(value.border,'2px');assert.equal(value.color,'rgb(30, 60, 90)');assert.equal(value.radius,'21px');
      assert.equal(value.background,index===4?'rgb(246, 239, 232)':'rgb(240, 242, 244)');
    }
    for(const selector of ['.mot-card__icon','.mot-feature-card__icon']){
      assert.equal(await page.locator(selector).evaluate(el=>getComputedStyle(el).width),'52px');
    }
    assert.ok((await page.locator('.mot-feature-card').evaluate(el=>getComputedStyle(el).gridTemplateColumns)).startsWith('52px'));
    for(const selector of ['.mot-input','.mot-textarea','.mot-selectbox__button']){
      const style=await page.locator(selector).evaluate(el=>{const s=getComputedStyle(el);return [s.borderTopWidth,s.borderTopLeftRadius,s.backgroundColor];});
      assert.deepEqual(style,['2px','19px','rgb(248, 249, 250)']);
    }
    const corners=await page.locator('.mot-selectbox__list').evaluate(el=>{const s=getComputedStyle(el);return [s.borderTopLeftRadius,s.borderBottomLeftRadius];});
    assert.deepEqual(corners,['0px','19px']);
    assert.equal(await page.locator('.mot-selectbox__button').evaluate(el=>getComputedStyle(el).borderBottomLeftRadius),'0px');
    assert.equal(await page.locator('.mot-icon-btn').evaluate(el=>getComputedStyle(el).borderTopLeftRadius),'19px');
    for(const selector of ['.mot-input','.mot-selectbox__button']){
      await page.locator(selector).focus();
      assert.match(await page.locator(selector).evaluate(el=>getComputedStyle(el).boxShadow),/rgba\(40,\s*80,\s*120,/);
    }
    for(const selector of ['.mot-icon-btn','.mot-btn']){
      await page.locator(selector).focus();
      assert.deepEqual(await page.locator(selector).evaluate(el=>{const s=getComputedStyle(el);return [s.outlineWidth,s.outlineColor];}),['3px','rgb(150, 80, 40)']);
    }
  }
  console.log('Shared card/field foundations, focus states and theme overrides verified with and without UI Kit.');

    // Phase 1 boundary: legacy elements must not receive new card/button styling
    // or be initialized as new UI merely because a class/attribute matches.
    const hostFixture=`<article class="mot-card"><p>Card probe</p></article>
      <button class="mot-btn mot-btn--primary" type="button">Action probe</button>
      <div class="mot-accordion"><details><summary>Accordion probe</summary><p>Text</p></details></div>
      <button data-ui-price-download="42" type="button">Price probe</button>`;
    await page.setContent('<!doctype html><html><body><aside id="legacy">'+hostFixture+'</aside><main class="mk-ui" id="new-ui">'+hostFixture+'</main></body></html>');
    const styles=async()=>page.locator('#legacy .mot-card, #legacy .mot-btn').evaluateAll(nodes=>nodes.map(el=>{
      const s=getComputedStyle(el);
      return [s.display,s.borderTopWidth,s.borderTopLeftRadius,s.backgroundColor,s.paddingTop,s.fontSize,s.color];
    }));
    const baseline=await styles();
    await page.addStyleTag({content:css});
    assert.deepEqual(await styles(),baseline,'New card/button CSS leaked into legacy DOM');
    assert.equal(await page.locator('#new-ui .mot-card').evaluate(el=>getComputedStyle(el).borderTopLeftRadius),'16px');
    await page.evaluate(()=>{window.__magazinotUiInitialized=false;window.__priceCalls=[];window.download_price=(el,n)=>window.__priceCalls.push([el.closest('.mk-ui')?.id||'legacy',n]);});
    await page.addScriptTag({content:fs.readFileSync('magazinot_gen.js','utf8')});
    assert.equal(await page.locator('#legacy details').getAttribute('data-ui-accordion-ready'),null);
    assert.equal(await page.locator('#new-ui details').getAttribute('data-ui-accordion-ready'),'1');
    await page.locator('#legacy [data-ui-price-download]').click();
    await page.locator('#new-ui [data-ui-price-download]').click();
    assert.deepEqual(await page.evaluate(()=>window.__priceCalls),[['new-ui',42]]);

    // Archived production CSS is checked in both stylesheet orders. Treat
    // inbound differences as an inventory for the next cascade-cleanup phase.
    // The outbound card/button isolation remains a hard assertion.
    const legacyDir=process.env.MOT_LEGACY_CSS_DIR;
    if(legacyDir){
      const filenames=['mot_main.css','highslide.css','a_main.css','magazinot_custom.css'];
      const legacyStyles=filenames.map(name=>fs.readFileSync(legacyDir+'/'+name,'utf8'));
      const shell='<!doctype html><html><body><aside id="legacy">'+hostFixture+'</aside><main class="mk-ui" id="new-ui">'+hostFixture+'</main></body></html>';
      const snapshot=async selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(el=>{
        const s=getComputedStyle(el);
        return Object.fromEntries(['display','fontFamily','fontSize','fontWeight','lineHeight','color','backgroundColor','borderTopWidth','borderTopLeftRadius','paddingTop','paddingLeft','marginTop','marginBottom'].map(key=>[key,s[key]]));
      }));
      for(const width of [1440,390]){
        await page.setViewportSize({width,height:900});
        await page.setContent(shell);
        await page.addStyleTag({content:css});
        const expected=await snapshot('#new-ui .mot-card, #new-ui .mot-btn, #new-ui summary, #new-ui p');
        for(const newFirst of [true,false]){
          await page.setContent(shell);
          for(const legacy of legacyStyles)await page.addStyleTag({content:legacy});
          const outside=await styles();
          if(newFirst)await page.setContent(shell);
          await page.addStyleTag({content:css});
          if(newFirst)for(const legacy of legacyStyles)await page.addStyleTag({content:legacy});
          assert.deepEqual(await styles(),outside,'Card/button styles leaked outside root with legacy CSS at '+width+'px');
          const actual=await snapshot('#new-ui .mot-card, #new-ui .mot-btn, #new-ui summary, #new-ui p');
          const differences=actual.flatMap((item,i)=>Object.keys(item).filter(key=>item[key]!==expected[i][key]).map(key=>({element:i,property:key,standalone:expected[i][key],withLegacy:item[key]})));
          console.log('Legacy cascade inventory '+JSON.stringify({width,newFirst,differences}));
        }
      }
    }else console.log('MOT_LEGACY_CSS_DIR not set; archived cascade inventory skipped.');

}finally{await browser.close();}
