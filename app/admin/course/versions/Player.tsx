'use client';
import dynamic from 'next/dynamic';
const Player=dynamic(()=>import('@mux/mux-player-react'),{ssr:false});
export default function Preview({id,token,start}:{id:string;token:string;start:number}){
 return <Player key={id+":"+start} startTime={start} playbackId={id} tokens={{playback:token}}/>;
}
