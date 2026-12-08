"use client"
import Link from "next/link"
import {useEffect,useState} from "react"
import {ArrowLeft} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card"
import {OrderFilesTest} from "./OrderFilesTest"
type Detail={id:string;order_number:string|null;customer_name:string|null;product_name:string|null;salesperson_name:string|null;sales_user_code:string|null;order_date:string|null}
export function OrderDetailScreen({id,permissions,getAccessToken}:{id:string;permissions:string[];getAccessToken:()=>string|null}){
 const [detail,setDetail]=useState<Detail|null>(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState("")
 useEffect(()=>{
  const ctl=new AbortController();let active=true
  setDetail(null);setLoading(true);setError("")
  void fetch("/api/orders/detail?"+new URLSearchParams({id}),{cache:"no-store",credentials:"same-origin",signal:ctl.signal})
   .then(async r=>{if(!r.ok)throw Error("detail failed");const d=await r.json();if(d.order?.id!==id)throw Error("invalid data");if(active)setDetail(d.order)})
   .catch(()=>{if(active)setError("受注情報が見つからないか、閲覧権限がありません。")})
   .finally(()=>{if(active)setLoading(false)})
  return()=>{active=false;ctl.abort()}
 },[id])
 return <main className="min-h-screen bg-background p-4 sm:p-6"><div className="max-w-7xl mx-auto space-y-6">
  <Button variant="outline" asChild><Link prefetch={false} href="/orders"><ArrowLeft className="mr-2 size-4"/>受注一覧へ戻る</Link></Button>
  <Card><CardHeader><CardTitle>案件情報</CardTitle></CardHeader><CardContent>
   {loading?<p role="status">取得中...</p>:error?<p role="alert" className="text-destructive">{error}</p>:detail&&<div className="grid grid-cols-1 md:grid-cols-2 gap-6">{[["受注番号",detail.order_number],["顧客名",detail.customer_name],["案件名",detail.product_name],["担当者",detail.salesperson_name??detail.sales_user_code],["受注日",detail.order_date?.replace(/^(\d{4})-(\d{2})-(\d{2}).*$/,(_,y,m,d)=>`${y}年${Number(m)}月${Number(d)}日`)]].map(([label,value])=><div key={label}><p className="text-sm text-muted-foreground">{label}</p><p className="font-semibold break-all">{value??"-"}</p></div>)}</div>}
  </CardContent></Card>
  {detail?.id===id&&permissions.includes("file.read")&&<OrderFilesTest orderId={id} canUpload={permissions.includes("file.upload")} getAccessToken={getAccessToken}/>}
  <p className="text-xs text-muted-foreground">テスト環境・完全削除・通知停止中</p>
 </div></main>
}
