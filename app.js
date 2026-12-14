'use strict';
const byId = id => document.getElementById(id);
const preferences = [...document.querySelectorAll('[data-layer]')];
const colours = {noise:'#68c9ee',light:'#9ddfc9',smell:'#68d7cb',open:'#9de8df',access:'#52aebc'};
const names = {noise:'Noise',light:'Bright lighting',smell:'Potential odour sources',open:'Open spaces',access:'Step-free access'};
const endpoints = {start:[-3.18930,55.94592],end:[-3.18915,55.94454]};
let routeRequest, markers = {};
const odourData = window.SENSEWAY_ODOUR;
const odourRamp=[[0,'#c7f2eb'],[0.015,'#82dacf'],[0.045,'#40a89c'],[0.11,'#146a63']];
const incidentColours={
  'Smoking':'#9d4d13',
  'Strong smell':'#794bad',
  'Loud noise':'#1f61aa',
  'Crowding':'#a72f61',
  'Other':'#5b626e'
};
for(const [category,colour] of Object.entries(incidentColours)){
  const key=document.createElement('li');
  key.style.setProperty('--incident-colour',colour);
  const swatch=document.createElement('i');
  swatch.className='incident-swatch';
  swatch.setAttribute('aria-hidden','true');
  key.append(swatch,category);
  byId('community-legend-items').append(key);

  const label=document.createElement('label');
  label.style.setProperty('--incident-colour',colour);
  const radio=document.createElement('input');
  radio.type='radio';
  radio.name='category';
  radio.value=category;
  radio.required=true;
  radio.defaultChecked=category==='Smoking';
  label.append(radio,swatch.cloneNode(),category);
  byId('incident-category-options').append(label);
}
const odourLegend=byId('odour-legend');
odourLegend.style.setProperty('--odour-ramp', 'linear-gradient(to top, '+odourRamp
  .map(([score,colour])=>colour+' '+score/odourRamp.at(-1)[0]*100+'%').join(', ')+')');
const candidates = odourData.sources;
const maxOdourRadius=Math.max(...Object.values(odourData.radii));
const feature = (type,coordinates,properties={}) => ({type:'Feature',geometry:{type,coordinates},properties});
const collection = features => ({type:'FeatureCollection',features});
const centre = [-3.18915,55.94525];
const radians = degrees => degrees * Math.PI / 180;
const scale = [111320 * Math.cos(radians(centre[1])),110940];
const offset = (point,x,y) => [point[0]+x/scale[0],point[1]+y/scale[1]];
const metres = (a,b) => Math.hypot((b[0]-a[0])*scale[0],(b[1]-a[1])*scale[1]);
const odourBuckets=new Map();
const odourCell=([lng,lat])=>[
  Math.floor((lng-centre[0])*scale[0]/maxOdourRadius),
  Math.floor((lat-centre[1])*scale[1]/maxOdourRadius)
];
for(const source of candidates){
  const key=odourCell(source.point).join(',');
  if(!odourBuckets.has(key)) odourBuckets.set(key,[]);
  odourBuckets.get(key).push(source);
}
function density(point) {
  const [x,y]=odourCell(point);
  let score=0;
  for(let dx=-1;dx<=1;dx++){
    for(let dy=-1;dy<=1;dy++){
      for(const source of odourBuckets.get([x+dx,y+dy].join(','))||[]){
        const radius=odourData.radii[source.tag];
        const ratio=metres(point,source.point)/radius;
        if(ratio<1) score+=3*(1-ratio**2)**2/(Math.PI*radius**2);
      }
    }
  }
  return score;
}
function rectangle(p,w,h) {
  return [offset(p,-w,-h),offset(p,w,-h),offset(p,w,h),offset(p,-w,h),offset(p,-w,-h)];
}
const facilities=window.SENSEWAY_FACILITIES;
const facilityColours={wellbeing:'#7652a1',toilets:'#126996',library:'#946107'};
const activeFacilities=new Set();
let selectedFacility=null;
let map;
function sync(){
  const active=preferences.filter(box=>box.checked).map(box=>box.dataset.layer);
  const showLegends=Boolean(map?.getLayer('incident-fill'));
  byId('map-legends').hidden=!showLegends;
  byId('legend-toggle').hidden=!showLegends;
  odourLegend.hidden=!active.includes('smell')||!map?.getLayer('smell');
  for(const key of Object.keys(names)) {
    if(map?.getLayer(key)) map.setLayoutProperty(key,'visibility',active.includes(key)?'visible':'none');
  }
  for(const layer of ['odour-points','odour-outline']) if(map?.getLayer(layer)) map.setLayoutProperty(layer,'visibility',active.includes('smell')?'visible':'none');
}
preferences.forEach(box=>box.addEventListener('change',sync));
const libraryPhoto = {
  url:'https://upload.wikimedia.org/wikipedia/commons/thumb/5/52/30_George_Square%2C_University_Of_Edinburgh%2C_Main_Library_01.jpg/960px-30_George_Square%2C_University_Of_Edinburgh%2C_Main_Library_01.jpg',
  source:'https://commons.wikimedia.org/wiki/File:30_George_Square,_University_Of_Edinburgh,_Main_Library_01.jpg',
  credit:'Stinglehammer · CC BY-SA 4.0'
};
let photoRequest;
function renderPlace(title,description,source,sourceLabel) {
  photoRequest?.abort();
  photoRequest=new AbortController();
  const image=byId('place-photo');
  image.hidden=true;
  image.removeAttribute('src');
  byId('place-credit').hidden=true;
  byId('place-title').textContent=title;
  byId('place-detail').textContent=description;
  const link=byId('place-source');
  link.hidden=!source;
  if(source){
    link.href=source;
    link.textContent=sourceLabel;
  } else {
    link.removeAttribute('href');
  }
  return photoRequest.signal;
}
async function showPlacePhoto(title,photo,signal) {
  const preview=new Image();
  preview.src=photo.url;
  try { await preview.decode(); } catch { return; }
  if(signal.aborted) return;
  const image=byId('place-photo');
  image.alt='Photo of '+title;
  image.src=photo.url;
  image.hidden=false;
  const credit=byId('place-photo-source');
  credit.href=photo.source;
  credit.textContent='Photo: '+photo.credit;
  byId('place-credit').hidden=false;
}
async function wikiQuery(host,params,signal) {
  const query=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',...params});
  const response=await fetch('https://'+host+'/w/api.php?'+query,{signal});
  if(!response.ok) throw Error('Photo lookup unavailable');
  return (await response.json()).query?.pages || [];
}
const placeName = value => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
async function findPlacePhoto(title,point,signal) {
  const names=[title,title+' (Edinburgh)',title+', Edinburgh'];
  if(placeName(title)==='national museums scotland') names.push('National Museum of Scotland');
  const pages=await wikiQuery('en.wikipedia.org',{
    titles:names.join('|'),redirects:'1',prop:'coordinates|pageimages',
    piprop:'name',pilicense:'free'
  },signal);
  const page=pages.find(item=>item.pageimage && item.coordinates?.some(coord=>
    coord.primary && metres(point,[coord.lon,coord.lat])<180));
  if(!page) return;
  const [file]=await wikiQuery('commons.wikimedia.org',{
    titles:'File:'+page.pageimage,prop:'imageinfo',iiprop:'url|extmetadata',
    iiurlwidth:'640',iiextmetadatafilter:'Artist|LicenseShortName'
  },signal);
  const info=file?.imageinfo?.[0];
  const credit=info?.extmetadata;
  if(!info?.thumburl || !credit?.Artist?.value || !credit.LicenseShortName?.value) return;
  const author=new DOMParser().parseFromString(credit.Artist.value,'text/html').body.textContent.trim();
  if(!author) return;
  return {url:info.thumburl,source:info.descriptionurl,credit:author+' · '+credit.LicenseShortName.value};
}
function showDestination(point,properties) {
  const title=properties?.name_preferred||properties?.name||'Pinned destination';
  const address=properties?.full_address||[properties?.address,properties?.place_formatted].filter(Boolean).join(', ');
  const category=properties?.poi_category?.[0];
  const description=[category,address].filter(Boolean).join(' · ')||point[1].toFixed(5)+', '+point[0].toFixed(5);
  const signal=renderPlace(title,description);
  if(properties?.feature_type!=='poi') return;
  const isLibrary=/^(main library|edinburgh university library|university of edinburgh main library)$/.test(placeName(title))
    && metres(point,[-3.18878,55.94280])<180;
  if(isLibrary) {
    showPlacePhoto(title,libraryPhoto,signal);
    return;
  }
  findPlacePhoto(title,point,signal).then(photo=>{
    if(photo&&!signal.aborted) showPlacePhoto(title,photo,signal);
  }).catch(()=>{ /* Keep the destination details when photo lookup fails. */ });
}
showPlacePhoto('Main Library',libraryPhoto,renderPlace('Main Library','Library · 30 George Square, Edinburgh',
  'https://www.openstreetmap.org/way/4308724','OpenStreetMap record'));
