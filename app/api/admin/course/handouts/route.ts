import {createHash,randomUUID} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';
import type {SupabaseClient} from '@supabase/supabase-js';
import {requireAdminContext} from '@/lib/admin/authorization';
import {handoutBucket,handoutPath,maxHandoutBytes,validPdf} from '@/lib/course/handout';

export async function POST(req:NextRequest){
 const fail=(error:string,status=400)=>NextResponse.json({error},{status});
 if(req.headers.get('origin')!==req.nextUrl.origin)return fail('請從課程管理頁上傳',403);
 const {admin}=await requireAdminContext('/admin/course');
 const db=admin as SupabaseClient;
 const size=Number(req.headers.get('content-length'));
 if(!Number.isInteger(size)||size<=0||size>maxHandoutBytes||req.headers.get('content-type')!=='application/pdf')return fail('請選擇 4 MB 以內的 PDF');
 const {data:lesson}=await db.from('course_lessons').select('id').eq('id',req.nextUrl.searchParams.get('lesson')).maybeSingle();
 if(!lesson)return fail('找不到單元');
 const title=req.nextUrl.searchParams.get('title')?.trim().slice(0,160);
 if(!title)return fail('請填寫講義名稱');
 const bytes=new Uint8Array(await req.arrayBuffer());
 if(bytes.length!==size||!validPdf(bytes))return fail('請確認 PDF 格式及檔案完整性');
 const digest=createHash('sha256').update(bytes).digest('hex');
 const {data:existing,error:lookup}=await db.from('lesson_handouts').select('id').eq('lesson_id',lesson.id).eq('digest',digest).maybeSingle();
 if(lookup)return fail('無法檢查講義紀錄',500);
 if(existing)return fail('相同內容已存在，請直接選用歷史講義',409);
 const id=randomUUID(),path=handoutPath(lesson.id,id);
 const bucket=admin.storage.from(handoutBucket);
 const {error}=await bucket.upload(path,bytes,{contentType:'application/pdf',upsert:false});
 if(error)return fail('上傳未完成，原講義仍然保留',502);
 const {error:save}=await db.from('lesson_handouts').insert({id,lesson_id:lesson.id,title,bytes:size,digest});
 if(save){
  // Retain the immutable object on ambiguous commit failures.
  return fail('無法確認寫入，請重新整理檢查紀錄',503);
 }
 return NextResponse.json({success:true});
}
