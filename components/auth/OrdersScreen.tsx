"use client"
import Link from "next/link"
import {useEffect,useRef,useState} from "react"
import {Plus,Download} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from "@/components/ui/table"
import {defaultFilters,type OrderFilters,type SortKey} from "@/lib/order-filters"

type Row={id:string;order_number:string|null;customer_name:string|null;product_name:string|null;sales_user_code:string|null;salesperson_name:string|null;order_date:string|null}
type Sales={user_code:string;name:string}
const sortCols:[SortKey,string][]=[["order_number","受注番号"],["customer_name","顧客名"],["product_name","案件名"],["order_date","受注日"]]
export function OrdersScreen({permissions}:{permissions:string[]}){
 const [draft,setDraft]=useState<OrderFilters>({...defaultFilters})
 const [filters,setFilters]=useState<OrderFilters>({...defaultFilters})
 const [page,setPage]=useState(1)
 const [rows,setRows]=useState<Row[]>([])
 const [sales,setSales]=useState<Sales[]>([])
 const [total,setTotal]=useState(0)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState("")
 const [exporting,setExporting]=useState(false)
 const csv=useRef<AbortController|null>(null)
 useEffect(()=>()=>csv.current?.abort(),[])
 useEffect(()=>{
  const ctl=new AbortController();let active=true
  setLoading(true);setRows([]);setError("")
  void fetch("/api/orders/page?"+new URLSearchParams({...filters,page:String(page)}),{cache:"no-store",credentials:"same-origin",signal:ctl.signal})
   .then(async r=>{
    if(!r.ok)throw Error("read failed")
    const d=await r.json()
    if(!Array.isArray(d.orders)||!Array.isArray(d.salespeople)||!Number.isSafeInteger(d.total))throw Error("invalid data")
    if(active){setRows(d.orders);setSales(d.salespeople);setTotal(d.total);if(page>Math.max(1,Math.ceil(d.total/20)))setPage(Math.max(1,Math.ceil(d.total/20)))}
   }).catch(()=>{if(active){setTotal(0);setError("受注一覧を取得できません。")}}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false;ctl.abort()}
 },[filters,page])
 function sort(key:SortKey){setFilters(f=>({...f,sort:key,dir:f.sort===key&&f.dir==="asc"?"desc":"asc"}));setPage(1)}
 async function exportCsv(){
  if(csv.current||!permissions.includes("order.export"))return
  const ctl=new AbortController();csv.current=ctl;setExporting(true);setError("")
  try{
   const r=await fetch("/api/orders/export",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(filters),credentials:"same-origin",cache:"no-store",signal:ctl.signal})
   if(!r.ok)throw Error(r.status===422?"検索条件を絞り込んでください（上限5,000件または3MiB）。":"CSV出力に失敗しました。")
   const blob=await r.blob();if(ctl.signal.aborted)return
   const url=URL.createObjectURL(blob)
   try{const a=document.createElement("a");a.href=url;a.download="order-test.csv";document.body.appendChild(a);a.click();a.remove()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
  }catch(e){if(!ctl.signal.aborted)setError(e instanceof Error?e.message:"CSV出力に失敗しました。")}
  finally{if(csv.current===ctl)csv.current=null;if(!ctl.signal.aborted)setExporting(false)}
 }
 const pages=Math.max(1,Math.ceil(total/20))
 const numbers=Array.from(new Set([1,pages,...[page-2,page-1,page,page+1,page+2].filter(n=>n>=1&&n<=pages)])).sort((a,b)=>a-b)
 const canCreate=permissions.includes("order.create")&&permissions.includes("customer.search")&&permissions.includes("salesperson.read")
 const sortHead=(key:SortKey,label:string)=><button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={()=>sort(key)}>{label} {filters.sort!==key?"↕":filters.dir==="asc"?"↑":"↓"}</button>
 return <main className="min-h-screen bg-background p-4 sm:p-6"><div className="mx-auto max-w-7xl space-y-6">
  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><h1 className="text-2xl font-bold">受注一覧</h1><p className="text-sm text-muted-foreground">{loading?"取得中...":`全${total}件中 ${total===0?0:(page-1)*20+1}〜${Math.min(page*20,total)}件を表示`}</p></div>
  <div className="flex flex-wrap gap-2">{canCreate&&<Button asChild><Link prefetch={false} href="/"><Plus className="mr-2 size-4"/>新規受注登録</Link></Button>}{permissions.includes("order.export")&&<Button variant="outline" disabled={exporting||loading} onClick={()=>void exportCsv()}><Download className="mr-2 size-4"/>{exporting?"出力中...":"CSVダウンロード"}</Button>}</div></div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  <Card><CardHeader><CardTitle>検索条件</CardTitle></CardHeader><CardContent>
   <form className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5" onSubmit={e=>{e.preventDefault();setFilters({...draft,sort:filters.sort,dir:filters.dir});setPage(1)}}>
    {([["orderNumber","受注番号"],["customerName","顧客名"],["productName","案件名"]] as const).map(([key,label])=><div className="space-y-1" key={key}><label htmlFor={key} className="text-sm font-medium">{label}</label><Input id={key} value={draft[key]} maxLength={100} onChange={e=>setDraft(d=>({...d,[key]:e.target.value}))} placeholder={label+"で検索"}/></div>)}
    <div className="space-y-1"><label htmlFor="salesUserCode" className="text-sm font-medium">担当者</label><select id="salesUserCode" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={draft.salesUserCode} onChange={e=>setDraft(d=>({...d,salesUserCode:e.target.value}))}><option value="">すべて</option>{sales.map(s=><option key={s.user_code} value={s.user_code}>{s.name}</option>)}</select></div>
    <div className="flex items-end gap-2"><Button className="flex-1" type="submit">検索</Button><Button className="flex-1" variant="outline" type="button" onClick={()=>{setDraft({...defaultFilters});setFilters({...defaultFilters});setPage(1)}}>解除</Button></div>
   </form>
  </CardContent></Card>
  <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>受注データ</CardTitle><Button type="button" size="sm" variant={filters.sort==="created_at"&&filters.dir==="desc"?"default":"outline"} onClick={()=>{setFilters(f=>({...f,sort:"created_at",dir:"desc"}));setPage(1)}}>最新登録順</Button></div></CardHeader><CardContent>
   {loading?<p role="status" className="py-8 text-center text-sm">取得中...</p>:rows.length===0?<p className="py-8 text-center text-sm text-muted-foreground">受注データがありません</p>:<div className="overflow-x-auto"><Table><TableHeader><TableRow>{sortCols.slice(0,3).map(([k,l])=><TableHead key={k}>{sortHead(k,l)}</TableHead>)}<TableHead>担当者</TableHead><TableHead>{sortHead("order_date","受注日")}</TableHead></TableRow></TableHeader><TableBody>{rows.map(row=><TableRow key={row.id}><TableCell><Link prefetch={false} href={"/orders/"+encodeURIComponent(row.id)} className="font-mono text-primary hover:underline">{row.order_number??"-"}</Link></TableCell><TableCell>{row.customer_name??"-"}</TableCell><TableCell>{row.product_name??"-"}</TableCell><TableCell>{row.salesperson_name??row.sales_user_code??"-"}</TableCell><TableCell className="whitespace-nowrap">{row.order_date?.replaceAll("-","/")??"-"}</TableCell></TableRow>)}</TableBody></Table></div>}
   <div className="mt-6 flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-muted-foreground">ページ {page} / {pages}</p><div className="flex flex-wrap items-center gap-2"><Button variant="outline" disabled={loading||page<=1} onClick={()=>setPage(p=>p-1)}>前へ</Button>{numbers.map((n,i)=><span key={n} className="flex items-center gap-2">{i>0&&n-numbers[i-1]>1&&<span>...</span>}<Button variant={n===page?"default":"outline"} disabled={loading} onClick={()=>setPage(n)}>{n}</Button></span>)}<Button variant="outline" disabled={loading||page>=pages} onClick={()=>setPage(p=>p+1)}>次へ</Button></div></div>
  </CardContent></Card>
  <p className="text-xs text-muted-foreground">テスト環境・通知停止中</p>
 </div></main>
}