function setEndpoint(key,point,label,properties) {
  endpoints[key]=[point.lng,point.lat];
  markers[key].setLngLat(endpoints[key]);
  searchRequests[key]?.abort();
  byId(key+'-results').replaceChildren();
  byId(key+'-query').value=label || point.lat.toFixed(5)+', '+point.lng.toFixed(5);
  if(key==='end') showDestination(endpoints.end,properties);
  updateRoute();
}
const searchRequests={};
for(const form of document.querySelectorAll('.endpoint-search')){
  const key=form.dataset.endpoint;
  const input=byId(key+'-query'), results=byId(key+'-results');
  input.oninput=()=>{
    searchRequests[key]?.abort();
    results.replaceChildren();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const q=input.value.trim();
    if(!q) return;
    results.replaceChildren();
    if(!markers[key]) {results.textContent='The map is still loading.';return;}
    searchRequests[key]?.abort();
    const request=new AbortController();
    searchRequests[key]=request;
    results.textContent='Searching…';
    const params=new URLSearchParams({q,limit:'5',language:'en',country:'GB',proximity:centre.join(','),bbox:'-3.40,55.85,-3.02,56.00',access_token:readSetting('token')});
    try {
      const response=await fetch('https://api.mapbox.com/search/searchbox/v1/forward?'+params,{signal:request.signal});
      const data=await response.json();
      if(request.signal.aborted) return;
      if(!response.ok||!Array.isArray(data.features)) throw Error('Search failed');
      const choices=data.features.filter(item=>item.geometry?.type==='Point').map(item=>{
        const button=document.createElement('button');
        button.type='button';
        const label=item.properties.name_preferred||item.properties.name;
        button.textContent=item.properties.full_address||[label,item.properties.place_formatted].filter(Boolean).join(' · ');
        button.onclick=()=>{
          const [lng,lat]=item.geometry.coordinates;
          setEndpoint(key,{lng,lat},label,item.properties);
          map.easeTo({center:[lng,lat],zoom:Math.max(map.getZoom(),15)});
          input.focus();
        };
        return button;
      });
      results.replaceChildren(...choices);
      if(!choices.length) results.textContent='No matches around Edinburgh.';
    } catch {
      if(!request.signal.aborted) results.textContent='Search unavailable. Try again or drag the route pin.';
    }
  };
}
const odourPreference=document.querySelector('[data-layer="smell"]');
odourPreference.addEventListener('change',()=>{
  const preferred=odourPreference.checked?'lower':'standard';
  if(routeOptions.some(option=>option.id===preferred)) selectRoute(preferred);
});

async function fetchWalkingRoute(points,signal,via=false) {
  const coordinates=points.map(point=>point.join(',')).join(';');
  const params=new URLSearchParams({geometries:'geojson',overview:'full',steps:'true',access_token:readSetting('token')});
  if(via) {
    params.set('continue_straight','true');
    params.set('waypoints','0;'+(points.length-1));
  }
  const response=await fetch('https://api.mapbox.com/directions/v5/mapbox/walking/'+coordinates+'?'+params,{signal});
  if(!response.ok) throw Error('Walking directions unavailable');
  const {routes}=await response.json();
  const route=routes?.[0];
  if(!route?.geometry?.coordinates?.length) throw Error('No route');
  return route;
}

function routeExposure(route) {
  const [south,west,north,east]=odourData.bounds;
  const [marginX,marginY]=offset([0,0],maxOdourRadius,maxOdourRadius);
  const points=route.geometry.coordinates;
  if(!points.every(([x,y])=>x>=west+marginX&&x<=east-marginX&&y>=south+marginY&&y<=north-marginY)) return null;
  let score=0, distance=0;
  const samples=[];
  for(let i=1;i<points.length;i++){
    const [a,b]=[points[i-1],points[i]], length=metres(a,b);
    for(let start=0;start<length;start+=1){
      const span=Math.min(1,length-start), t=(start+span/2)/length;
      const point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      const exposure=density(point)*span;
      if(exposure>0) samples.push({point,at:distance+start+span/2,exposure});
      score+=exposure;
    }
    distance+=length;
  }
  return {score,samples,distance};
}

