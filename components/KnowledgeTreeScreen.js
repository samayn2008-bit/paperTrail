import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Circle, Defs, G, LinearGradient, RadialGradient, Stop, Rect, Path, Text as SvgText } from 'react-native-svg';
import { getGraphPaper, getCitationLinks } from '../services/openalex';
import { createGraph, mergePage, visit, connectionStatus } from '../graph/citationGraph.mjs';

function ExpansionControls({ graph, id, busy, onExpand }) {
    return ['citing', 'references'].map(direction => {
      const status = connectionStatus(graph, id, direction);
      if (!status.hasMore) return null;
      const key = `${id}:${direction}`;
      const loading = !!busy[key];
      const title = `Show More ${direction === 'citing' ? 'Citations' : 'References'}`;
      const count = status.remaining === null ? '' : ` (${status.remaining.toLocaleString()} remaining)`;
      return <Pressable key={key} accessibilityRole="button" accessibilityLabel={title+count}
        accessibilityState={{disabled:loading,busy:loading}} disabled={loading}
        onPress={()=>onExpand(id,direction)} style={({pressed})=>[styles.moreButton,pressed&&styles.morePressed]}>
        <View style={[styles.moreIcon,direction==='citing'?styles.citingIcon:styles.referenceIcon]}>
          {loading?<ActivityIndicator size="small" color="#614837"/>:<Text style={styles.plus}>+</Text>}
        </View>
        <View style={styles.moreText}>
          <Text style={styles.sheetAction}>{loading?'Loading…':title}</Text>
          {status.remaining!==null&&<Text style={styles.remaining}>{status.remaining.toLocaleString()} remaining</Text>}
        </View>
      </Pressable>;
    });
  }

