import { ComponentType, Ref, useEffect, useMemo, useRef, useState } from 'react'
import { StyleProp, View, ViewStyle } from 'react-native'
import { WebView, WebViewMessageEvent, WebViewProps } from 'react-native-webview'
import { Drop, money } from '@/lib/api'
import { C } from '@/constants/theme'

// A real, worldwide street map (OpenStreetMap data served by OpenFreeMap, drawn with MapLibre).
// Zoomed out it is a globe you can spin; zoomed in it is accurate down to the street.
// No API key is needed, so it works for anyone, anywhere.

// The package's class typings don't line up with this React version, so give it a plain component type.
const Web = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>

export type MapCommand =
  | { name: 'locate' | 'world'; n: number }
  | { name: 'fly'; lat: number; lng: number; zoom: number; n: number }

export type MapPin = { id: string; lat: number; lng: number; label: string; live: boolean }
type Props = {
  drops: Drop[]
  me?: { lat: number; lng: number } | null
  /** Show the walk from you to this drop, like a parcel tracker. */
  focusId?: string
  /** Turn the globe slowly until someone touches it. */
  spin?: boolean
  interactive?: boolean
  onOpen?: (id: string) => void
  onState?: (s: 'ready' | 'error', detail?: string) => void
  /** Called when the map stops moving, with the point in the middle of the screen. */
  onCenter?: (c: { lat: number; lng: number; zoom: number }) => void
  /** Change n to run it again: fly to your spot, back out to the globe, or fly to a place. */
  command?: MapCommand
  style?: StyleProp<ViewStyle>
}