const indoorPassage={
  name:'Old College ground-floor passage',
  points:[[-3.1877937,55.9471884],[-3.1878426,55.9471771],[-3.1880171,55.9471417]]
};
const routeColours={standard:'#386078',shortest:'#7958a1',lower:'#087f73',indoor:'#ae6a13'};
let routeOptions=[], routeNote='', selectedRoute='standard';

function localOdourTrials(route,exposure) {
  if(!exposure?.samples.length) return [];
  const groups=[];
  for(const sample of exposure.samples){
    const latest=groups.at(-1);
    if(latest&&sample.at-latest.end.at<40){
      latest.end=sample;
      latest.weight+=sample.exposure;
    } else {
      groups.push({start:sample,end:sample,weight:sample.exposure});
    }
  }
  const coordinates=route.geometry.coordinates;
  return groups.sort((a,b)=>b.weight-a.weight).slice(0,2).flatMap(({start,end})=>{
    // Use both ends of the exposed stretch so a waypoint cannot merely add a brief side trip.
    const before=pointAlong(coordinates,Math.max(10,start.at-22));
    const after=pointAlong(coordinates,Math.min(exposure.distance-10,end.at+22));
    const dx=(after[0]-before[0])*scale[0],dy=(after[1]-before[1])*scale[1];
    const length=Math.hypot(dx,dy);
    if(length<12) return [];
    return [24,45].flatMap(width=>[-1,1].map(side=>
      [before,after].map(point=>offset(point,-dy/length*side*width,dx/length*side*width))
    ));
  });
}
function pointAlong(points,target) {
  let travelled=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],length=metres(a,b);
    if(length>0&&travelled+length>=target){
      const t=(target-travelled)/length;
      return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    }
    travelled+=length;
  }
  return points.at(-1);
}
async function getRouteOptions(start,end,baseline,signal) {
  const exposure=routeExposure(baseline);
  const initial=exposure?.score ?? null;
  const dx=(end[0]-start[0])*scale[0], dy=(end[1]-start[1])*scale[1];
  const distance=Math.hypot(dx,dy);
  const midpoint=[(start[0]+end[0])/2,(start[1]+end[1])/2];
  const detour=Math.min(100,Math.max(35,distance*0.3));
  const broadTrials=distance<25?[]:[-1,1].map(side=>
    [offset(midpoint,-dy/distance*detour*side,dx/distance*detour*side)]);
  const localTrials=localOdourTrials(baseline,exposure);
  const trials=await Promise.allSettled([...broadTrials,...localTrials].map(waypoints=>
    fetchWalkingRoute([start,...waypoints,end],signal,waypoints.length>1)));
  const alternatives=trials.filter(result=>result.status==='fulfilled').map(result=>result.value);
  const shortest=[baseline,...alternatives].reduce((best,route)=>route.distance<best.distance?route:best);
  const lower=alternatives.map(route=>({route,score:routeExposure(route)?.score ?? null}))
    .filter(({route,score})=>initial>0&&score!==null&&score<initial*0.9&&route.duration<=baseline.duration+300)
    .sort((a,b)=>a.score-b.score||a.route.duration-b.route.duration)[0]?.route;
  const options=[{id:'standard',label:shortest===baseline?'Standard · shortest checked':'Standard',route:baseline}];
  if(shortest!==baseline&&shortest!==lower) options.push({id:'shortest',label:'Shortest checked',route:shortest});
  if(lower) options.push({id:'lower',label:lower===shortest?'Lower odour · shortest checked':'Lower odour',route:lower});
  const note=initial===null?'Odour mapping covers only part of this route.'
    : !lower?'No lower-odour alternative found among the routes checked.':'';
  return {options,note};
}

async function getIndoorRoute(start,end,baseline,signal) {
  const forward=indoorPassage.points;
  const reverse=[...forward].reverse();
  const cost=points=>metres(start,points[0])+metres(end,points.at(-1));
  const passage=cost(forward)<=cost(reverse)?forward:reverse;
  if(metres(start,passage[0])>650||metres(end,passage.at(-1))>650) return null;
  const [approach,departure]=await Promise.all([
    fetchWalkingRoute([start,passage[0]],signal),
    fetchWalkingRoute([passage.at(-1),end],signal)
  ]);
  const before=approach.geometry.coordinates, after=departure.geometry.coordinates;
  if(metres(before.at(-1),passage[0])>12||metres(passage.at(-1),after[0])>12) return null;
  const indoorDistance=passage.slice(1).reduce((sum,point,i)=>sum+metres(passage[i],point),0)+metres(before.at(-1),passage[0])+metres(passage.at(-1),after[0]);
  const duration=approach.duration+departure.duration+indoorDistance/1.2;
  if(duration>baseline.duration+300) return null;
  return {
    geometry:{type:'LineString',coordinates:[...before,...passage,...after]}, indoor:passage,
    duration,distance:approach.distance+indoorDistance+departure.distance,
    legs:[...approach.legs,{steps:[{maneuver:{instruction:'If open, continue via the '+indoorPassage.name+'. Steps are mapped at one approach.'}}]},...departure.legs]
  };
}

function selectRoute(id) {
  const option=routeOptions.find(item=>item.id===id);
  if(!option) return;
  selectedRoute=id;
  const {route}=option;
  for(const button of byId('routes').querySelectorAll('button[data-route]')){
    button.setAttribute('aria-pressed',String(button.dataset.route===id));
  }
  map.getSource('routes').setData(collection(routeOptions.flatMap(item=>{
    const line=feature('LineString',item.route.geometry.coordinates,{id:item.id,selected:item.id===id,colour:routeColours[item.id],indoor:false});
    return item.route.indoor?[line,feature('LineString',item.route.indoor,{id:item.id,selected:item.id===id,colour:routeColours[item.id],indoor:true})]:[line];
  })));
  const baseline=routeOptions[0].route;
  const extra=Math.round((route.duration-baseline.duration)/60);
  const timing=extra>0?'About '+extra+' min longer than standard.':extra<0?'About '+-extra+' min quicker than standard.':'Similar time to standard.';
  const note=id==='lower'?'Lower modelled proximity to potential odour sources. '+timing
    :id==='indoor'?'Includes a mapped indoor passage. Check opening and access before relying on it. Indoor odour is unassessed.':routeNote;
  byId('route-detail').textContent=[Math.max(1,Math.round(route.duration/60))+' min · '+Math.round(route.distance)+' m walking',note].filter(Boolean).join(' · ');
  const steps=route.legs.flatMap(leg=>leg.steps||[]).filter(step=>step.maneuver?.instruction);
  byId('steps').replaceChildren(...steps.map(step=>{
    const item=document.createElement('li');
    item.textContent=step.maneuver.instruction;
    return item;
  }));
  byId('directions').hidden=!steps.length;
}

