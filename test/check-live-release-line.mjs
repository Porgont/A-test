// node test/check-live-release-line.mjs
// 直播工具独立版本线 V4.3：版本文件、构建来源、网页冻结文案与 GitHub 直链、
// server 公告合并、英文词典覆盖。构建产物需先运行 build-live。
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>readFileSync(join(root,file),'utf8').replace(/\r\n/g,'\n');
let pass=0,fail=0;
async function check(label,test){
  try{await test();pass++}catch(e){fail++;console.error(label,String(e.message||e).slice(-1400))}
}

const VERSION='4.3';
const RELEASES_URL='https://github.com/Porgont/PuguaLive/releases/latest';
const desktop=JSON.parse(read('src/live/site/desktop.json'));
const DOWNLOAD_URL='https://github.com/Porgont/PuguaLive/releases/download/v'+desktop.version+'/PuguaLive-'+desktop.version+'.zip';

await check('src/live/version.json 固定为 V4.3',()=>{
  const pkg=JSON.parse(read('src/live/version.json'));
  assert.equal(pkg.version,VERSION);
  assert.equal(pkg.updated,'2026-12-24 22:10');
});

await check('build-live 只读直播独立版本，不再读工具箱版本',()=>{
  const src=read('test/build-live.mjs');
  assert.ok(/const liveVersion=\(\)=>JSON\.parse\(read\('version\.json'\)\)/.test(src),'应从 src/live/version.json 读取');
  assert.ok(src.includes("writeFileSync(join(out,'version.json'),read('version.json'))"),'live/version.json 应来自直播版本文件');
  assert.ok(!src.includes("read('../version.json')"),'仍在读取工具箱 src/version.json');
  assert.ok(!src.includes("join(root,'src/version.json')"),'仍在读取工具箱版本路径');
  assert.ok(src.includes("from '../src/live/lib/news.mjs'"),'应使用直播 news.mjs 的公告组件');
  assert.ok(src.includes('releaseDialog(liveHistory(),version)'),'应内联直播自己的历史公告');
  assert.ok(src.includes("join(source,'updates.json')"),'应优先读取 src/live/updates.json');
  assert.ok(src.includes("join(source,'updates-archive.json')"),'应合并 src/live/updates-archive.json');
});

await check('desktop-files 归档回退使用直播版本',()=>{
  const src=read('test/desktop-files.mjs');
  assert.ok(src.includes("get('src/live/version.json')"));
  assert.ok(!src.includes("get('src/version.json')"));
});

await check('check-live 断言直播版本文件',()=>{
  const src=read('test/check-live.mjs');
  assert.ok(src.includes("read('src/live/version.json')"));
  assert.ok(!src.includes("read('src/version.json')"));
  assert.ok(src.includes("read('live/version.json'),read('src/live/version.json')"));
});

await check('build-tools 直播卡片描述体现冻结与下载来源',()=>{
  const src=read('test/build-tools.mjs');
  assert.ok(src.includes('网页版已冻结'));
  assert.ok(src.includes('直链和 GitHub 下载'));
  assert.ok(!/buildLive\(ver\)/.test(src),'buildLive 不应再接收工具箱版本参数');
});

await check('构建产物分别使用定制包与站内、GitHub 双源标准包',()=>{
  const htmlPath='live/index.html';
  assert.ok(existsSync(join(root,htmlPath)),'请先运行 node test/build-live.mjs');
  const html=read(htmlPath);
  assert.ok(html.includes('data-release="4.3"'),'data-release 应为 4.3');
  assert.ok(html.includes('data-zip-name="PuguaLive-4.3.zip"'),'zip 名应为 PuguaLive-4.3.zip');
  assert.ok(html.includes(DOWNLOAD_URL),'缺少当前版本 GitHub 直链');
  assert.ok(html.includes('id="siteDownloadLabel"')&&html.includes('id="githubDownloadLabel"'));
  assert.ok(existsSync(join(root,'live/downloads/PuguaLive-'+desktop.version+'.zip')));
  assert.ok(html.includes(RELEASES_URL),'缺少 Releases 页面链接');
  assert.ok(html.includes('网页版已冻结'),'缺少网页版冻结提示');
  assert.ok(html.includes('生成带当前场景的定制 ZIP'),'缺少定制 ZIP 入口文案');
  assert.ok(!html.includes('data-release="4.5.2"'),'页面仍残留工具箱版本号');
});