export default function KnowledgeTreeScreen() {
  const { id: routeId } = useLocalSearchParams();
  const startId = Array.isArray(routeId) ? routeId[0] : routeId;
  const [graph, setGraph] = useState(null);
  const graphRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [focused, setFocused] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState({});
  const [attempt, setAttempt] = useState(0);
  const [growth, setGrowth] = useState({ids:[],nodeIds:[],progress:1});
  const pending = useRef(new Map());
  const generation = useRef(0);
  const frame = useRef(null);
  const growthFrame = useRef(null);
  const camera = useRef({x:0,y:0,scale:1});
  const geometry = useRef({scale:1,width:1024,height:1230});
  const gesture = useRef(null);
  const tap = useRef({started:0,last:0,moved:false,multiple:false});
  const [renderCamera, setRenderCamera] = useState({x:0,y:0,scale:1});
  const commit = (value) => { graphRef.current=value; setGraph(value); };
  const animateGrowth = (ids, nodeIds) => {
    cancelAnimationFrame(growthFrame.current);
    const started=Date.now();
    const tick=()=>{ const progress=Math.min(1,(Date.now()-started)/450);setGrowth({ids,nodeIds,progress});if(progress<1)growthFrame.current=requestAnimationFrame(tick); };
    tick();
  };
  async function expand(id, direction) {
    const key=`${id}:${direction}`;
    const current=graphRef.current;
    if (!current?.nodes[id] || pending.current.has(key)) return;
    const page=current.pages[key];
    if (!connectionStatus(current,id,direction).hasMore) return;
    const epoch=generation.current;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),20000);
    pending.current.set(key,controller);
    setBusy(v=>({...v,[key]:true}));setError('');
    try {
      const result=await getCitationLinks(current.nodes[id].paper,direction,controller.signal,page?.next);
      if(epoch!==generation.current)return;
      const before=graphRef.current;
      const next=mergePage(before,id,direction,result);
      commit(next);
      animateGrowth(Object.keys(next.edges).filter(k=>!before.edges[k]), Object.keys(next.nodes).filter(k=>!before.nodes[k]));
    } catch(failure) {
      if(epoch===generation.current)setError(controller.signal.aborted?'Loading timed out. Try again.':failure.message);
    } finally {
      clearTimeout(timeout);
      if(epoch===generation.current){pending.current.delete(key);setBusy(v=>({...v,[key]:false}));}
    }
  }
  useEffect(()=>{
    const epoch=++generation.current;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),20000);
    // Reset transient UI for a new route or an explicit retry.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    commit(null);setSelected(null);setFocused(null);setError('');setBusy({});
    camera.current={x:0,y:0,scale:1};setRenderCamera({...camera.current});
    if(startId) getGraphPaper(startId,controller.signal).then(paper=>{
      if(epoch!==generation.current)return;
      commit(createGraph(paper));setFocused(paper.id);
      return Promise.all([expand(paper.id,'references'),expand(paper.id,'citing')]);
    }).catch(failure=>{if(epoch===generation.current)setError(controller.signal.aborted?'Loading timed out. Try again.':failure.message);}).finally(()=>clearTimeout(timeout));
    // Cleanup intentionally invalidates the current request generation and aborts its registry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return ()=>{generation.current++;controller.abort();clearTimeout(timeout);pending.current.forEach(c=>c.abort());pending.current.clear();cancelAnimationFrame(frame.current);cancelAnimationFrame(growthFrame.current);};
    // A route change starts a new exploration; expanding and selecting do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[startId,attempt]);

  function clamp(candidate) {
    const g=geometry.current;
    const viewWidth=g.width/g.scale, viewHeight=g.height/g.scale;
    const left=(1024-viewWidth)/2, top=(1230-viewHeight)/2;
    const nodes=Object.values(graphRef.current?.nodes||{});
    const minX=Math.min(140,...nodes.map(n=>n.x-n.radius))-40;
    const maxX=Math.max(880,...nodes.map(n=>n.x+n.radius))+40;
    const minY=Math.min(100,...nodes.map(n=>n.y-n.radius))-40;
    const maxY=Math.max(1140,...nodes.map(n=>n.y+n.radius))+40;
    const ax=left-minX*candidate.scale,bx=left+viewWidth-maxX*candidate.scale;
    const ay=top-minY*candidate.scale,by=top+viewHeight-maxY*candidate.scale;
    return {...candidate,x:Math.max(Math.min(ax,bx),Math.min(Math.max(ax,bx),candidate.x)),y:Math.max(Math.min(ay,by),Math.min(Math.max(ay,by),candidate.y))};
  }
  function zoomBy(factor) {
    cancelAnimationFrame(frame.current);
    const old = camera.current;
    const scale = Math.max(0.4, Math.min(5, old.scale * factor));
    const ratio = scale / old.scale;
    camera.current = clamp({x:512-(512-old.x)*ratio,y:615-(615-old.y)*ratio,scale});
    setRenderCamera({...camera.current});
  }
  function focus(id) {
    const node=graphRef.current?.nodes[id];if(!node)return;
    cancelAnimationFrame(frame.current);setFocused(id);
    const from={...camera.current};
    const target={x:512-node.x*from.scale,y:615-node.y*from.scale,scale:from.scale};
    const started=Date.now();
    const tick=()=>{const t=Math.min(1,(Date.now()-started)/280);const eased=1-(1-t)**3;camera.current={x:from.x+(target.x-from.x)*eased,y:from.y+(target.y-from.y)*eased,scale:from.scale};setRenderCamera({...camera.current});if(t<1)frame.current=requestAnimationFrame(tick);};tick();
  }
  // PanResponder stores these callbacks; it invokes them only for touch events.
  // eslint-disable-next-line react-hooks/refs
  const [panResponder]=useState(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>false,
    onMoveShouldSetPanResponder:(event,g)=>event.nativeEvent.touches.length>1||Math.abs(g.dx)+Math.abs(g.dy)>6,
    onPanResponderGrant:()=>{cancelAnimationFrame(frame.current);gesture.current=null;tap.current.moved=true;},
    onPanResponderMove:(event,g)=>{
      const touches=event.nativeEvent.touches;
      const distance=touches.length>1?Math.hypot(touches[0].pageX-touches[1].pageX,touches[0].pageY-touches[1].pageY):0;
      const previous=gesture.current;
      if(previous && previous.count===touches.length){
        const old=camera.current;
        if(distance && previous.distance){const scale=Math.max(.4,Math.min(5,old.scale*distance/previous.distance));const ratio=scale/old.scale;camera.current=clamp({x:512-(512-old.x)*ratio,y:615-(615-old.y)*ratio,scale});}
        else camera.current=clamp({...old,x:old.x+(g.dx-previous.dx)/geometry.current.scale,y:old.y+(g.dy-previous.dy)/geometry.current.scale});
        setRenderCamera({...camera.current});
      }
      gesture.current={dx:g.dx,dy:g.dy,distance,count:touches.length};
    },
    onPanResponderRelease:()=>{gesture.current=null;},
    onPanResponderTerminate:()=>{gesture.current=null;},
  }));
  function select(id){setSelected(id);setExpanded(false);setError('');commit(visit(graphRef.current,id));}
  const paper=graph?.nodes[selected]?.paper;
  const connected=new Set(selected?[selected]:[]);
  Object.values(graph?.edges||{}).forEach(e=>{if(e.source===selected||e.target===selected){connected.add(e.source);connected.add(e.target);}});
  const expansionTarget = selected || graph?.original;
  return <View style={styles.container}>
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 1024 1230" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#C7A181"/><Stop offset="0.48" stopColor="#F0D9B6"/><Stop offset="0.72" stopColor="#F5DFC0"/><Stop offset="1" stopColor="#E5A28A"/></LinearGradient>
        <RadialGradient id="light" cx="50%" cy="44%" rx="60%" ry="52%"><Stop offset="0" stopColor="#FFF1D1" stopOpacity="0.78"/><Stop offset="1" stopColor="#FFF1D1" stopOpacity="0"/></RadialGradient>
      </Defs>
      <Rect width="1024" height="1230" fill="url(#sand)"/><Rect width="1024" height="1230" fill="url(#light)"/>
    </Svg>
    <View style={styles.treeViewport} {...panResponder.panHandlers}
      onTouchStart={event=>{tap.current.started=Date.now();tap.current.moved=false;tap.current.multiple=event.nativeEvent.touches.length>1;}}
      onTouchEnd={()=>{
        const now=Date.now();
        if(tap.current.moved||tap.current.multiple||now-tap.current.started>250){tap.current.last=0;return;}
        if(now-tap.current.last<300){const old=camera.current;const scale=Math.min(5,old.scale*1.45);const ratio=scale/old.scale;camera.current=clamp({x:512-(512-old.x)*ratio,y:615-(615-old.y)*ratio,scale});setRenderCamera({...camera.current});tap.current.last=0;}else tap.current.last=now;
      }} onLayout={({nativeEvent:{layout}})=>{geometry.current={...layout,scale:Math.min(layout.width/1024,layout.height/1230)||1};}}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1024 1230" preserveAspectRatio="xMidYMid meet">
        <G transform={`translate(${renderCamera.x} ${renderCamera.y}) scale(${renderCamera.scale})`}>
          {graph && <Path d="M512 805 C512 725 514 680 512 610" stroke="#70442D" strokeWidth="12" fill="none" strokeLinecap="round"/>}
          {Object.values(graph?.edges||{}).map(edge=>{
            const active=edge.source===selected||edge.target===selected;
            const growing=growth.ids.includes(edge.id);
            return <Path key={edge.id} d={edge.path} stroke={graph.trail[edge.id]?'#BD913C':edge.color} strokeWidth={active?edge.width+1.5:edge.width} fill="none" strokeLinecap="round" opacity={selected&&!active?0.25:1} strokeDasharray={growing&&growth.progress<1?'2400 2400':undefined} strokeDashoffset={growing?2400*(1-Math.min(1,growth.progress*1.5)):0}/>;
          })}
          {Object.values(graph?.nodes||{}).map(node=>{
            const isOriginal=node.paper.id===graph.original;
            const isSelected=node.paper.id===selected;
            const fresh=growth.nodeIds.includes(node.paper.id);
            return <G key={node.paper.id} opacity={(selected&&!connected.has(node.paper.id)?0.4:1)*(fresh?Math.min(1,growth.progress*2):1)}>
              <Circle cx={node.x} cy={node.y} r={node.radius+9} fill="transparent" onPress={()=>select(node.paper.id)} accessibilityLabel={node.paper.title}/>
              <Circle cx={node.x} cy={node.y} r={node.radius} fill={node.color} stroke={isSelected?'#E9BA49':isOriginal?'#F5D36C':focused===node.paper.id?'#D5BB87':'none'} strokeWidth={isOriginal||isSelected?4:2} onPress={()=>select(node.paper.id)}/>
              {renderCamera.scale>=1.6 && <SvgText x={node.x} y={node.y+node.radius+16} textAnchor="middle" fontSize="11" fill="#3D3026">{node.paper.title.slice(0,renderCamera.scale>2.5?55:24)}{node.paper.title.length>24?'…':''} · {node.paper.year||'—'}</SvgText>}
            </G>;
          })}
        </G>
      </Svg>
    </View>
    <Text pointerEvents="none" numberOfLines={1} adjustsFontSizeToFit style={styles.pageTitle}>Knowledge Tree</Text>
    <View style={styles.zoomButtons}>
      {[true,false].map(zoomIn => <Pressable key={String(zoomIn)}
        accessibilityRole="button" accessibilityLabel={zoomIn?'Zoom in':'Zoom out'}
        disabled={zoomIn?renderCamera.scale>=5:renderCamera.scale<=0.4}
        onPress={()=>zoomBy(zoomIn?1.25:0.8)}
        style={({pressed})=>[styles.zoomButton,{opacity:pressed||(zoomIn?renderCamera.scale>=5:renderCamera.scale<=0.4)?0.4:1}]}>
        <Svg width={24} height={24} viewBox="0 0 24 24" pointerEvents="none">
          <Circle cx={10} cy={10} r={7} fill="none" stroke="#614837" strokeWidth={1.8}/>
          <Path d="M15 15 L21 21 M6.5 10 H13.5" stroke="#614837" strokeWidth={1.8} strokeLinecap="round"/>
          {zoomIn&&<Path d="M10 6.5 V13.5" stroke="#614837" strokeWidth={1.8} strokeLinecap="round"/>}
        </Svg>
      </Pressable>)}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Search papers" style={styles.menuButton} onPress={()=>router.replace('/research')}><Text style={styles.searchIcon}>⌕</Text></Pressable>
    {graph&&<View style={styles.controls}>
      <Pressable onPress={()=>focus(graph.original)}><Text style={styles.sheetAction}>Recenter</Text></Pressable>
      {graph.history.length>1&&<Pressable onPress={()=>{const previous=graph.history[graph.history.length-2];commit({...graph,history:graph.history.slice(0,-1)});setSelected(previous);focus(previous);}}><Text style={styles.sheetAction}>Previous paper</Text></Pressable>}
      {Object.values(busy).some(Boolean)&&<ActivityIndicator color="#614837"/>}
    </View>}
    {graph&&!paper&&<View style={styles.expansionFooter}>
      <Text numberOfLines={1} style={styles.expansionCaption}>{graph.nodes[expansionTarget].paper.title}</Text>
      <ExpansionControls graph={graph} id={expansionTarget} busy={busy} onExpand={expand}/>
      {!connectionStatus(graph,expansionTarget,'citing').hasMore&&!connectionStatus(graph,expansionTarget,'references').hasMore&&<Text style={styles.remaining}>All available connections loaded</Text>}
    </View>}
    {!graph&&<View style={styles.statusBox}>
      {!startId?<Text>Open a paper to explore its Knowledge Tree.</Text>:error?<><Text>{error}</Text><Pressable onPress={()=>setAttempt(v=>v+1)}><Text style={styles.sheetAction}>Retry</Text></Pressable></>:<ActivityIndicator color="#614837"/>}
    </View>}
    {error&&graph&&!paper&&<Text style={styles.status}>{error} Tap the starting paper to retry loading its connections.</Text>}
    {paper&&<View style={[styles.paperSheet,{maxHeight:expanded?'65%':'40%'}]}>
      <View style={styles.sheetHeader}><Pressable onPress={()=>setExpanded(v=>!v)}><Text style={styles.sheetAction}>{expanded?'Less':'More details'}</Text></Pressable><Pressable onPress={()=>setSelected(null)}><Text style={styles.sheetAction}>Close</Text></Pressable></View>
      <ScrollView contentContainerStyle={{gap:10,paddingBottom:12}}>
        <Text style={styles.sheetTitle}>{paper.title}</Text>
        <Text>{paper.authors.join(', ')||'Authors unavailable'}</Text>
        <Text>{paper.year||'Year unavailable'} · {paper.citationCount.toLocaleString()} citations · {paper.references.length} references</Text>
        <Text numberOfLines={expanded?undefined:3}>{paper.abstract||'No abstract available.'}</Text>
        <ExpansionControls graph={graph} id={selected} busy={busy} onExpand={expand}/>
        <Pressable onPress={()=>{if(paper.sourceUrl)Linking.openURL(paper.sourceUrl).catch(()=>setError('Could not open this paper.'));else router.push({pathname:'/paper/[id]',params:{id:paper.id.split('/').pop()}});}}><Text style={styles.sheetAction}>Open Paper</Text></Pressable>
        <Pressable onPress={()=>focus(selected)}><Text style={styles.sheetAction}>Focus on Paper</Text></Pressable>
        {!!error&&<Text accessibilityRole="alert">{error}</Text>}
      </ScrollView>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  expansionFooter:{position:'absolute',top:'83%',bottom:12,left:20,right:20,justifyContent:'center'},
  expansionCaption:{fontSize:12,color:'#625047',marginBottom:4},
  moreButton:{flexDirection:'row',alignItems:'center',gap:10,minHeight:48,paddingVertical:4},
  morePressed:{opacity:0.6},
  moreIcon:{width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#A78C6B'},
  citingIcon:{backgroundColor:'rgba(52,117,109,0.12)'},
  referenceIcon:{backgroundColor:'rgba(168,90,43,0.12)'},
  plus:{fontSize:23,color:'#614837',lineHeight:27},
  moreText:{flex:1},
  remaining:{fontSize:12,color:'#625047',marginTop:2},
  controls:{position:'absolute',top:'79%',left:20,right:20,flexDirection:'row',gap:20,alignItems:'center'},
  statusBox:{position:'absolute',top:'30%',left:24,right:24,alignItems:'center',gap:12},
  sheetHeader:{flexDirection:'row',justifyContent:'space-between'},
  container:{flex:1,backgroundColor:'#E9C7A7',overflow:'hidden'},
  treeViewport:{position:'absolute',top:'12%',bottom:'22%',left:0,right:0,overflow:'hidden',borderWidth:1,borderColor:'#000000'},
  menuButton:{position:'absolute',top:50,right:18,width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(245,223,192,0.58)'},
  zoomButtons:{position:'absolute',top:50,left:8,flexDirection:'row',gap:10},
  zoomButton:{width:40,height:44,borderRadius:20,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(245,223,192,0.58)'},
  pageTitle:{position:'absolute',top:65,left:102,right:102,textAlign:'center',fontFamily:'Slab Serif',fontSize:20,fontWeight:'600',color:'#000000',letterSpacing:0.4},
  searchIcon:{fontSize:28,color:'#614837'},
  status:{position:'absolute',top:120,left:20,right:20,textAlign:'center',color:'#614837'},
  loading:{position:'absolute',top:130,alignSelf:'center'},
  paperSheet:{position:'absolute',left:14,right:14,bottom:16,padding:18,gap:8,borderRadius:18,backgroundColor:'#FFF1D1'},
  sheetTitle:{fontSize:18,fontWeight:'700',color:'#292D28'},
  sheetAction:{color:'#614837',fontWeight:'600'},
});
