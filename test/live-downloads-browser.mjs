// Exercise the published edition without connecting to a live room or using
// a personal profile. Both expected archive digests come from the repo.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createReadStream,readFileSync,statSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {desktopRelease} from './build-live.mjs';
const pw=process.env.PLAYWRIGHT_MODULE||'playwright';
const {chromium,webkit}=await import(isAbsolute(pw)?pathToFileURL(pw).href:pw);
const browser=process.env.PS_TEST_WEBKIT==='1'?await webkit.launch({headless:true}):
  await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--disable-background-networking']});
const {file,sha256,github,repository}=desktopRelease;
const seed='PuguaLive-'+JSON.parse(readFileSync(new URL('../live/version.json',import.meta.url))).version;
const page=await browser.newPage({acceptDownloads:true,viewport:{width:1450,height:970}});
const issues=[],requests=[];
page.on('pageerror',e=>{issues.push(e.message);console.error(String(e).slice(0,150))});
page.setDefaultTimeout(9000);
const server=createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(6)||'index.html';
  if(!['index.html',seed+'.zip','downloads/'+file].includes(name)&&!/^art\/[\w-]+\.png$/.test(name))return res.writeHead(404).end();
  const src=new URL('../live/'+name,import.meta.url);
  if(name.endsWith('.zip'))requests.push(name);
  res.writeHead(200,{'Content-Type':name.endsWith('.zip')?'application/zip':name.endsWith('.png')?'image/png':'text/html; charset=utf-8','Content-Length':statSync(src).size});
  createReadStream(src).pipe(res);
});
const $=s=>page.locator(s),picker=$('#desktopDownload'),top='.copy-group [data-act=desktopDownload]';
const shot=async n=>{
  if(!process.env.LIVE_SHOTS)return;
  await picker.evaluate(async d=>{await document.fonts.ready;await Promise.allSettled(d.getAnimations().map(a=>a.finished))});
  await picker.screenshot({path:process.env.LIVE_SHOTS+'/'+n+'.png',animations:'disabled'});
};
const enter=async selector=>{
  await $(selector).first().click();
  await picker.waitFor();
  assert.equal(await picker.locator('a[data-source]').count(),2);
  const project=picker.locator('a[data-repository]');
  assert.equal(await project.getAttribute('href'),repository);
  assert.equal(await project.getAttribute('download'),null);
  assert.equal(await project.getAttribute('target'),'_blank');
  assert.ok((await project.getAttribute('rel')).includes('noopener'));
  assert.equal(await picker.locator('[data-source=github]').getAttribute('href'),github);
  assert.equal(await picker.locator('[data-source=direct]').getAttribute('download'),file);
  assert.ok((await picker.textContent()).includes(file));
  assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.dialog-body').scrollWidth<=el.clientWidth+1));
};
const escape=async()=>{await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'})};
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const url=process.argv[2]||'http://127.0.0.1:'+server.address().port+'/live/';
  assert.match(url,/^https?:/);
  const origin=new URL(url).origin;
  await page.route(/^https?:/,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(url,{timeout:70000});
  await enter(top);
  assert.equal(await picker.locator('[data-source=direct]').evaluate(a=>a.href),origin+'/live/downloads/'+file);
  assert.equal(await picker.getByRole('link',{name:'直链下载',exact:true}).count(),1);
  assert.equal(await picker.getByRole('link',{name:'GitHub 下载',exact:true}).count(),1);
  assert.equal(await picker.getByRole('link',{name:'查看 GitHub 仓库',exact:true}).count(),1);
  await shot('download-main');assert.deepEqual(requests,[]);
  const get=async selector=>{
    const result=page.waitForEvent('download',{timeout:50000});
    await $(selector).first().click();const d=await result;
    return {name:d.suggestedFilename(),bytes:await readFile(await d.path())};
  };
  const direct=await get('#desktopDownload [data-source=direct]');
  assert.equal(direct.name,file);
  assert.equal(createHash('sha256').update(direct.bytes).digest('hex'),sha256);
  if(!process.argv[2])assert.deepEqual(requests,['downloads/'+file]);
  console.log('PASS site ZIP matches GitHub release',file,direct.bytes.length);
  await escape();
  assert.ok(await $(top).evaluate(b=>b===document.activeElement));
  await enter('.edition-note [data-act=desktopDownload]');
  // Exercise both new tab targets without making local tests depend on GitHub.
  for(const [selector,target] of [['[data-repository]',repository],['[data-source=github]',github]]){
    await page.context().route(target,route=>route.fulfill({contentType:'text/html',body:'GitHub'}));
    const [popup]=await Promise.all([page.waitForEvent('popup'),picker.locator(selector).click()]);
    await popup.waitForURL(target);await popup.close();
    assert.equal(page.url(),url);
    assert.ok(await picker.isVisible());
  }
  if(!process.argv[2])assert.deepEqual(requests,['downloads/'+file]);
  console.log('PASS repository and release open separately while preserving the editor');
  await picker.locator('button').click();
  await $('[data-act=more]').first().click();await enter('.dialog-menu [data-act=desktopDownload]');await escape();
  assert.ok(await $('#modal .dialog-menu').isVisible());
  await $('#modal [data-act=outputs]').click();await enter('.part-actions [data-act=desktopDownload]');await escape();
  await $('#modal [data-act=close]').click();
  await $('[data-act=help]').first().click();
  await enter('.guide-step [data-act=desktopDownload]');await escape();
  assert.ok(await $('#modal.start-guide').isVisible());
  if(!process.argv[2]){
    const custom=await get('#modal [data-act=bundle]');
    assert.equal(custom.name,seed+'-我的场景.zip');
    assert.ok(custom.bytes.includes(Buffer.from('PuguaLive/data/config.json')));
    assert.deepEqual(requests,['downloads/'+file,seed+'.zip']);
    console.log('PASS custom scene ZIP stays separate',custom.name);
  }
  await $('#modal [data-act=close]').click();
  await $('[data-act=nav][data-tab=danmu]').click();
  await enter('#controls [data-act=desktopDownload]');await escape();
  await $('[data-act=nav][data-tab=music]').click();
  await $('[data-act=musicSub][data-tab=auto]').click();
  await enter('#controls [data-act=desktopDownload]');await escape();
  await page.setViewportSize({width:375,height:812});await enter(top);
  await shot('download-mobile-zh');await escape();
  await page.setViewportSize({width:1450,height:970});
  await $('[data-act=theme]').first().click();await $('.lang-toggle').first().click();
  await page.setViewportSize({width:375,height:812});await enter(top);await shot('download-mobile');
  assert.ok((await picker.innerText()).includes('Direct download'));
  assert.equal(await picker.getByRole('link',{name:'View GitHub repository',exact:true}).count(),1);
  assert.ok(await picker.locator('[data-repository]').evaluate(a=>a.getBoundingClientRect().bottom<=window.innerHeight));
  assert.doesNotMatch(await picker.innerText(),/[\u3400-\u9fff]/);
  await page.mouse.click(4,4);await picker.waitFor({state:'hidden'});
  await page.evaluate(()=>location.hash='update');
  await enter('.guide-step [data-act=desktopDownload]');await escape();
  assert.equal(await $('#modal [data-act=bundle]').isVisible(),false);
  assert.deepEqual(issues,[]);
  console.log('PASS header, notice, guide, update, chat, music, config, outputs, return focus, bilingual mobile');
}finally{await browser.close();server.close()}
