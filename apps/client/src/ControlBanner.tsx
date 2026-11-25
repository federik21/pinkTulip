import React from 'react';

export type ControlTab = 'phase' | 'spells' | 'evocations' | 'quests' | 'events' | 'mages';
const tabs: {id: ControlTab; label: string; dock: boolean}[] = [
 {id:'phase',label:'Phase',dock:true},
 {id:'spells',label:'Active spells',dock:true},
 {id:'evocations',label:'Evocations',dock:true},
 {id:'quests',label:'Quests',dock:true},
 {id:'events',label:'Events',dock:true},
 {id:'mages',label:'Mages',dock:false},
];

type Props = {
 selected: ControlTab;
 phase: React.ReactNode;
 spells: React.ReactNode;
 evocations: React.ReactNode;
 quests: React.ReactNode;
 events: React.ReactNode;
 mages: React.ReactNode;
 floating?: boolean;
 onClose?: () => void;
};

// Navigation lives in the bottom dock, so the dashboard only shows the selected panel plus a Close button.
export function ControlBanner({selected,phase,spells,evocations,quests,events,mages,floating=false,onClose}: Props) {
 const panels:Record<ControlTab,React.ReactNode>={phase,spells,evocations,quests,events,mages};
 const title=tabs.find(tab=>tab.id===selected)?.label??'Controls';
 // The tree stays mounted so panel state survives; it is only visible when opened from the bottom bar.
 return <div className="control-banner-slot" hidden={!floating}><section id="lodge-controls" className={`control-banner${floating?' is-floating':''}`} aria-label="Lodge controls" onKeyDown={event=>{if(floating&&event.key==='Escape'){event.preventDefault();onClose?.();}}}>
  <div className="control-banner-heading"><span className="eyebrow">{title}</span><button type="button" className="back-to-map" aria-label="Close controls" title="Minimize to the map" onClick={onClose}><span aria-hidden="true">✕ </span>Close</button></div>
  {tabs.map(tab=><div className="control-panel" role="region" aria-label={tab.label} id={`controls-panel-${tab.id}`} tabIndex={0} hidden={selected!==tab.id} key={tab.id}>{panels[tab.id]}</div>)}
 </section></div>;
}

export function QuickAccess({selected,expanded,chronicleOpen,onSelect,onChronicle,readyQuests=0,questIds=[],evocationDue=false,phaseIcon='❖',phaseDue=false}:{selected:ControlTab;expanded:boolean;chronicleOpen:boolean;onSelect:(tab:ControlTab)=>void;onChronicle:()=>void;readyQuests?:number;questIds?:string[];evocationDue?:boolean;phaseIcon?:string;phaseDue?:boolean}) {
 const icons:Record<ControlTab,string>={phase:phaseIcon,spells:'✧',evocations:'☠',quests:'◇',events:'✺',mages:'☻'};
 const phaseWaiting=phaseDue&&!(expanded&&selected==='phase');
 // A quest id that was not held on the previous render is newly received; the mark clears once the Quests tab is opened.
 const previousQuestIds=React.useRef<string[]|null>(null);
 const [newQuests,setNewQuests]=React.useState(0);
 const questKey=questIds.join('|');
 React.useEffect(()=>{
  const previous=previousQuestIds.current;
  previousQuestIds.current=questIds;
  if(!previous)return;
  const fresh=questIds.filter(id=>!previous.includes(id)).length;
  if(fresh>0)setNewQuests(count=>count+fresh);
 },[questKey]);
 const questsOpen=expanded&&selected==='quests';
 React.useEffect(()=>{if(questsOpen&&newQuests>0)setNewQuests(0);},[questsOpen,newQuests]);
 const newQuestWaiting=newQuests>0&&!questsOpen;
 return <nav className="quick-access" aria-label="Quick access">
    {tabs.filter(tab=>tab.dock).map(tab=><button type="button" key={tab.id} data-quick-tab={tab.id} aria-label={`Open ${tab.label.toLowerCase()}`} aria-describedby={tab.id==='quests'&&readyQuests?'quest-ready-status':undefined} title={tab.id==='quests'&&readyQuests?`${readyQuests} completed quest${readyQuests===1?'':'s'} · free reward ready on your turn`:tab.id==='quests'&&newQuestWaiting?'You received a new quest':tab.id==='evocations'&&evocationDue?'An evocation activation is waiting for you':tab.id==='phase'&&phaseWaiting?'This phase has something for you to do':undefined} aria-controls="lodge-controls" aria-expanded={expanded&&selected===tab.id} className={expanded&&selected===tab.id?'selected':''} onClick={()=>onSelect(tab.id)}><span className="quick-access-icon" aria-hidden="true">{icons[tab.id]}{tab.id==='quests'&&readyQuests>0&&<span className="quest-notification">{readyQuests}</span>}{tab.id==='quests'&&newQuestWaiting&&<span className="evocation-dot new-quest-dot" data-testid="new-quest-dot"></span>}{tab.id==='evocations'&&evocationDue&&<span className="evocation-dot" data-testid="evocation-due-dot"></span>}{tab.id==='phase'&&phaseWaiting&&<span className="evocation-dot" data-testid="phase-due-dot"></span>}</span><small>{tab.label}</small></button>)}
  <button type="button" aria-label="Open Chronicle" aria-controls="chronicle-drawer" aria-expanded={chronicleOpen} aria-haspopup="dialog" onClick={onChronicle}><span aria-hidden="true">☰</span><small>Chronicle</small></button>
    <span id="quest-ready-status" className="visually-hidden" role="status">{readyQuests>0?`${readyQuests} completed, unsolved quest${readyQuests===1?'':'s'}. Free reward available during your turn.`:''}</span>
    <span className="visually-hidden" role="status">{newQuestWaiting?'You received a new quest.':''}</span>
    <span className="visually-hidden" role="status">{evocationDue?'An evocation activation is waiting for you.':''}</span>
 </nav>;
}