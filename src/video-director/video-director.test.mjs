
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,demonstration,validateProject,shotTemplate,STORAGE_KEY} from './schema.mjs';
import {compileShot} from './compiler.mjs';
import {encode,decode,readProjects,writeProjects,importProject} from './store.mjs';
import {saveLayerPreset,applyLayerPreset} from './layer-presets.mjs';
test('synthetic NABEREJNAYA has 12 shots / 90 seconds and five reference declarations',()=>{
 const p=demonstration();assert.equal(p.shots.length,12);assert.equal(p.shots.reduce((sum,s)=>sum+s.duration_seconds,0),90);
 assert.equal(p.references.length,5);assert.equal(validateProject(p).name,p.name);
});
test('Hybrid shot binds male and female to correct stable sources',()=>{
 const p=demonstration(),x=compileShot(p,'shot_05');
 assert.equal(x.exportable,true);
 assert.equal(x.manifest.find(r=>r.id==='male_ref').slot,'<Picture 1>');
 assert.equal(x.manifest.find(r=>r.id==='female_ref').slot,'<Picture 2>');
 assert.equal(x.manifest.find(r=>r.id==='shot05_first').slot,'FIRST');
 assert.equal(x.manifest.find(r=>r.id==='shot05_last').slot,'LAST');
 assert.equal(x.manifest.find(r=>r.id==='shot05_animatic').slot,'<Video 1>');
 assert.ok(x.issues.some(i=>i.code==='ENDPOINT_IDENTITY_CONFLICT'));
});
test('FL2VA rejects mixed actor and motion references',()=>{
 const p=demonstration();p.target_profile='minimax_h3_fl2va';const x=compileShot(p,'shot_05');
 assert.equal(x.exportable,false);assert.ok(x.issues.some(i=>i.code==='FL2VA_EXTRA_REF'));
});
test('Video Reference Edit demands source video',()=>{
 const p=demonstration();p.target_profile='minimax_h3_video_ref_edit';p.shots[4].first_frame_ref=null;p.shots[4].last_frame_ref=null;p.shots[4].motion_ref=null;
 const x=compileShot(p,'shot_05');assert.equal(x.exportable,false);assert.ok(x.issues.some(i=>i.code==='EDIT_SOURCE_REQUIRED'));
});
test('Stable binding unaffected by reference array reordering',()=>{
 const p=demonstration(),a=compileShot(p,'shot_05');p.references.reverse();const b=compileShot(p,'shot_05');
 assert.deepEqual(b.manifest,a.manifest);assert.equal(a.text,b.text);
});
test('Project JSON round trip preserves layer custom instructions',()=>{
 const p=demonstration();p.shots[4].layers[1].instruction='Do not alter window counts';
 assert.deepEqual(decode(encode(p)),p);
});
test('Unknown reference and character relations fail atomically',()=>{
 const p=demonstration();p.shots[4].first_frame_ref='no_such_reference';
 assert.throws(()=>validateProject(p));assert.throws(()=>decode(JSON.stringify(p)));
});
test('Separate namespace, invalid import cannot replace originals',()=>{
 const map=new Map(),s={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const p=demonstration();map.set('archviz-prompt-studio-v1','legacy');map.set('archviz-prompt-library-v1','legacy_saved');
 writeProjects(s,[p]);assert.equal(readProjects(s).projects.length,1);
 assert.throws(()=>importProject(s,'{"schema_version":99}'));
 assert.equal(readProjects(s).projects.length,1);assert.equal(map.get('archviz-prompt-studio-v1'),'legacy');assert.equal(map.get('archviz-prompt-library-v1'),'legacy_saved');
 assert.equal(STORAGE_KEY,'archviz-video-director-v1');
});
test('Static camera lock conflicts with moving camera',()=>{
 const p=demonstration();p.shots[4].layers.find(l=>l.type==='camera').instruction='locked camera throughout';const x=compileShot(p,'shot_05');
 assert.equal(x.exportable,false);assert.ok(x.issues.some(i=>i.code==='STATIC_CAMERA_CONFLICT'));
});
test('Compile does not mutate input',()=>{
 const p=demonstration(),snapshot=JSON.stringify(p),a=compileShot(p,'shot_05'),b=compileShot(p,'shot_05');
 assert.equal(JSON.stringify(p),snapshot);assert.equal(a.text,b.text);
});
test('No new references have attached media or public URLs',()=>{
 const p=demonstration();assert.ok(p.references.every(r=>r.asset.state==='DECLARED'&&!('url' in r.asset)));
});

test('Camera presets are independent snapshots and reject duplicate IDs',()=>{
 const p=demonstration(),camera=structuredClone(p.shots[4].camera);
 p.camera_presets=[{id:'camera_1',name:'Lateral tracking',camera}];
 const c=validateProject(p);p.shots[4].camera.movement='static';
 assert.equal(c.camera_presets[0].camera.movement,'truck_right');
 p.camera_presets.push({...p.camera_presets[0]});assert.throws(()=>validateProject(p));
});
test('Unexpected project fields and embedded media paths are rejected',()=>{
 const p=demonstration();p.secret_key='should never be exported';assert.throws(()=>encode(p));
 delete p.secret_key;p.references[0].asset.file_path='C:\\\\private';assert.throws(()=>encode(p));
});

test('Architecture lock detects destructive custom instructions',()=>{
 const p=demonstration();p.shots[4].layers.find(l=>l.type==='additional').instruction='change facade windows';
 const x=compileShot(p,'shot_05');assert.equal(x.exportable,false);assert.ok(x.issues.some(i=>i.code==='ARCHITECTURE_LOCK_CONFLICT'));
});
test('Retention references must resolve and input cannot include hidden asset paths',()=>{
 const p=demonstration(),layer=p.shots[4].layers[0];
 layer.retention=[{ref_id:'missing',mode:'fully_preserved',attributes:['architecture']}];
 assert.throws(()=>validateProject(p));
 layer.retention=[];p.references[0].asset.display_name='/private/image.png';assert.throws(()=>encode(p));
});

test('Documented model routing does not claim runtime verification',()=>{
 const x=compileShot(demonstration(),'shot_05');
 assert.equal(x.documented_route,true);assert.equal(x.adapter_verified,false);assert.equal(x.runtime_tested,false);
});

test('Retention rules appear in compiled video prompt and map to the intended reference',()=>{
 const p=demonstration(),l=p.shots[4].layers.find(l=>l.type==='additional');
 l.retention=[{ref_id:'male_ref',mode:'attribute_transfer',attributes:['face','hair']}];
 const out=compileShot(p,'shot_05');
 assert.equal(out.exportable,true);
 assert.match(out.text,/<Picture 1>: attribute_transfer \(attributes: face, hair\)/);
 assert.ok(out.manifest.find(r=>r.id==='male_ref'));
});
test('Conflicting retention modes on overlapping attributes block export',()=>{
 const p=demonstration(),a=p.shots[4].layers.find(l=>l.type==='additional'),b=p.shots[4].layers.find(l=>l.type==='characters');
 a.retention=[{ref_id:'male_ref',mode:'attribute_transfer',attributes:['face']}];
 b.retention=[{ref_id:'male_ref',mode:'fully_preserved',attributes:['face']}];
 const out=compileShot(p,'shot_05');assert.equal(out.exportable,false);
 assert.ok(out.issues.some(i=>i.code==='RETENTION_CONFLICT'));
 b.retention[0].attributes=['clothing'];assert.equal(compileShot(p,'shot_05').exportable,true);
});
test('Layer preset round-trip and applied instances do not mutate source',()=>{
 const original=demonstration(),layer=original.shots[4].layers.find(l=>l.type==='additional');
 layer.instruction='Preserve reflected sunlight on water';
 layer.retention=[{ref_id:'shot05_animatic',mode:'weak_reference',attributes:['blocking']}];
 const saved=saveLayerPreset(original,layer,'Reflective Scene','preset_01');
 assert.equal(saved.layer_presets.length,1);assert.equal(original.layer_presets.length,0);
 const applied=applyLayerPreset(saved,'shot_06','preset_01','layer_new');
 assert.equal(applied.shots[5].layers.at(-1).instruction,layer.instruction);
 applied.shots[5].layers.at(-1).instruction='modified';
 assert.equal(saved.layer_presets[0].layer.instruction,layer.instruction);
 assert.deepEqual(decode(encode(applied)).layer_presets,applied.layer_presets);
 assert.throws(()=>saveLayerPreset(saved,layer,'Duplicate','preset_01'));
});
test('Legacy v0.1 projects without layer presets load non-destructively',()=>{
 const p=demonstration();delete p.layer_presets;
 const normalized=validateProject(p);assert.deepEqual(normalized.layer_presets,[]);
 assert.equal(Object.hasOwn(p,'layer_presets'),false);
});
test('FL2VA rejects extra reference introduced only by a layer retention rule',()=>{
 const p=demonstration(),s=p.shots[4];p.target_profile='minimax_h3_fl2va';
 s.characters=[];s.motion_ref=null;
 s.layers[0].retention=[{ref_id:'male_ref',mode:'weak_reference',attributes:[]}];
 const compiled=compileShot(p,s.id);assert.equal(compiled.exportable,false);
 assert.ok(compiled.issues.some(i=>i.code==='FL2VA_ADDITIONAL_REF'));
});


test('LAB-05 architecture lock rejects destructive Actions',()=>{
 const p=demonstration(),s=p.shots[4];
 s.actions=['Remove windows from the facade'];
 const x=compileShot(p,s.id);
 assert.equal(x.exportable,false);
 assert.ok(x.issues.some(i=>i.code==='ARCHITECTURE_LOCK_CONFLICT'));
});
test('LAB-05 explicit camera fields survive compilation',()=>{
 const p=demonstration(),s=p.shots[4];
 Object.assign(s.camera,{height_m:1.7,direction:'toward the hotel',easing:'ease in and out',notes:'Maintain horizon'});
 const x=compileShot(p,s.id);
 for(const value of ['1.7','toward the hotel','ease in and out','Maintain horizon'])assert.ok(x.text.includes(value),value);
});
test('LAB-05 action-only edit preserves other prompt content and manifest',()=>{
 const p=demonstration(),s=p.shots[4];
 s.actions=['Pedestrians walk along the promenade.'];
 const a=compileShot(p,s.id),b=compileShot(p,s.id);
 assert.deepEqual(a,b);
 s.actions=['Pedestrians stop along the promenade.'];
 const c=compileShot(p,s.id);
 assert.equal(c.text,a.text.replace('Pedestrians walk along the promenade.','Pedestrians stop along the promenade.'));
 assert.deepEqual(c.manifest,a.manifest);
});


test('LAB-06 camera notes cannot contradict moving camera',()=>{
 const p=demonstration(),s=p.shots[4];
 s.camera.notes='Locked camera throughout';
 const x=compileShot(p,s.id);
 assert.equal(x.exportable,false);
 assert.ok(x.issues.some(i=>i.code==='STATIC_CAMERA_CONFLICT'));
});
test('LAB-06 Actions cannot contradict moving camera',()=>{
 const p=demonstration(),s=p.shots[4];
 s.actions=['No camera movement'];
 const x=compileShot(p,s.id);
 assert.equal(x.exportable,false);
 assert.ok(x.issues.some(i=>i.code==='STATIC_CAMERA_CONFLICT'));
});
test('LAB-06 FL2VA missing FIRST blocks export',()=>{
 const p=demonstration(),s=p.shots[4];
 p.target_profile='minimax_h3_fl2va';s.first_frame_ref=null;s.motion_ref=null;s.characters=[];
 const x=compileShot(p,s.id);
 assert.equal(x.exportable,false);
 assert.ok(x.issues.some(i=>i.code==='FIRST_REQUIRED'));
});
test('LAB-06 warnings alone do not block valid Hybrid export',()=>{
 const p=demonstration(),x=compileShot(p,'shot_05');
 assert.ok(x.issues.some(i=>i.severity==='WARNING'));
 assert.ok(!x.issues.some(i=>i.severity==='ERROR'));
 assert.equal(x.exportable,true);
});
test('LAB-06 preservation wording must not trigger destructive conflict',()=>{
 const p=demonstration(),s=p.shots[4];
 s.actions=['Do not remove windows from the facade.'];
 const x=compileShot(p,s.id);
 assert.equal(x.exportable,true);
 assert.ok(!x.issues.some(i=>i.code==='ARCHITECTURE_LOCK_CONFLICT'));
});


test('LAB-06 negation cannot hide a subsequent destructive command',()=>{
 const p=demonstration(),s=p.shots[4];
 s.actions=['Do not remove windows. Redesign the facade.'];
 const x=compileShot(p,s.id);
 assert.equal(x.exportable,false);
 assert.ok(x.issues.some(i=>i.code==='ARCHITECTURE_LOCK_CONFLICT'));
});
test('LAB-06 lighting and atmosphere cannot bypass architecture lock',()=>{
 for(const field of ['lighting','atmosphere']){
  const p=demonstration(),s=p.shots[4];
  s[field]='Remove windows from the facade';
  assert.equal(compileShot(p,s.id).exportable,false,field);
 }
});


test('LAB-07 complete round trip preserves compiled prompt and reference manifest',()=>{
 const p=demonstration(),s=p.shots[4];
 Object.assign(s.camera,{height_m:1.7,direction:'toward hotel',easing:'ease in',notes:'Maintain horizon'});
 s.actions=['Пешеходы идут вдоль набережной.'];
 const restored=decode(encode(p));
 assert.deepEqual(restored,p);
 assert.deepEqual(compileShot(restored,s.id),compileShot(p,s.id));
});
test('LAB-07 duplicate import and malformed JSON preserve original storage bytes',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const p=demonstration();writeProjects(storage,[p]);const before=map.get(STORAGE_KEY);
 const changed=structuredClone(p);changed.name='Replacement';
 for(const raw of [encode(changed),'{broken',JSON.stringify({...p,schema_version:99})]){
  assert.throws(()=>importProject(storage,raw));assert.equal(map.get(STORAGE_KEY),before);
 }
 importProject(storage,encode(changed),{replace:true});
 assert.deepEqual(readProjects(storage).projects,[changed]);
});
test('LAB-07 corrupt library cannot be overwritten by import',()=>{
 const map=new Map([[STORAGE_KEY,'{broken']]),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 assert.throws(()=>importProject(storage,encode(demonstration()),{replace:true}));
 assert.equal(map.get(STORAGE_KEY),'{broken');
});
test('LAB-07 camera preset validation matches shot camera validation',()=>{
 const p=demonstration(),camera=structuredClone(p.shots[4].camera);
 p.camera_presets=[{id:'preset_camera',name:'Camera',camera}];
 for(const [key,value] of [['lens_mm',-1],['height_m','bad'],['speed',null],['direction',123],['easing',null],['notes',{}]]){
  const original=camera[key];camera[key]=value;
  assert.throws(()=>decode(JSON.stringify(p)),key);camera[key]=original;
 }
 assert.deepEqual(decode(encode(p)),p);
});
test('LAB-07 oversized valid project cannot export an unimportable JSON',()=>{
 const p=emptyProject();
 p.shots=Array.from({length:100},(_,i)=>shotTemplate('shot_'+i));
 for(const s of p.shots)for(const l of s.layers)l.instruction='Ж'.repeat(2000);
 assert.throws(()=>encode(p),/2 MB/);
 assert.throws(()=>decode(JSON.stringify(p)),/2 MB/);
});
