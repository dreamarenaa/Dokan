import {useState} from 'react';
import {CircleHelp, ChevronDown, ChevronUp} from 'lucide-react';

export default function TextEntries({entries,icon:EntryIcon=CircleHelp,defaultFirstExpanded=false}: {entries: Array<{id:number;title:string;body:string}>;icon?:typeof CircleHelp;defaultFirstExpanded?:boolean}) {
  const [expanded, setExpanded] = useState<number|null>(defaultFirstExpanded&&entries.length?entries[0].id:null);
  return <div className="chsf-entry-list">{entries.map(entry => <div className="chsf-entry" key={entry.id}>
    <button type="button" aria-expanded={expanded===entry.id} className="chsf-entry-trigger" onClick={()=>setExpanded(x=>x===entry.id?null:entry.id)}>
      <span className="chsf-entry-title"><span className="chsf-entry-bullet" aria-hidden="true">●</span>{entry.title}</span>
      {expanded===entry.id?<ChevronUp size={17}/>:<ChevronDown size={17}/>}
    </button>
    {expanded===entry.id && <p className="chsf-entry-body">{entry.body}</p>}
  </div>)}</div>;
}