export function WorldMap({
  drops,
  me,
  focusId,
  spin = true,
  interactive = true,
  onOpen,
  onState,
  onCenter,
  command,
  style,
}: Props) {
  const web = useRef<WebView>(null)
  const [ready, setReady] = useState(false)
  const pins: MapPin[] = useMemo(
    () =>
      drops.map((d) => ({
        id: d.id,
        lat: d.lat,
        lng: d.lng,
        label: money(d.valueEach, d.vs),
        live: d.status === 'live',
      })),
    [drops],
  )
  const data = JSON.stringify({
    pins,
    me: me ? { lat: me.lat, lng: me.lng } : null,
    focusId: focusId ?? null,
    spin,
    interactive,
  })
  // The page is built once; later changes are pushed in so the map never reloads.
  const html = useMemo(() => page(data), [])

  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.dropUpdate && window.dropUpdate(${data}); true;`)
  }, [data, ready])

  useEffect(() => {
    if (!ready || !command) return
    const js =
      command.name === 'fly'
        ? `window.dropFly && window.dropFly(${Number(command.lng)},${Number(command.lat)},${Number(command.zoom)}); true;`
        : `window.${command.name === 'locate' ? 'dropLocate' : 'dropWorld'} && window.${command.name === 'locate' ? 'dropLocate' : 'dropWorld'}(); true;`
    web.current?.injectJavaScript(js)
  }, [command?.n, ready])

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data)
      if (m.type === 'ready') {
        setReady(true)
        onState?.('ready')
        console.log('[map] ready')
      } else if (m.type === 'error') {
        onState?.('error', m.detail)
        console.log('[map] error', m.detail)
      } else if (m.type === 'open' && typeof m.id === 'string') onOpen?.(m.id)
      else if (m.type === 'center' && Number.isFinite(m.lat) && Number.isFinite(m.lng)) onCenter?.({ lat: m.lat, lng: m.lng, zoom: m.zoom })
    } catch {}
  }

  return (
    <View
      style={[{ overflow: 'hidden', backgroundColor: '#0B0B0C' }, style]}
      pointerEvents={interactive ? 'auto' : 'none'}
    >
      <Web
        ref={web}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://drop.local/' }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        // Only map files may load inside the view; any other link is ignored.
        onShouldStartLoadWithRequest={(r) => r.url.startsWith('https://drop.local') || r.url === 'about:blank'}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  )
}

function page(initial: string) {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body,#map{margin:0;height:100%;width:100%;background:radial-gradient(circle at 50% 45%,#2a1a10 0%,#0b0b0c 70%);font-family:-apple-system,Roboto,sans-serif}
.pin{display:flex;align-items:center;gap:5px;padding:5px 9px 5px 5px;border-radius:16px;background:${C.ink};color:#fff;font-weight:800;font-size:12px;box-shadow:0 4px 12px rgba(0,0,0,.35);white-space:nowrap;cursor:pointer;border:2px solid #fff}
.pin i{width:14px;height:14px;border-radius:7px;background:${C.orange};display:block}
.pin.empty{opacity:.55}.pin.empty i{background:#8B8B92}
.pin.focus{background:${C.orange};transform:scale(1.15)}.pin.focus i{background:#fff}
.me{width:16px;height:16px;border-radius:8px;background:${C.ink};border:3px solid #fff;box-shadow:0 0 0 6px rgba(255,106,26,.35)}
.maplibregl-ctrl-attrib{font-size:9px}
</style></head><body><div id="map"></div>
<script>
var S=${initial};
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
var isReady=false;
window.onerror=function(m){if(!isReady)console.log('map page error',m)};
var tried=0;
// Newest MapLibre (globe view) first; phones with an old built-in web view get MapLibre 1, a flat world map.
var LIBS=[['https://cdn.jsdelivr.net/npm/maplibre-gl@5/dist/maplibre-gl.js','https://cdn.jsdelivr.net/npm/maplibre-gl@5/dist/maplibre-gl.css'],['https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js','https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css'],['https://cdn.jsdelivr.net/npm/maplibre-gl@1.15.3/dist/maplibre-gl.js','https://cdn.jsdelivr.net/npm/maplibre-gl@1.15.3/dist/maplibre-gl.css']];
function next(){ if(window.maplibregl){boot();return}
  if(tried>=LIBS.length){post({type:'error',detail:'map library did not load'});return}
  var l=LIBS[tried++];var c=document.createElement('link');c.rel='stylesheet';c.href=l[1];document.head.appendChild(c);
  var s=document.createElement('script');s.src=l[0];s.onload=next;s.onerror=next;document.head.appendChild(s)}
function boot(){
  var start=S.me?[S.me.lng,S.me.lat]:[10,15];
  var map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:start,zoom:S.focusId?13:1.4,attributionControl:{compact:true},interactive:S.interactive,renderWorldCopies:false});
  var markers={},meMarker=null,touched=false,spinning=false;
  var styled=false;
  function onStyle(){ if(styled)return; styled=true;
    try{map.setProjection({type:'globe'})}catch(e){}
    try{map.setSky({'atmosphere-blend':['interpolate',['linear'],['zoom'],0,1,5,1,7,0]})}catch(e){}
    map.addSource('walk',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:'walk',type:'line',source:'walk',paint:{'line-color':'${C.orange}','line-width':4,'line-dasharray':[1.2,1.4]},layout:{'line-cap':'round'}});
    // Extra borders for states, local governments and districts as you zoom in.
    try{ if(map.getSource('openmaptiles')){
      map.addLayer({id:'drop-admin',type:'line',source:'openmaptiles','source-layer':'boundary',minzoom:4,
        filter:['all',['>=',['get','admin_level'],4],['<=',['get','admin_level'],8],['!=',['get','maritime'],1]],
        paint:{'line-color':'rgba(255,106,26,0.55)','line-width':['interpolate',['linear'],['zoom'],4,0.6,10,1.6],'line-dasharray':[3,2]}});
    } }catch(e){}
    draw(true);isReady=true;post({type:'ready'});sendCenter();
  }
  map.on('style.load',onStyle);map.on('load',onStyle);
  setTimeout(function(){if(!isReady)post({type:'error',detail:'map timed out'})},25000);
  map.on('error',function(e){if(!isReady)console.log('map error',e&&e.error&&e.error.message)});
  ['mousedown','touchstart','wheel','dragstart'].forEach(function(ev){map.on(ev,function(){touched=true})});
  function spinStep(){ if(!S.spin||touched||S.focusId||map.getZoom()>3){spinning=false;return}
    spinning=true;var c=map.getCenter();c.lng-=6;map.easeTo({center:c,duration:1000,easing:function(n){return n}});}
  function sendCenter(){var c=map.getCenter();post({type:'center',lat:c.lat,lng:c.lng,zoom:map.getZoom()})}
  map.on('moveend',function(){if(spinning)spinStep();else sendCenter()});
  // Tap anywhere to zoom in there: world, country, state, local government, street.
  var markerTap=false;
  map.on('click',function(e){ if(!S.interactive)return; if(markerTap){markerTap=false;return}
    touched=true;spinning=false;var z=map.getZoom();var nz=z<3?5:z<5.5?7.5:z<8?10.5:z<11?13.5:z<14?16:Math.min(18,z+1.5);
    map.flyTo({center:e.lngLat,zoom:nz,duration:1400}) });
  function draw(first){
    var seen={};
    S.pins.forEach(function(p){seen[p.id]=1;var m=markers[p.id];
      var cls='pin'+(p.live?'':' empty')+(p.id===S.focusId?' focus':'');
      if(!m){var el=document.createElement('div');el.innerHTML='<i></i><span></span>';el.onclick=function(ev){ev.stopPropagation();markerTap=true;setTimeout(function(){markerTap=false},400);post({type:'open',id:p.id})};
        m=markers[p.id]=new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat([p.lng,p.lat]).addTo(map)}
      m.getElement().className=cls;m.getElement().querySelector('span').textContent=p.label;m.setLngLat([p.lng,p.lat]);});
    Object.keys(markers).forEach(function(k){if(!seen[k]){markers[k].remove();delete markers[k]}});
    if(S.me){ if(!meMarker){var d=document.createElement('div');d.className='me';meMarker=new maplibregl.Marker({element:d}).setLngLat([S.me.lng,S.me.lat]).addTo(map)} else meMarker.setLngLat([S.me.lng,S.me.lat]) }
    var f=S.focusId&&S.pins.filter(function(p){return p.id===S.focusId})[0];
    var src=map.getSource('walk');
    if(src) src.setData({type:'FeatureCollection',features:(f&&S.me)?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[S.me.lng,S.me.lat],[f.lng,f.lat]]}}]:[]});
    if(first){
      if(f&&S.me){map.fitBounds([[Math.min(f.lng,S.me.lng),Math.min(f.lat,S.me.lat)],[Math.max(f.lng,S.me.lng),Math.max(f.lat,S.me.lat)]],{padding:70,maxZoom:17,duration:0})}
      else if(f){map.jumpTo({center:[f.lng,f.lat],zoom:15})}
      else setTimeout(spinStep,600);
    }
  }
  window.dropUpdate=function(n){var hadMe=!!S.me;S=n;draw(false);
    if(!hadMe&&S.me&&!S.focusId&&!touched){touched=true;map.flyTo({center:[S.me.lng,S.me.lat],zoom:3.2,duration:2500})}};
  window.dropLocate=function(){if(S.me){touched=true;map.flyTo({center:[S.me.lng,S.me.lat],zoom:15,duration:2200})}};
  window.dropFly=function(lng,lat,z){touched=true;spinning=false;map.flyTo({center:[lng,lat],zoom:z,duration:2200})};
  window.dropWorld=function(){touched=false;map.flyTo({zoom:1.4,duration:1800});setTimeout(spinStep,1900)};
}
next();
</script></body></html>`
}
