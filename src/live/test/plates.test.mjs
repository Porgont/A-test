import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,applySettings,copyComponent,instancePatch,instanceConfig,saveLook,useLook,saveGroup} from '../public/core.mjs';
import {platePanel} from '../public/plateeditor.mjs';
import {plateItem,plateKinds,plateSource,plateRatio,plateSize,plateGeometry,reorderPlate,plateAt,PlateCounter,platePosition} from '../public/plates.mjs';
import {openStudio,addScene,switchScene,customScenes} from '../public/scenes.mjs';
import {sceneButtons} from '../public/ui.mjs';
import {mediaRefs,standaloneConfig} from '../public/files.mjs';
import {beginLook,restoreSection,lookPreview} from '../public/stylemodel.mjs';
import {appearancePatch} from '../public/appearance.mjs';

const a='a'.repeat(32)+'.png',b='b'.repeat(32)+'.gif',d='c'.repeat(32)+'.webp';
const images=(...files)=>({mode:'image',order:'cycle',index:0,items:files.map(file=>plateItem({file}))});

test('old scenes use simple cards with no upload field. Imported file names and crop values are bounded',()=>{
  const c=normalize({cards:true});
  assert.doesNotMatch(platePanel(c,'cards'),/data-op="upload"/);
  const v=normalize({...c,cardPlates:{mode:'image',order:'bogus',index:200,items:[
    null,{},...['__proto__','constructor','../x.png','data:text/html,hi','http://invalid.invalid/a.jpg',a.replace('png','mp4')].map(file=>({file})),
    {file:a,zoom:Infinity,x:420,y:-420,shift:100,ratio:NaN,left:-8,right:400},...Array(18).fill({file:'ice'})]}});
  const list=v.cardPlates;
  assert.match(platePanel(v,'cards'),/data-op="upload"/);
  assert.deepEqual([list.items.length,list.index,list.order],[12,11,'cycle']);
  const first=list.items[0];
  assert.deepEqual([first.file,first.ratio,first.zoom,first.left,first.right,first.shift],[a,plateRatio,1,0,100,14]);
  assert.ok(Math.abs(first.y)<1&&first.x<1);
  assert.deepEqual(mediaRefs(v),[a]);
  assert.equal(plateAt({...list,mode:'simple'},1),null);
  assert.equal(plateAt(images()),null);
});
test('the crop stays proportional across frame sizes. Bundled translucent plates are self contained',()=>{
  const portrait=plateItem({file:b,ratio:plateRatio/4,zoom:2,x:.25,y:-.1});
  assert.deepEqual(plateSize(portrait),{w:.5,h:2});
  assert.equal(plateGeometry(portrait),'width:50%;height:200%;left:50%;top:-60%');
  assert.deepEqual(plateSize(plateItem({file:a,ratio:plateRatio*2})),{w:1,h:.5});
  const built=Object.keys(plateKinds);
  assert.equal(built.length,4);
  for(const file of built){
    const light=plateSource(file),dark=plateSource(file,true);
    assert.notEqual(light,dark);
    assert.equal(plateSource(file),light);
    for(const uri of [light,dark]){
      assert.match(uri,/^data:image\/svg\+xml/);
      const svg=decodeURIComponent(uri.split(',').slice(1).join(','));
      assert.match(svg,/viewBox="0 0 540 98"/);
      assert.doesNotMatch(svg,/<script|<image|href=/i);
    }
  }
});
test('fixed selection follows a moved background and removals cannot point outside the list',()=>{
  const list={...images(a,b,d),order:'fixed',index:1};
  assert.equal(plateAt(list,30).file,b);
  let v=reorderPlate(list,0,2);
  assert.equal(v.index,0);
  v=reorderPlate(v,0,2);assert.equal(v.index,2);
  assert.equal(plateAt(v,35).file,b);
  assert.equal(reorderPlate(v,1,3),v);
  assert.equal(reorderPlate(v,0,-2),v);
  assert.equal(reorderPlate(v,0,NaN),v);
  v=reorderPlate(v,2,-1);assert.equal(v.index,1);
  v=reorderPlate(v,1,-1);assert.equal(plateAt(v).file,d);
  v=reorderPlate(v,0,-1);assert.equal(plateAt(v),null);
  assert.deepEqual(list.items.map(e=>e.file),[a,b,d]);
});
test('cycle and shuffle deal complete decks with stable results across browser sources',()=>{
  for(let n=2;n<=12;n++){
    const list=images(...Array.from({length:n},(_,i)=>String(i).padStart(32,'0')+'.jpg'));
    assert.equal(plateAt(list,n+1),list.items[1]);list.order='random';
    for(const seed of [0,1,1234,0x7fffffff]){
      let last;
      for(let start=0;start<10*n;start+=n){
        const deck=new Set();
        for(let j=0;j<n;j++){
          const art=plateAt(list,start+j,seed);
          assert.notEqual(art,last);
          deck.add(art);last=art;
        }
        assert.equal(deck.size,n);
        assert.equal(plateAt(list,start+n-1,seed),last);
      }
    }
  }
});
test('each component counts only included event types, including after the history rolls over',()=>{
  const counter=new PlateCounter();
  const c=normalize({cardOptions:{message:{on:true},gift:{on:true},guard:{on:true},sc:{on:false},follow:{on:false}}});
  const chat=()=>counter.stamp({type:'message'}),gift=()=>counter.stamp({type:'gift'});
  const first=gift();assert.equal(platePosition(first,c),0);
  counter.stamp({type:'sc'});
  assert.equal(platePosition(chat(),c),1);
  const next=gift();
  assert.equal(platePosition(next,c),2);
  for(let i=0;i<48;i++)chat();
  const newest=chat();
  assert.equal(newest.plateSeed,first.plateSeed);
  assert.equal(platePosition(newest,c),51);
  assert.equal(platePosition(next,c),2);
  counter.clear();assert.equal(platePosition(chat(),c),0);
});
test('duplicated interactive cards have independent trays',()=>{
  let c=normalize({cards:true,cardPlates:images(b)});
  const copy=copyComponent(c,'cards');c=applySettings(c,copy.patch);
  c=applySettings(c,instancePatch(c,copy.id,{cardPlates:images('mint')}));
  assert.deepEqual(c.cardPlates,images(b));
  assert.deepEqual(instanceConfig(c,copy.id).cardPlates,images('mint'));
});
test('simple appearance, bulk settings and effect reset leave stored image trays and hidden styles alone',()=>{
  const list=images(a,b);
  let c=normalize({cards:true,cardPlates:list,
    cardStyles:{message:{radius:11,blur:13,alpha:71}},widgetFX:{cards:{soften:7}}});
  const ctx=beginLook(c,'cards');
  assert.equal(ctx.imagePlate,true);
  restoreSection(ctx,'surface');restoreSection(ctx,'blur');
  const restored=lookPreview(ctx);
  assert.equal(restored.widgetFX.cards?.soften,undefined);
  assert.deepEqual(restored.cardPlates,list);
  const changed=applySettings(c,appearancePatch(c,['cards'],{radius:40,alpha:22,blur:31,color:'#aabbcc'}));
  for(const view of [restored,changed])for(const prop of ['alpha','radius','blur'])assert.equal(view.cardStyles.message[prop],c.cardStyles.message[prop]);
  c=applySettings(c,{cardPlates:{...list,mode:'simple'}});
  c=applySettings(c,saveLook(c,'cards','Simple'));
  assert.equal(c.appearancePresets[0].values.cardPlates.items.length,0);
  c=applySettings(c,{cardPlates:images(d)});
  c=applySettings(c,useLook(c,'cards',0));
  assert.deepEqual(c.cardPlates,{...images(d),mode:'simple'});
});
test('backups retain referenced images in all scenes and presets while offline HTML omits private inactive lists',()=>{
  let c=openStudio({cards:true,cardPlates:images(a),layers:{'cards-2':{kind:'cards',options:{cardPlates:images(b)}}}});
  c=applySettings(c,saveGroup(c,['cards','cards-2'],'G',{}));
  c=applySettings(c,{cardPlates:images(d)});c=applySettings(c,saveLook(c,'cards','Style'));
  c=applySettings(c,addScene(c,'Copy'));
  c=applySettings(c,{cardPlates:{...images(b),mode:'simple'},layers:{}});
  assert.deepEqual(new Set(mediaRefs(c)),new Set([a,b,d]));
  assert.deepEqual(mediaRefs({groupPresets:c.groupPresets}).sort(),[a,b]);
  assert.deepEqual(mediaRefs({appearancePresets:c.appearancePresets}),[d]);
  assert.deepEqual(mediaRefs(standaloneConfig(c)),[]);
  c=applySettings(c,switchScene(c,'game'));
  assert.deepEqual(mediaRefs(standaloneConfig(c)).sort(),[b,d]);
  c=applySettings(c,{layerState:{cards:{hidden:true},'cards-2':{hidden:true}}});
  assert.deepEqual(mediaRefs(standaloneConfig(c)),[]);
});