await check('live/version.json 与 src/live/version.json 一致',()=>{
  assert.equal(read('live/version.json'),read('src/live/version.json'));
});

await check('PuguaLive-4.3.zip 已生成且为 ZIP 格式',()=>{
  const zipPath=join(root,'live','PuguaLive-4.3.zip');
  assert.ok(existsSync(zipPath),'缺少 live/PuguaLive-4.3.zip');
  const fd=readFileSync(zipPath);
  assert.equal(fd.subarray(0,2).toString('ascii'),'PK');
});

await check('server 从 live 目录读版本与合并公告归档',()=>{
  const src=read('src/live/server.mjs');
  assert.ok(/const releaseRoot=root;/.test(src),'releaseRoot 应为源码/桌面包自身目录');
  assert.ok(src.includes("path.join(releaseRoot,'version.json')"),'应读取 live version.json');
  assert.ok(src.includes("path.join(releaseRoot,'updates.json')"),'应读取 live updates.json');
  assert.ok(src.includes("path.join(releaseRoot,'updates-archive.json')"),'应读取 live updates-archive.json');
  assert.ok(src.includes("path.join(releaseRoot,'..')"),'应保留单独工作树的工具箱公告回退');
});

await check('新增中文文案均有英文翻译',()=>{
  const sandbox={};
  new Function('globalThis',read('src/live/public/english.js'))(sandbox);
  const en=sandbox.caEnglish;
  assert.ok(en&&typeof en==='object','english.js 未导出 caEnglish');
  const keys=[
    '网页版 · 已冻结',
    '网页版 · 已冻结（V4.3）',
    '网页版仅保留在线排版、试弹幕与预览；后续功能更新只随本地版独立版本线发布。下载本地版请前往 GitHub Releases，也可以在接入指南里生成带当前场景与素材的定制 ZIP。',
    '下载本地版 V4.3',
    'GitHub Releases 页面 ↗',
    '生成带当前场景的定制 ZIP',
    '下载本地版（GitHub Releases 直链）',
    '下载本地版或生成定制 ZIP',
    '下载本地版（V4.3 冻结版）',
    '网页版已冻结在 V4.3',
    '网页版仅保留在线排版、试弹幕与预览，后续功能更新只随本地版独立版本线发布。标准独立包从 GitHub Releases 下载；带当前场景和素材的定制包由本页基于随网页冻结的 PuguaLive-4.3.zip 在本机生成。',
    '下载标准独立包 PuguaLive-4.3.zip',
    '查看 GitHub Releases 全部版本 ↗',
    '带上所有场景、预设和素材，生成定制 ZIP（PuguaLive-4.3-我的场景.zip），下载后请自己保管',
    '勾选后，浏览器会把当前草稿的场景、预设和素材注入随网页冻结的 PuguaLive-4.3.zip，生成带图定制包；不勾选则下载未含个人素材的标准包。定制包只在本机生成，不会上传素材。Windows x64 免安装，另加图片、GIF 和视频。网页和本地版各自保存，之后的修改不会自动互传。',
    '这项功能需要本地版，请从 GitHub Releases 下载，或在接入指南中生成带当前场景的定制 ZIP。'
  ];
  for(const key of keys){
    assert.ok(Object.prototype.hasOwnProperty.call(en,key),'缺少英文键：'+key.slice(0,24));
    assert.ok(en[key]&&!/[一-鿿]/.test(en[key]),'英文值仍含中文：'+key.slice(0,24));
  }
});

console.log(pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