function showRouteOptions(start,end,baseline,request) {
  const panel=byId('routes');
  panel.replaceChildren(...routeOptions.map(option=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.route=option.id;
    button.style.setProperty('--route-colour',routeColours[option.id]);
    button.textContent=option.label+' · '+Math.max(1,Math.round(option.route.duration/60))+' min';
    button.onclick=()=>selectRoute(option.id);
    return button;
  }));
  if(!routeOptions.some(option=>option.id==='indoor')){
    const button=document.createElement('button');
    button.type='button';
    button.textContent='Check indoor passage';
    button.onclick=async()=>{
      button.disabled=true;
      button.textContent='Checking indoor passage…';
      const route=await getIndoorRoute(start,end,baseline,request.signal).catch(()=>null);
      if(request.signal.aborted) return;
      if(!route){button.textContent='No usable indoor connection found';return;}
      routeOptions.push({id:'indoor',label:'Via Old College indoors',route});
      showRouteOptions(start,end,baseline,request);
      selectRoute('indoor');
    };
    panel.append(button);
  }
  selectRoute(selectedRoute);
}

async function updateRoute() {
  const source=map?.getSource('routes');
  if(!source) return;
  routeRequest?.abort();
  const request=new AbortController();
  routeRequest=request;
  routeOptions=[];
  byId('routes').replaceChildren();
  source.setData(collection([]));
  byId('directions').hidden=true;
  byId('route-detail').textContent='Calculating walking routes…';
  const {start,end}=endpoints;
  try {
    const baseline=await fetchWalkingRoute([start,end],request.signal);
    const {options,note}=await getRouteOptions(start,end,baseline,request.signal);
    if(request.signal.aborted) return;
    routeOptions=options;
    routeNote=note;
    selectedRoute=odourPreference.checked&&options.some(option=>option.id==='lower')?'lower':'standard';
    showRouteOptions(start,end,baseline,request);
  } catch {
    if(!request.signal.aborted) byId('route-detail').textContent='No walking route available. Move a pin to a nearby street or try again.';
  }
}
function renderFacilities() {
  for(const category of Object.keys(facilityColours)){
    const visibility=activeFacilities.has(category)?'visible':'none';
    for(const suffix of ['fill','outline']){
      const id='facility-'+category+'-'+suffix;
      if(map?.getLayer(id)) map.setLayoutProperty(id,'visibility',visibility);
    }
  }
}

function showFacility(feature) {
  const data=feature.properties;
  if(selectedFacility!==null) map.setFeatureState({source:'facilities',id:selectedFacility},{selected:false});
  selectedFacility=feature.id;
  map.setFeatureState({source:'facilities',id:selectedFacility},{selected:true});
  renderPlace(data.name,data.description+(data.boundary==='building'?' Highlight shows the building footprint.':' Box marks approximate location.'),
    data.reference||data.osm,data.reference?'University access information':'OpenStreetMap record');
}

