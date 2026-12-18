import { NextRequest,NextResponse } from 'next/server';
import { createV2AdminClient,createV2Client } from '@/lib/supabase/server';
import {verifiedHandout} from '@/lib/course/verified-handout';
import { requireAdminContext } from '@/lib/admin/authorization';
import type {SupabaseClient} from '@supabase/supabase-js';

export async function GET(req:NextRequest){
 const lid=req.nextUrl.searchParams.get('lesson');
 const preview=req.nextUrl.searchParams.get('preview');
 const denied=()=>new NextResponse('講義不存在或無觀看權限',{status:404});
 if(!lid)return denied();
 let id;
 if(preview){
  const {admin}=await requireAdminContext('/admin/course');
  const {data}=await (admin as SupabaseClient).from('lesson_handouts').select('id').eq('lesson_id',lid).eq('id',preview).maybeSingle();
  id=data?.id;
 }else{
  const db=await createV2Client() as SupabaseClient;
  const {data}=await db.from('course_lessons').select('handout_id').eq('id',lid).eq('is_published',true).maybeSingle();
  id=data?.handout_id;
 }
 if(!id)return denied();
 const data=await verifiedHandout(createV2AdminClient() as SupabaseClient,lid,id);
 if(!data)return denied();
 return new NextResponse(data,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="handout.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
