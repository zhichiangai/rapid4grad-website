import type {Workspace} from '@/components/workspace/ResearchDesk';

export function exampleWorkspace():Workspace {
  return {
    limit:10,preferences:null,actions:[],entries:[],
    projects:[{id:'sample',icon:'◈',color:'cyan',title:'比較兩篇文獻的核心觀點',goal:'準備下一次討論',archived:false}],
    meetings:[{id:'sample-meeting',project:null,meeting_at:'',summary:'確認研究方向與下一步',status:'example'}],
  };
}

export function demoChange(data:Workspace,op:string,input:object):Workspace{
  const item=Object.fromEntries(Object.entries(input));
  const next=structuredClone(data);
  const id=item.id || crypto.randomUUID();
  const now=new Date().toISOString();
  switch(op){
    case 'preferences':
      next.preferences={graduated:false,reminders:false,...next.preferences,...item} as Workspace['preferences'];
      break;
    case 'notifications':
      if(!next.preferences)throw Error('missing preferences');
      Object.assign(next.preferences,item);
      if(next.preferences.graduated)next.preferences.reminders=false;
      break;
    case 'project':{
      const current=next.projects.find(p=>p.id===id);
      if(current)Object.assign(current,item);
      else next.projects.push({id,title:item.title,icon:item.icon||'◈',color:item.color||'cyan',goal:item.goal||'',archived:false});
      if(next.projects.filter(p=>!p.archived).length>next.limit)throw Error('project_limit');
      break;
    }
    case 'delete_project':
      next.projects=next.projects.filter(p=>p.id!==id);
      next.entries=next.entries.filter(e=>e.project!==id);
      for(const m of next.meetings)if(m.project===id)m.project=null;
      break;
    case 'meeting':{
      const meeting=next.meetings.find(m=>m.id===id);
      if(meeting)Object.assign(meeting,item);
      else next.meetings.unshift({id,project:item.project??null,meeting_at:item.meeting_at,summary:item.summary||'',status:'scheduled'});
      break;
    }
    case 'delete_meeting':
      next.meetings=next.meetings.filter(m=>m.id!==id);
      break;
    case 'delete_entry':
      next.entries=next.entries.filter(e=>e.id!==id);
      break;
    case 'entry':{
      if(item.url&&!/^https?:\/\//i.test(item.url))throw Error('invalid URL');
      const entry=next.entries.find(e=>e.id===id);
      if(entry){
        if(entry.kind==='paper'){
          const {state,journal,details,manuscript,submitted,due}=entry;
          entry.history.unshift({at:now,state,journal,details,manuscript,submitted,due});
        }
        Object.assign(entry,item);
      }else next.entries.push({id,created_at:now,at:now,history:[],state:'todo',url:'',details:'',journal:'',manuscript:'',due:'',submitted:'',title:item.title,kind:item.kind,project:item.project,...item});
      break;
    }
    default: throw Error('unsupported demo operation');
  }
  return next;
}