for(const button of document.querySelectorAll('[data-place]')) {
  const category=button.dataset.place;
  button.style.setProperty('--facility-color',facilityColours[category]);
  button.onclick=()=>{
    const enabled=!activeFacilities.has(category);
    if(enabled) activeFacilities.add(category); else activeFacilities.delete(category);
    button.setAttribute('aria-pressed',String(enabled));
    renderFacilities();
    if(!enabled||!map?.getSource('facilities')) return;
    const matches=facilities.features.filter(feature=>activeFacilities.has(feature.properties.category));
    const points=matches.flatMap(feature=>feature.geometry.coordinates[0]);
    const visible=map.getBounds();
    if(points.some(point=>!visible.contains(point))){
      const bounds=points.reduce((result,point)=>result.extend(point),new mapboxgl.LngLatBounds());
      map.fitBounds(bounds,{padding:{top:105,right:Math.min(330,innerWidth*.27),bottom:130,left:Math.min(330,innerWidth*.27)},maxZoom:17});
    }
    const match=matches.find(feature=>feature.properties.category===category);
    if(category==='wellbeing'&&match) showFacility(match);
  };
}
function readSetting(key){
  try{return sessionStorage.getItem('senseway-'+key)||window.SENSEWAY_MAP?.[key]||'';}catch{return window.SENSEWAY_MAP?.[key]||'';}
}
function settings(){
  byId('dialog-content').innerHTML='<h2>Mapbox settings</h2><form class="config"><label>Public access token<input name="token" required pattern="pk[.].+" placeholder="pk.…"></label><label>Map style URL<input name="style" required placeholder="mapbox://styles/username/style-id"></label><button>Connect map</button></form>';
  const form=byId('dialog-content').querySelector('form');
  form.elements.token.value=readSetting('token');
  form.elements.style.value=readSetting('style');
  form.onsubmit=event=>{
    event.preventDefault();
    const style=form.elements.style.value.trim();
    if(!/^mapbox:\/\/styles\/[\w-]+\/[\w-]+$/.test(style)){
      form.elements.style.setCustomValidity('Use a Mapbox Studio style URL.');
      form.elements.style.reportValidity();
      return;
    }
    sessionStorage.setItem('senseway-token',form.elements.token.value.trim());
    sessionStorage.setItem('senseway-style',style);
    byId('dialog').close();
    loadMap();
  };
  form.elements.style.oninput=()=>form.elements.style.setCustomValidity('');
  byId('dialog').showModal();
}
function about(){
  byId('dialog-content').innerHTML='<h2>About Senseway</h2><p>A sensory map prototype for the University of Edinburgh. Use the preferences to show and hide map layers, and find a walking route by searching for places or dragging the route pins.</p><p>Walking directions come from Mapbox. The odour layer highlights places near potential sources identified from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Field observations are pending. Other sensory overlays are illustrative.</p>';
  byId('dialog').showModal();
}
byId('settings').onclick=settings;
byId('about').onclick=about;
byId('help').onclick=about;
const odourLayers=['smell','odour-outline','odour-points'];
function addOdourLayers(map) {
  for(const id of odourLayers) if(map.getLayer(id)) map.removeLayer(id);
  const source='senseway-odour-screening';
  map.addSource(source,{type:'geojson',data:new URL('senseway-odour.geojson?v=4',location.href).href,
    tolerance:0,attribution:'© OpenStreetMap contributors'});
  const area=['==',['get','kind'],'density'];
  map.addLayer({id:'smell',source,type:'fill',filter:area,paint:{'fill-color':['interpolate',['linear'],['get','score'],...odourRamp.flat()],'fill-opacity':0.82,'fill-antialias':false}});
  map.addLayer({id:'odour-outline',source,type:'line',filter:['==',['get','kind'],'boundary'],paint:{'line-color':'#257d79','line-width':1,'line-opacity':0.95}});
  map.addLayer({id:'odour-points',source,type:'circle',minzoom:17,filter:['==',['get','kind'],'source'],
    paint:{'circle-radius':2,'circle-color':'#217b75','circle-stroke-width':0.75,'circle-stroke-color':'#fff'}});
}
function viewModeControl() {
  let container, button, updateLabel;
  return {
    onAdd(activeMap) {
      container=document.createElement('div');
      container.className='mapboxgl-ctrl mapboxgl-ctrl-group senseway-view-control';
      button=document.createElement('button');
      button.type='button';
      button.setAttribute('aria-label','3D map view');
      const applyBuildings=enabled=>{
        if(activeMap.getStyle()?.imports?.some(item=>item.id==='basemap'&&item.url==='mapbox://styles/mapbox/standard')) {
          activeMap.setConfigProperty('basemap','show3dObjects',enabled);
        }
      };
      updateLabel=()=>{
        const is3D=activeMap.getPitch()>1;
        button.textContent=is3D?'2D':'3D';
        button.title=is3D?'Switch to 2D':'Switch to 3D';
        button.setAttribute('aria-pressed',String(is3D));
      };
      button.onclick=()=>{
        const enabled=activeMap.getPitch()<=1;
        applyBuildings(enabled);
        const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        activeMap.easeTo({pitch:enabled?52:0,duration:reducedMotion?0:420});
      };
      activeMap.on('pitchend',updateLabel);
      activeMap.once('load',()=>applyBuildings(activeMap.getPitch()>1));
      updateLabel();
      container.append(button);
      return container;
    },
    onRemove(activeMap) {
      activeMap.off('pitchend',updateLabel);
      container.remove();
    }
  };
}
const incidentDialog=byId('incident-dialog');
const incidentForm=byId('incident-form');
const incidentStatus=byId('incident-status');
const incidentGeolocate=byId('incident-geolocate');
const incidentLocationText=byId('incident-location-text');
const pickBanner=byId('incident-pick');
const incidentsURL=new URL('api/incidents',location.href);
const incidentDemo=location.hostname.endsWith('.github.io') || new URLSearchParams(location.search).get('demo')==='1';
const demoReportKey='senseway-demo-reports:'+incidentsURL.pathname;

function browserReports() {
  const reports=JSON.parse(localStorage.getItem(demoReportKey)||'[]');
  const current=reports.filter(report=>Date.parse(report.expiresAt)>Date.now());
  if(current.length!==reports.length) localStorage.setItem(demoReportKey,JSON.stringify(current));
  return current;
}
function demoIncidentRequest(url,options) {
  const reports=browserReports();
  const post=options?.method==='POST';
  const body=post?JSON.parse(options.body):null;
  const endpoint=new URL(url).pathname;
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
  if(endpoint===incidentsURL.pathname){
    if(!post) return json(reports.map(({photo,replies,authorToken,...report})=>({...report,hasPhoto:!!photo})));
    const {category,description,point,radius,durationMinutes,photo}=body;
    if(point[0]<-3.40||point[0]>-3.02||point[1]<55.85||point[1]>56) {
      return json({error:'Choose a location within the Edinburgh reporting area.'},400);
    }
    const id=crypto.randomUUID(),authorToken=crypto.randomUUID(),now=Date.now();
    reports.push({id,authorToken,category,description:description.trim(),point,radius,durationMinutes,photo,replies:[],
      createdAt:new Date(now).toISOString(),expiresAt:new Date(now+durationMinutes*60000).toISOString()});
    localStorage.setItem(demoReportKey,JSON.stringify(reports));
    return json({id,authorToken,durationMinutes},201);
  }
  const report=reports.find(item=>endpoint===incidentsURL.pathname+'/'+item.id+'/discussion');
  if(!report) return json({error:'This report has expired.'},404);
  if(!post) return json(report.replies);
  const reply={id:crypto.randomUUID(),message:body.message,createdAt:new Date().toISOString(),
    isReporter:body.authorToken===report.authorToken};
  report.replies.push(reply);
  localStorage.setItem(demoReportKey,JSON.stringify(reports));
  return json(reply,201);
}
async function fetchIncident(url,options) {
  if(!incidentDemo) return fetch(url,options);
  try {
    if(navigator.locks?.request) return await navigator.locks.request(demoReportKey,()=>demoIncidentRequest(url,options));
    return demoIncidentRequest(url,options);
  } catch(error) {
    const message=error.name==='QuotaExceededError'
      ?'Browser storage is full. Try again without a photo.'
      :'Browser storage is unavailable. Allow site storage to save demo reports.';
    return new Response(JSON.stringify({error:message}),{status:503,headers:{'Content-Type':'application/json'}});
  }
}
if(incidentDemo){
  incidentDialog.querySelector('p').textContent='Demo mode · Reports and discussion are saved in this browser only.';
  incidentForm.querySelector('[type="submit"]').textContent='Save demo report';
  byId('incident-success-title').textContent='Demo report saved';
  const label=document.createElement('p');
  label.textContent='Demo · This browser only';
  label.style.margin='4px 0 0';
  byId('community-legend').querySelector('strong').after(label);
}

let incidentPoint, pickingIncident=false, incidentRefresh=0, locationRequest=0;