test('the quick bar retains its create button, and all 24 custom layouts remain separately switchable after reload',()=>{
  let c=openStudio();
  for(let i=1;i<=24;i++){
    c=applySettings(c,addScene(c,i===1?'<a title="雪">':'Study '+i));
    c=applySettings(c,{title:'Stream '+i,cardPlates:images(i%2?a:b)});
  }
  c=openStudio(JSON.parse(JSON.stringify(c)));
  assert.equal(customScenes(c).length,24);
  assert.throws(()=>addScene(c,'Too many'),/24/);
  const html=sceneButtons(c);
  assert.equal((html.match(/class="scene-tab"/g)||[]).length,24);
  assert.match(html,/data-act="saveScene"/);assert.doesNotMatch(html,/<a title=|<select/);
  assert.equal((html.match(/aria-current="true"/g)||[]).length,1);
  for(const i of [1,18,24,2]){
    c=applySettings(c,switchScene(c,'scene-'+i));
    assert.equal(c.title,'Stream '+i);
    assert.deepEqual(c.cardPlates,images(i%2?a:b));
  }
});

test('a gift streak advances once across gift events while anonymous gifts stay separate',()=>{
  const counter=new PlateCounter(),view=normalize({cardOptions:{message:{on:true},gift:{on:true},guard:{on:false},sc:{on:false},follow:{on:false}}});
  const gift={type:'gift',user:'Sun',gift:'Stars'},first=counter.stamp(gift,100);
  const again=counter.stamp(gift,600),other=counter.stamp({...gift,user:'Sky'},900),later=counter.stamp(gift,5000);
  const rows=[first,again,other,later];
  assert.deepEqual(rows.map(row=>platePosition(row,view)),[0,0,1,2]);
  for(let i=0;i<2;i++)assert.equal(platePosition(counter.stamp({...gift,user:'匿名'},5100+i),view),3+i);
});
