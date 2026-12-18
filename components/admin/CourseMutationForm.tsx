'use client';

import {useEffect,useRef,type ComponentPropsWithoutRef,type ReactNode} from 'react';
import {useFormStatus} from 'react-dom';

function Fields({children,lock,className}:{children:ReactNode;lock:{current:boolean};className?:string}){
  const {pending}=useFormStatus();
  useEffect(()=>{
    if(!pending)lock.current=false;
  },[pending,lock]);
  return <>
    <fieldset className={'min-w-0 '+(className??'')} disabled={pending} aria-busy={pending}>
      {children}
    </fieldset>
    {pending&&<p className="mt-2 text-sm text-cyan-200" role="status">正在儲存，請稍候…</p>}
  </>;
}

type Props=Pick<ComponentPropsWithoutRef<'form'>,'action'|'className'|'children'> & {fieldsClassName?:string};
export default function CourseMutationForm({action,className,fieldsClassName,children}:Props){
  const lock=useRef(false);
  return <form action={action} className={className} onSubmitCapture={event=>{
    // React constructs FormData after capture. Do not disable the submitter until then.
    if(lock.current)event.preventDefault();
    else lock.current=true;
  }}>
    <Fields lock={lock} className={fieldsClassName}>{children}</Fields>
  </form>;
}