function setIncidentPoint(lng,lat,label) {
  incidentPoint=[lng,lat];
  incidentLocationText.textContent=label+' · '+lat.toFixed(5)+', '+lng.toFixed(5);
}
function cancelLocationRequest() {
  locationRequest++;
  incidentGeolocate.disabled=false;
}
incidentDialog.addEventListener('close',cancelLocationRequest);
byId('incident-cancel').onclick=()=>{
  cancelLocationRequest();
  incidentForm.reset();
  incidentPoint=null;
  incidentLocationText.textContent='No location selected';
  cancelLocationRequest();
  incidentStatus.textContent='';
  incidentDialog.close();
};
incidentGeolocate.onclick=()=>{
  if(!navigator.geolocation) {
    incidentStatus.textContent='Current location is unavailable. Choose a location on the map.';
    return;
  }
  const request=++locationRequest;
  incidentGeolocate.disabled=true;
  incidentStatus.textContent='Finding your location…';
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(request!==locationRequest||!incidentDialog.open) return;
    incidentGeolocate.disabled=false;
    const {longitude,latitude}=coords;
    if(longitude< -3.40||longitude> -3.02||latitude<55.85||latitude>56) {
      incidentStatus.textContent='Your current location is outside the Edinburgh reporting area. Choose a point on the map.';
      return;
    }
    setIncidentPoint(longitude,latitude,'Current location');
    incidentStatus.textContent='';
  },error=>{
    if(request!==locationRequest||!incidentDialog.open) return;
    incidentGeolocate.disabled=false;
    incidentStatus.textContent=error.code===1
      ?'Location access is blocked. Allow access in your browser or choose a point on the map.'
      :'Could not get your current location. Try again or choose a point on the map.';
  },{timeout:10000,maximumAge:15000});
};

function finishIncidentPick(point) {
  pickingIncident=false;
  pickBanner.hidden=true;
  document.body.classList.remove('is-picking');
  map?.resize();
  if(point) setIncidentPoint(point.lng,point.lat,'Map location');
  incidentDialog.showModal();
}
const legendToggle=byId('legend-toggle');
legendToggle.onclick=()=>{
  const expanded=legendToggle.getAttribute('aria-expanded')==='true';
  legendToggle.setAttribute('aria-expanded',String(!expanded));
};
for(const id of ['report-incident','mobile-report']) {
  byId(id).onclick=()=>incidentDialog.showModal();
}
byId('incident-location').onclick=()=>{
  if(!map?.getSource('incidents')) {
    incidentStatus.textContent='Wait for the map to load before choosing a location.';
    return;
  }
  cancelLocationRequest();
  incidentStatus.textContent='';
  incidentDialog.close();
  pickingIncident=true;
  pickBanner.hidden=false;
  document.body.classList.add('is-picking');
  map.resize();
  map.getCanvas().focus({preventScroll:true});
};
pickBanner.querySelector('button').onclick=()=>finishIncidentPick();
document.addEventListener('keydown',event=>{
  if(pickingIncident && event.key==='Escape') finishIncidentPick();
});
async function incidentPhoto(file) {
  if(!file?.size) return null;
  if(file.size>15*1024*1024) throw Error('Choose a photo smaller than 15 MB.');
  const bitmap=await createImageBitmap(file).catch(()=>{throw Error('Choose a JPEG, PNG or WebP photo.');});
  try {
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const context=canvas.getContext('2d',{alpha:false});
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.77);
  } finally {
    bitmap.close();
  }
}
const durationChoice=incidentForm.elements.durationMinutes;
const customMinutes=incidentForm.elements.customMinutes;
function syncCustomDuration() {
  const enabled=durationChoice.value==='custom';
  byId('incident-custom-duration').hidden=!enabled;
  customMinutes.disabled=!enabled;
  customMinutes.required=enabled;
}
durationChoice.addEventListener('change',syncCustomDuration);
incidentForm.addEventListener('reset',()=>queueMicrotask(syncCustomDuration));
incidentForm.onsubmit=async event=>{
  event.preventDefault();
  if(!incidentPoint) {
    incidentStatus.textContent='Choose the incident location on the map.';
    return;
  }
  const button=incidentForm.querySelector('[type="submit"]');
  const fields=new FormData(incidentForm);
  const point=incidentPoint;
  cancelLocationRequest();
  button.disabled=true;
  byId('incident-cancel').disabled=true;
  incidentStatus.textContent=incidentDemo?'Saving…':'Sharing…';
  try {
    const photo=await incidentPhoto(fields.get('photo'));
    const response=await fetchIncident(incidentsURL,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({category:fields.get('category'),description:fields.get('description'),
        point,radius:Number(fields.get('radius')),durationMinutes:Number(fields.get('durationMinutes')==='custom'?fields.get('customMinutes'):fields.get('durationMinutes')),photo})});
    if(!response.headers.get('content-type')?.includes('application/json')) throw Error('The shared reporting service is unavailable on this site.');
    const result=await response.json();
    if(!response.ok) throw Error(result.error||'Could not share the report.');
    incidentAuthorToken(result.id,result.authorToken);
    incidentForm.reset();
    incidentPoint=null;
    byId('incident-location-text').textContent='No location selected';
    incidentStatus.textContent='';
    incidentDialog.close();
    const duration=new Intl.NumberFormat('en-GB',{style:'unit',unit:'minute',unitDisplay:'long'});
    byId('incident-success-detail').textContent='Your report is visible on the map for '+duration.format(result.durationMinutes)+'.';
    byId('incident-success').showModal();
    await refreshIncidents();
  } catch(error) {
    incidentStatus.textContent=error instanceof TypeError?'The shared reporting service is unavailable. Try again shortly.':error.message;
  } finally {
    button.disabled=false;
    byId('incident-cancel').disabled=false;
  }
};
const incidentDetail=byId('incident-detail');
const replyForm=byId('incident-reply-form');
const replyInput=byId('incident-reply');
const repliesList=byId('incident-replies');
const discussionStatus=byId('incident-discussion-status');
const incidentMarkers=new Map();
let currentIncidents=[], displayedIncident, discussionRequest=0, displayedReplies='';
const formatReportTime=value=>new Date(value).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
const incidentExpired=report=>Date.parse(report.expiresAt)<=Date.now();
const discussionURL=id=>incidentsURL.href+'/'+encodeURIComponent(id)+'/discussion';

