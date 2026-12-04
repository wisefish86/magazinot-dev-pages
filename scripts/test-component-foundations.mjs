import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const css=fs.readFileSync('magazinot_gen.css','utf8').replace(/@import[^;]+;/g,'');
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1200,height:900},reducedMotion:'reduce'});
  await page.route('**/*',route=>route.abort());
  // Test actual UI Kit markup (not a duplicate media demo), plus semantic
  // cursor states. CSS must not give an outside plain button the new cursor.
  const kitSource=fs.readFileSync('pages/ui-kit.html','utf8').split('<!-- AUTO:MAGAZINOT_UI_JS -->')[0];
  const kitDemo=kitSource.match(/<h3>Обрезка и вписывание изображений<\/h3>[\s\S]*?<\/section>/)?.[0];
  assert.ok(kitDemo,'Media comparison missing in UI Kit');
  const cursorFixture='<button id="outside">Outside</button><main class="mk-ui"><button id="active" class="mot-btn"><span>Action</span></button><button id="disabled" class="mot-btn" disabled>Disabled</button><a id="link" href="#test">Link</a><a id="unavailable" class="mot-media-card--coming-soon" href="#test" aria-disabled="true">Unavailable</a><details><summary id="summary">More</summary></details><label class="mot-choice" id="choice"><input type="checkbox">Choice</label><input id="text" type="text"><select id="select"><option>One</option></select><button id="step" data-step>Step</button><img id="zoom" class="mot-docpage__zoomable" role="button" alt="Zoom"><div id="static" class="mot-card">Static</div><section>'+kitDemo+'</main>';
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.setContent('<!doctype html><html><body>'+cursorFixture+'</body></html>');
    const outside=await page.locator('#outside').evaluate(el=>getComputedStyle(el).cursor);
    await page.addStyleTag({content:css});
    const cursors={'#active':'pointer','#active span':'pointer','#disabled':'not-allowed','#link':'pointer','#unavailable':'not-allowed','#summary':'pointer','#choice':'pointer','#choice input':'pointer','#text':'text','#select':'pointer','#step':'pointer','#zoom':'zoom-in'};
    for(const [selector,expected] of Object.entries(cursors)){
      assert.equal(await page.locator(selector).evaluate(el=>getComputedStyle(el).cursor),expected,selector+' cursor at '+width);
    }
    assert.equal(await page.locator('#disabled').evaluate(el=>getComputedStyle(el).pointerEvents),'auto');
    assert.equal(await page.locator('#outside').evaluate(el=>getComputedStyle(el).cursor),outside);
    assert.notEqual(await page.locator('#static').evaluate(el=>getComputedStyle(el).cursor),'pointer');
    const media=await page.locator('.mot-media-frame').evaluateAll(nodes=>nodes.map(el=>({
      width:el.clientWidth,height:el.clientHeight,fit:getComputedStyle(el.querySelector('img')).objectFit
    })));
    assert.equal(media.length,2);
    assert.ok(media[0].height>0 && Math.abs(media[0].width-media[0].height)<=1);
    assert.ok(Math.abs(media[0].height-media[1].height)<=1 && Math.abs(media[0].width-media[1].width)<=1);
    assert.deepEqual(media.map(m=>m.fit),['contain','cover']);
  }
  // Inspect the exact gallery blocks reported by the user, including nested
  // icon/label hit targets, with the archived CMS styles before and after new CSS.
  const cursorSections=['Файлы / downloads','Search / filters','Product / commerce summary'].map(heading=>{
    const start=kitSource.indexOf('<h2>'+heading+'</h2>');
    assert.ok(start>=0,'Missing UI Kit section '+heading);
    const end=kitSource.indexOf('</section>',start);
    assert.ok(end>start);
    return '<section>'+kitSource.slice(start,end+10);
  }).join('');
  const archived=process.env.MOT_LEGACY_CSS_DIR;
  const legacyStyles=archived?['mot_main.css','highslide.css','a_main.css','magazinot_custom.css'].map(name=>fs.readFileSync(archived+'/'+name,'utf8')):[];
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    for(const legacyFirst of [true,false]){
      await page.setContent('<!doctype html><html><body><main class="mk-ui mot-kit">'+cursorSections+'</main></body></html>');
      if(legacyFirst)for(const legacy of legacyStyles)await page.addStyleTag({content:legacy});
      await page.addStyleTag({content:css});
      if(!legacyFirst)for(const legacy of legacyStyles)await page.addStyleTag({content:legacy});
      for(const selector of ['.mot-download-direct','.mot-download-menu__trigger','.mot-download-menu__link','.mot-file','.mot-file__action','.mot-file__title','.mot-file__icon','.mot-filter-bar > button','.mot-selectbox__button','.mot-product-summary__actions > button','.mot-quantity button']){
        const values=await page.locator(selector).evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).cursor));
        assert.ok(values.length,selector+' missing');
        assert.ok(values.every(value=>value==='pointer'),selector+' cursor at '+width+'px; legacyFirst='+legacyFirst+': '+values.join(', '));
      }
      assert.equal(await page.locator('#kit-search').evaluate(el=>getComputedStyle(el).cursor),'text');
      assert.equal(await page.locator('.mot-file').count(),2);
    }
  }
  // The compact list must actually respond to a click; demo files do not exist.
  await page.evaluate(()=>{window.__magazinotUiInitialized=false;});
  await page.addScriptTag({content:fs.readFileSync('magazinot_gen.js','utf8')});
  for(const row of await page.locator('.mot-file').all()){
    await row.click();
    assert.equal(await page.locator('#kit-download-demo').evaluate(el=>el.open),true);
    await page.locator('#kit-download-demo [data-ui-dialog-close]').last().click();
    assert.equal(await page.locator('#kit-download-demo').evaluate(el=>el.open),false);
  }
  console.log('Actual file, search and commerce controls verified in both stylesheet orders.');
  await page.setViewportSize({width:1200,height:900});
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
}finally{await browser.close();}