function updateIncidentCountdown() {
  if(!displayedIncident || !incidentDetail.open) return;
  const remaining=Math.max(0,Math.ceil((Date.parse(displayedIncident.expiresAt)-Date.now())/1000));
  const minutes=Math.floor(remaining/60), seconds=remaining%60;
  byId('incident-detail-countdown').textContent=remaining
    ? 'Estimated time remaining · '+minutes+'m '+String(seconds).padStart(2,'0')+'s'
    : 'Estimated duration ended';
  replyForm.hidden=remaining===0;
}
function openIncident(report) {
  displayedIncident=report;
  byId('incident-detail-title').textContent=report.category;
  byId('incident-detail-meta').textContent='Community report · '+report.radius+' m radius · Reported '+formatReportTime(report.createdAt);
  const description=byId('incident-detail-description');
  description.textContent=report.description;
  description.hidden=!report.description;
  const photo=byId('incident-detail-photo');
  photo.hidden=!report.hasPhoto;
  photo.removeAttribute('src');
  if(report.hasPhoto) {
    const url=incidentDemo?browserReports().find(item=>item.id===report.id)?.photo
      :incidentsURL.href+'/'+encodeURIComponent(report.id)+'/photo';
    if(url) photo.src=url;
    else photo.hidden=true;
  }
  replyForm.reset();
  repliesList.replaceChildren();
  displayedReplies='';
  discussionStatus.textContent='Loading discussion…';
  incidentDetail.showModal();
  updateIncidentCountdown();
  refreshDiscussion();
}
function showReplies(replies) {
  const signature=replies.map(reply=>reply.id).join(',');
  if(signature!==displayedReplies || !repliesList.childNodes.length) {
    displayedReplies=signature;
    const messages=replies.map(reply=>{
      const item=document.createElement('article');
      const byline=document.createElement('strong');
      byline.textContent=(reply.isReporter?'Reporter':'Community member')+' · '+formatReportTime(reply.createdAt);
      const content=document.createElement('p');
      content.textContent=reply.message;
      item.append(byline,content);
      return item;
    });
    repliesList.replaceChildren(...messages);
    repliesList.scrollTop=repliesList.scrollHeight;
  }
}
async function refreshDiscussion() {
  const report=displayedIncident;
  if(!incidentDetail.open||!report||incidentExpired(report)) return;
  const request=++discussionRequest;
  try {
    const response=await fetchIncident(discussionURL(report.id));
    if(!response.ok) throw Error('Discussion unavailable.');
    const replies=await response.json();
    if(request!==discussionRequest||!incidentDetail.open) return;
    showReplies(replies);
    discussionStatus.textContent=replies.length?'':'No messages yet.';
  } catch {
    if(request===discussionRequest&&incidentDetail.open) discussionStatus.textContent='Discussion unavailable. Retrying shortly.';
  }
}
incidentDetail.addEventListener('close',()=>{displayedIncident=null;discussionRequest++;});
function incidentAuthorToken(id,value) {
  try {
    const key='senseway-incident-author:'+id;
    if(value) localStorage.setItem(key,value);
    return localStorage.getItem(key);
  } catch { return null; }
}
replyForm.onsubmit=async event=>{
  event.preventDefault();
  const report=displayedIncident, message=replyInput.value.trim();
  if(!report||incidentExpired(report)||!message) return;
  const button=replyForm.querySelector('button');
  button.disabled=true;
  try {
    const response=await fetchIncident(discussionURL(report.id),{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({message,authorToken:incidentAuthorToken(report.id)})});
    const data=await response.json();
    if(!response.ok) throw Error(data.error||'Could not send your message.');
    if(displayedIncident!==report) return;
    replyInput.value='';
    await refreshDiscussion();
  } catch(error) {
    if(displayedIncident===report) discussionStatus.textContent=error.message;
  } finally {
    button.disabled=false;
  }
};
function renderIncidents() {
  const source=map?.getSource('incidents');
  if(!source) return;
  const live=currentIncidents.filter(report=>!incidentExpired(report));
  const ids=new Set(live.map(report=>report.id));
  for(const [id,marker] of incidentMarkers) {
    if(ids.has(id)) continue;
    marker.remove();
    incidentMarkers.delete(id);
  }
  for(const report of live) {
    if(incidentMarkers.has(report.id)) continue;
    const button=document.createElement('button');
    button.type='button';
    button.className='incident-map-marker';
    button.style.setProperty('--incident-colour',incidentColours[report.category]||incidentColours.Other);
    button.setAttribute('role','button');
    button.setAttribute('aria-label','Open '+report.category.toLowerCase()+' report');
    button.textContent='!';
    button.onclick=event=>{
      if(pickingIncident) return;
      event.stopPropagation();
      if(!incidentExpired(report)) openIncident(report);
    };
    incidentMarkers.set(report.id,new mapboxgl.Marker({element:button}).setLngLat(report.point).addTo(map));
  }
  source.setData(collection(live.map(({point,radius,id,category})=>{
    const ring=Array.from({length:32},(_,i)=>offset(point,radius*Math.cos(i*Math.PI/16),radius*Math.sin(i*Math.PI/16)));
    ring.push(ring[0]);
    return feature('Polygon',[ring],{id,colour:incidentColours[category]||incidentColours.Other});
  })));
  currentIncidents=live;
}
async function refreshIncidents() {
  const source=map?.getSource('incidents');
  if(!source) return;
  const refresh=++incidentRefresh;
  try {
    const response=await fetchIncident(incidentsURL,{headers:{Accept:'application/json'}});
    if(!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
    const reports=await response.json();
    if(refresh!==incidentRefresh || source!==map?.getSource('incidents')) return;
    currentIncidents=reports;
    renderIncidents();
  } catch { /* Retry on the next refresh. */ }
}
function addIncidentLayers(activeMap) {
  activeMap.addSource('incidents',{type:'geojson',data:collection([])});
  activeMap.addLayer({id:'incident-fill',source:'incidents',type:'fill',
    paint:{'fill-color':['get','colour'],'fill-opacity':0.25}});
  activeMap.addLayer({id:'incident-outline',source:'incidents',type:'line',
    paint:{'line-color':['get','colour'],'line-width':1.5,'line-dasharray':[2,2]}});
  activeMap.on('click',event=>{
    if(pickingIncident) finishIncidentPick(event.lngLat);
  });
  activeMap.on('click','incident-fill',event=>{
    if(pickingIncident || incidentDialog.open || incidentDetail.open) return;
    const report=currentIncidents.find(item=>item.id===event.features[0].properties.id);
    if(report&&!incidentExpired(report)) openIncident(report);
  });
  renderIncidents();
  refreshIncidents();
}
byId('incident-success').addEventListener('close',()=>document.querySelector(matchMedia('(max-width:760px)').matches?'#mobile-report':'#report-incident').focus());
setInterval(()=>{
  refreshIncidents();
  refreshDiscussion();
},10000);
setInterval(()=>{
  updateIncidentCountdown();
  if(currentIncidents.some(incidentExpired)) renderIncidents();
},1000);

function loadMap(){
  const token=readSetting('token'),style=readSetting('style');
  if(!token||!style){byId('map-status').textContent='Connect your Monochrome style in Settings to enable the live map.';return;}
  if(!window.mapboxgl){byId('map-status').textContent='Mapbox could not load. Check your internet connection.';return;}
  routeRequest?.abort();
  for(const request of Object.values(searchRequests)) request.abort();
  markers={};
  for(const marker of incidentMarkers.values()) marker.remove();
  incidentMarkers.clear();
  if(map) map.remove();
  byId('map-status').textContent='Loading the map…';
  map=new mapboxgl.Map({container:'map',accessToken:token,style,center:centre,zoom:16.2,pitch:0,projection:'mercator'});
  map.addControl(new mapboxgl.NavigationControl({showCompass:true}),'bottom-right');
  map.addControl(viewModeControl(),'bottom-right');
  map.addControl(new mapboxgl.ScaleControl(),'bottom-left');
  map.on('error',()=>{byId('map-status').textContent='A map resource could not load. Check the style and public token in Settings.';});
  map.on('load',()=>{
    const zoneLocations={noise:[-3.18868,55.94572],light:[-3.18922,55.94582],open:[-3.18904,55.94541],access:[-3.18978,55.94526]};
    for(const [key,point] of Object.entries(zoneLocations)){
      map.addSource(key,{type:'geojson',data:collection([feature('Polygon',[rectangle(point,24,16)])])});
      map.addLayer({id:key,type:'fill',source:key,paint:{'fill-color':colours[key],'fill-opacity':0.45}});
      map.on('click',key,event=>{
      if(pickingIncident) return;
        new mapboxgl.Popup().setLngLat(event.lngLat).setText(names[key]+' · Illustrative map layer').addTo(map);
      });
    }
    addOdourLayers(map);
    map.on('click','smell',event=>{
      if(pickingIncident) return;
      new mapboxgl.Popup().setLngLat(event.lngLat).setText('Potential odour area · Field checks pending').addTo(map);
    });
    map.on('click','odour-points',event=>{
      if(pickingIncident) return;
      const {name,position}=event.features[0].properties;
      const label=position==='mapped entrance'?'Mapped entrance':'Mapped location';
      new mapboxgl.Popup().setLngLat(event.lngLat).setText([name,label,'Potential odour source'].filter(Boolean).join(' · ')).addTo(map);
    });
    selectedFacility=null;
    map.addSource('facilities',{type:'geojson',data:facilities,attribution:'© OpenStreetMap contributors'});
    for(const [category,colour] of Object.entries(facilityColours)){
      const fill='facility-'+category+'-fill';
      const filter=['==',['get','category'],category];
      const selected=['boolean',['feature-state','selected'],false];
      map.addLayer({id:fill,type:'fill',source:'facilities',filter,paint:{'fill-color':colour,'fill-opacity':['case',selected,0.52,0.28]}});
      map.addLayer({id:'facility-'+category+'-outline',type:'line',source:'facilities',filter,paint:{'line-color':colour,'line-width':['case',selected,3,2]}});
      map.on('click',fill,event=>{if(!pickingIncident) showFacility(event.features[0]);});
    }
    renderFacilities();
    map.addSource('routes',{type:'geojson',data:collection([])});
    map.addLayer({id:'selected-route',type:'line',source:'routes',filter:['==',['get','indoor'],false],layout:{'line-cap':'round','line-join':'round','line-sort-key':['case',['get','selected'],1,0]},paint:{'line-color':['get','colour'],'line-width':['case',['get','selected'],6,4],'line-opacity':['case',['get','selected'],1,0.8]}});
    map.addLayer({id:'indoor-route',type:'line',source:'routes',filter:['==',['get','indoor'],true],layout:{'line-cap':'round'},paint:{'line-color':'#fff','line-width':3,'line-dasharray':[1,1.5]}});
    map.on('click','selected-route',event=>{
      if(pickingIncident) return;
      const next=event.features.find(item=>item.properties.id!==selectedRoute)||event.features[0];
      selectRoute(next.properties.id);
    });
    markers=Object.fromEntries(Object.entries(endpoints).map(([key,point])=>{
      const marker=new mapboxgl.Marker({draggable:true,color:key==='start'?'#169287':'#405d70'}).setLngLat(point).addTo(map);
      marker.getElement().setAttribute('aria-label',key==='start'?'Starting point':'Destination');
      marker.on('dragend',()=>setEndpoint(key,marker.getLngLat()));
      return [key,marker];
    }));
    addIncidentLayers(map);
    byId('map-status').textContent='Search for places or drag the pins to adjust your route.';
    updateRoute();
    sync();
  });
}
const playerPanel = byId('intro-player');
const filmFrame = byId('film-frame');
const playIntro = byId('play-intro');

playIntro.onclick = () => {
  const player = document.createElement('iframe');
  player.title = 'Senseway project film';
  player.src = 'https://www.youtube-nocookie.com/embed/_Qjrs-C9Efc?autoplay=1&playsinline=1';
  player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  player.allowFullscreen = true;
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  filmFrame.replaceChildren(player);
  playerPanel.hidden = false;
  playIntro.hidden = true;
  byId('close-film').focus();
  playerPanel.requestFullscreen?.().catch(() => {});
};

function closeFilm() {
  if (playerPanel.hidden) return;
  if (document.fullscreenElement === playerPanel) document.exitFullscreen().catch(() => {});
  filmFrame.replaceChildren();
  playerPanel.hidden = true;
  playIntro.hidden = false;
  playIntro.focus();
}

byId('close-film').onclick = closeFilm;
playerPanel.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) closeFilm();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !playerPanel.hidden) closeFilm();
});

const viewParams = new URLSearchParams(location.search);
const mapAnchors = ['#map-view', '#navigation', '#preferences'];
const skipFilm = viewParams.get('intro') !== 'video' &&
  (viewParams.get('view') === 'map' || mapAnchors.includes(location.hash));
if (!skipFilm) {
  byId('project-intro').hidden = false;
  byId('watch-film').href = '#project-intro';
}
byId('map-app').hidden = false;
sync();
loadMap();
