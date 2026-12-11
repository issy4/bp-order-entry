"use client"
import Link from "next/link"

import { useState, useEffect, useRef } from "react"
import { format } from "date-fns"
import { ja } from "date-fns/locale"
import { CalendarIcon, Search, CheckIcon, Loader2, Upload, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { uploadOrderAttachment, validOrderFile } from "@/lib/order-attachment-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Field, FieldLabel, FieldGroup, FieldError } from "@/components/ui/field"

interface Customer {
  id: string
  customer_code: string | null
  customer_name: string
}

interface SalesPerson {
  id: string
  user_code: string
  name: string
}

interface FormData {
  orderNumber: string
  customerId: string
  customerCode: string
  customerName: string
  productName: string
  salespersonId: string
  deliveryDate: Date | undefined
  attachments: File[]
}

interface FormErrors {
  orderNumber?: string
  customerCode?: string
  productName?: string
  salespersonId?: string
  deliveryDate?: string
  attachments?: string
}

export function OrderEntryForm({ previewOnly = true, onCreated, canUpload = false, getAccessToken = () => null }: { previewOnly?: boolean; onCreated?: (id: string) => void; canUpload?: boolean; getAccessToken?:()=>string|null }) {
  const [formData, setFormData] = useState<FormData>({
    orderNumber: "",
    customerId: "",
    customerCode: "",
    customerName: "",
    productName: "",
    salespersonId: "",
    deliveryDate: undefined,
    attachments: [],
  })

  const [errors, setErrors] = useState<FormErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState<"idle" | "success" | "error">("idle")
  const [submitError, setSubmitError] = useState("")
  const [customerSearch, setCustomerSearch] = useState("")
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false)
  const [filteredCustomers, setFilteredCustomers] = useState<Customer[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [salesPersons, setSalesPersons] = useState<SalesPerson[]>([])
  const [salesError, setSalesError] = useState("")
  const [customerError, setCustomerError] = useState("")
  const [createdId,setCreatedId]=useState<string|null>(null)
  const [notificationStatus,setNotificationStatus]=useState("")
  const [attachmentStatus,setAttachmentStatus]=useState<{name:string;state:string}[]>([])
  const [dragging,setDragging]=useState(false)
  const fileInput=useRef<HTMLInputElement>(null)
  const operation=useRef<AbortController|null>(null)
  useEffect(()=>()=>operation.current?.abort(),[])
  function addFiles(files:File[]){
    if(!canUpload||previewOnly||isSubmitting||createdId||operation.current)return
    if(files.some(f=>!validOrderFile(f))){setErrors(e=>({...e,attachments:"許可形式・サイズ（50MB以下）をご確認ください。"}));return}
    if(formData.attachments.length+files.length>10){setErrors(e=>({...e,attachments:"一度に登録できる添付は10件までです。"}));return}
    setErrors(e=>({...e,attachments:undefined}))
    setFormData(prev=>({...prev,attachments:[...prev.attachments,...files]}))
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setSalesError("")
    void fetch("/api/get-sales-persons", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("sales request failed")
        const data = await response.json()
        if (active) setSalesPersons(Array.isArray(data.users) ? data.users : [])
      })
      .catch(() => { if (active) { setSalesPersons([]); setSalesError("担当者を取得できません。認証・権限をご確認ください。") } })
    return () => { active = false; controller.abort() }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setFilteredCustomers([])
    setCustomerError("")
    if (!customerSearch.trim()) {
      setIsSearching(false)
      return
    }
    setIsSearching(true)
    const debounceTimer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search-customers?query=${encodeURIComponent(customerSearch)}`, { cache: "no-store", signal: controller.signal })
        if (!response.ok) throw new Error("customer request failed")
        const data = await response.json()
        if (active) setFilteredCustomers(Array.isArray(data.customers) ? data.customers : [])
      } catch {
        if (active) setCustomerError("顧客検索に失敗しました。認証・権限をご確認ください。")
      } finally { if (active) setIsSearching(false) }
    }, 300)
    return () => { active = false; clearTimeout(debounceTimer); controller.abort() }
  }, [customerSearch])

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {}

    if (!formData.orderNumber.trim()) {
      newErrors.orderNumber = "受注番号を入力してください"
    } else if (!/^TEST-[A-Z0-9-]{1,59}$/.test(formData.orderNumber.trim().toUpperCase())) {
      newErrors.orderNumber = "TEST-で始まる英数字・ハイフンの番号を入力してください"
    }

    if (!formData.customerId) {
      newErrors.customerCode = "顧客を選択してください"
    }

    if (!formData.productName.trim()) {
      newErrors.productName = "製品名を入力してください"
    }

    if (!formData.salespersonId) {
      newErrors.salespersonId = "担当者を選択してください"
    }

    if (!formData.deliveryDate) {
      newErrors.deliveryDate = "受注日を選択してください"
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (previewOnly || isSubmitting || operation.current || createdId || !validateForm()) return
    if(formData.attachments.length&&(!canUpload||formData.attachments.some(f=>!validOrderFile(f)))){setErrors(e=>({...e,attachments:"添付ファイルの権限・形式・サイズをご確認ください。"}));return}
    const controller=new AbortController()
    operation.current=controller
    const attachments=[...formData.attachments]
    setAttachmentStatus(attachments.map(file=>({name:file.name,state:"転送待ち"})))
    setIsSubmitting(true)
    setSubmitStatus("idle")
    setSubmitError("")
    try {
      const response = await fetch("/api/orders/create", {
        method: "POST", cache: "no-store", credentials: "same-origin", signal:controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber: formData.orderNumber, customerId: formData.customerId,
          salespersonId: formData.salespersonId, productName: formData.productName,
          orderDate: formData.deliveryDate ? format(formData.deliveryDate, "yyyy-MM-dd") : "",
          expectedFiles: attachments.length,
        }),
      })
      const result = await response.json()
      if (response.status === 201 && result.success === true && typeof result.id === "string") {
        if(controller.signal.aborted)return
        setCreatedId(result.id)
        setSubmitStatus("success")
        for(let index=0;index<attachments.length;index++){
          if(controller.signal.aborted)return
          setAttachmentStatus(prev=>prev.map((s,i)=>i===index?{...s,state:"転送中"}:s))
          try{
            await uploadOrderAttachment(result.id,attachments[index],getAccessToken,controller.signal)
            if(!controller.signal.aborted)setAttachmentStatus(prev=>prev.map((s,i)=>i===index?{...s,state:"登録完了"}:s))
          }catch{
            if(!controller.signal.aborted)setAttachmentStatus(prev=>prev.map((s,i)=>i===index?{...s,state:"要確認（案件フォルダで確認）"}:s))
          }
        }
        if(!controller.signal.aborted){
          try{
            const notification=await fetch("/api/orders/notifications/complete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderId:result.id}),cache:"no-store",credentials:"same-origin",signal:controller.signal})
            const state=await notification.json()
            if(!controller.signal.aborted)setNotificationStatus(notification.ok&&state.status==="ready"?(state.delivery==="sent_test"?"Google Chat・Gmail送信受付完了（テスト）":state.delivery==="disabled"?"通知準備完了（テスト環境では送信停止中）":state.delivery==="not_approved"?"通知準備完了（この案件は試験送信対象外）":"通知結果の確認が必要です。受注は登録済みです。"):notification.ok&&state.status==="needs_review"?"添付ファイルの確認が必要です。通知は保留されています。":"通知準備状況を確認できません。受注は登録済みです。")
          }catch{if(!controller.signal.aborted)setNotificationStatus("通知準備状況を確認できません。受注は登録済みです。")}
          if(!controller.signal.aborted)onCreated?.(result.id)
        }
      } else {
        setSubmitStatus("error")
        setSubmitError(response.status === 409 ? "同じ受注番号が登録されています。受注一覧を確認してください。" :
          response.status === 401 || response.status === 403 ? "認証・登録権限を確認してください。" :
          response.status === 400 ? "受注番号・顧客・担当者・受注日などを確認してください。" :
          "登録結果を確認できません。再送信前に受注一覧を確認してください。")
      }
    } catch {
      if(!controller.signal.aborted){setSubmitStatus("error");setSubmitError("通信に失敗しました。再送信前に受注一覧を確認してください。")}
    } finally {if(operation.current===controller)operation.current=null;if(!controller.signal.aborted)setIsSubmitting(false)}
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <fieldset disabled={previewOnly||isSubmitting||!!createdId} className="min-w-0">
      <FieldGroup>
        {/* Order Number */}
        <Field data-invalid={!!errors.orderNumber}>
          <FieldLabel htmlFor="orderNumber">
            受注番号 <span className="text-destructive">*</span>
          </FieldLabel>
          <Input
            id="orderNumber"
            placeholder="TEST-001"
            maxLength={64}
            value={formData.orderNumber}
            onChange={(e) => {
              setFormData((prev) => ({ ...prev, orderNumber: e.target.value }))
              if (errors.orderNumber) setErrors((prev) => ({ ...prev, orderNumber: undefined }))
            }}
            aria-invalid={!!errors.orderNumber}
            className="w-full"
          />
          {errors.orderNumber && <FieldError>{errors.orderNumber}</FieldError>}
        </Field>

        {/* Customer - Searchable Dropdown */}
        <Field data-invalid={!!errors.customerCode}>
          <FieldLabel htmlFor="customer">
            顧客 <span className="text-destructive">*</span>
          </FieldLabel>
          <Popover open={isCustomerDropdownOpen} onOpenChange={setIsCustomerDropdownOpen}>
            <PopoverTrigger asChild>
              <Button
                id="customer"
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={isCustomerDropdownOpen}
                aria-invalid={!!errors.customerCode}
                className={cn(
                  "w-full justify-between font-normal",
                  !formData.customerId && "text-muted-foreground"
                )}
              >
                {formData.customerId ? (
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">{formData.customerCode}</span>
                    <span>{formData.customerName}</span>
                  </span>
                ) : (
                  "顧客を選択..."
                )}
                <Search className="ml-2 size-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <div className="flex items-center border-b px-3">
                <Search className="mr-2 size-4 shrink-0 opacity-50" />
                <input
                  className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  placeholder="顧客名・コードで検索..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                />
              </div>
              <div className="max-h-[200px] overflow-y-auto p-1">
                {isSearching ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  </div>
                ) : customerError ? (
                  <p role="alert" className="p-3 text-sm text-destructive">{customerError}</p>
                ) : filteredCustomers.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    {customerSearch ? "該当する顧客が見つかりません" : "顧客を検索..."}
                  </p>
                ) : (
                  filteredCustomers.map((customer) => (
                    <button
                      key={customer.id}
                      type="button"
                      className={cn(
                        "relative flex w-full cursor-default select-none items-center rounded-sm py-2 px-2 text-sm outline-none hover:bg-accent hover:text-accent-foreground",
                        formData.customerId === customer.id && "bg-accent"
                      )}
                      onClick={() => {
                        setFormData((prev) => ({
                          ...prev,
                          customerId: customer.id,
                          customerCode: customer.customer_code ?? "",
                          customerName: customer.customer_name,
                        }))
                        setIsCustomerDropdownOpen(false)
                        setCustomerSearch("")
                        if (errors.customerCode) setErrors((prev) => ({ ...prev, customerCode: undefined }))
                      }}
                    >
                      <CheckIcon
                        className={cn(
                          "mr-2 size-4",
                          formData.customerId === customer.id ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <span className="text-muted-foreground text-xs mr-2">{customer.customer_code}</span>
                      <span>{customer.customer_name}</span>
                    </button>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>
          {errors.customerCode && <FieldError>{errors.customerCode}</FieldError>}
        </Field>

        {/* Product Name */}
        <Field data-invalid={!!errors.productName}>
          <FieldLabel htmlFor="productName">
            品名 / 案件名 <span className="text-destructive">*</span>
          </FieldLabel>
          <Input
            id="productName"
            placeholder="例: 高性能モーター 製品カタログ"
            value={formData.productName}
            onChange={(e) => {
              setFormData((prev) => ({ ...prev, productName: e.target.value }))
              if (errors.productName) setErrors((prev) => ({ ...prev, productName: undefined }))
            }}
            aria-invalid={!!errors.productName}
            className="w-full"
          />
          {errors.productName && <FieldError>{errors.productName}</FieldError>}
        </Field>

        {/* Sales Person */}
        <Field data-invalid={!!errors.salespersonId}>
          <FieldLabel htmlFor="salesPerson">
            担当者 <span className="text-destructive">*</span>
          </FieldLabel>

          <Select
            value={formData.salespersonId || ""}
            onValueChange={(value) => {
              setFormData((prev) => ({
                ...prev,
                salespersonId: value
              }))

              if (errors.salespersonId) {
                setErrors((prev) => ({
                  ...prev,
                  salespersonId: undefined
                }))
              }
            }}
          >
            <SelectTrigger
              id="salesPerson"
              className="w-full"
              aria-invalid={!!errors.salespersonId}
            >
              <SelectValue placeholder="担当者を選択..." />
            </SelectTrigger>

            <SelectContent>

              {salesPersons?.map((person) => (
                <SelectItem
                  key={person.id}
                  value={person.id}
                >
                  {person.name}
                </SelectItem>
              ))}

            </SelectContent>
          </Select>

          {salesError && <FieldError>{salesError}</FieldError>}
          {errors.salespersonId && (
            <FieldError>{errors.salespersonId}</FieldError>
          )}
        </Field>

        {/* Delivery Date */}
        <Field data-invalid={!!errors.deliveryDate}>
          <FieldLabel htmlFor="deliveryDate">
            受注日 <span className="text-destructive">*</span>
          </FieldLabel>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="deliveryDate"
                type="button"
                variant="outline"
                aria-invalid={!!errors.deliveryDate}
                className={cn(
                  "w-full justify-start text-left font-normal",
                  !formData.deliveryDate && "text-muted-foreground"
                )}
              >
                <CalendarIcon className="mr-2 size-4" />
                {formData.deliveryDate ? (
                  format(formData.deliveryDate, "yyyy年MM月dd日", { locale: ja })
                ) : (
                  <span>日付を選択...</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={formData.deliveryDate}
                onSelect={(date) => {
                  setFormData((prev) => ({ ...prev, deliveryDate: date }))
                  if (errors.deliveryDate) setErrors((prev) => ({ ...prev, deliveryDate: undefined }))
                }}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          {errors.deliveryDate && <FieldError>{errors.deliveryDate}</FieldError>}
        </Field>

        <Field data-invalid={!!errors.attachments}>
          <FieldLabel htmlFor="orderAttachments">添付ファイル</FieldLabel>
          {canUpload?<div className={cn("rounded-lg border-2 border-dashed bg-muted/20 p-6 text-center",dragging&&"border-primary bg-muted/50")}
            onDragOver={event=>{event.preventDefault();if(!isSubmitting&&!createdId)setDragging(true)}} onDragLeave={()=>setDragging(false)}
            onDrop={event=>{event.preventDefault();setDragging(false);addFiles(Array.from(event.dataTransfer.files))}}>
            <Upload className="mx-auto mb-3 size-8 text-muted-foreground"/>
            <p className="text-sm font-medium">ファイルをドラッグ&ドロップ</p>
            <p className="text-xs text-muted-foreground">または<button type="button" className="text-primary underline" onClick={()=>fileInput.current?.click()}>クリックして選択</button></p>
            <p className="mt-1 text-xs text-muted-foreground">最大50MB / ファイル・10件まで</p>
            <input ref={fileInput} id="orderAttachments" type="file" multiple accept=".pdf,.ai,.eps,.zip,.jpg,.jpeg,.png" className="hidden"
              onChange={event=>{addFiles(Array.from(event.target.files??[]));event.target.value=""}}/>
          </div>:<p className="text-sm text-muted-foreground">添付ファイルの追加権限がありません。</p>}
          {formData.attachments.map((file,index)=><div key={index} className="flex items-center gap-2 text-sm"><span className="flex-1 break-all">{file.name} ({(file.size/1024).toFixed(1)} KB)</span><Button type="button" size="sm" variant="ghost" aria-label="選択を解除" onClick={()=>setFormData(prev=>({...prev,attachments:prev.attachments.filter((_,i)=>i!==index)}))}><X className="size-4"/></Button></div>)}
          {errors.attachments&&<FieldError>{errors.attachments}</FieldError>}
        </Field>
      </FieldGroup>
      </fieldset>

      {/* Submit Status Messages */}
      {submitStatus === "success" && (
        <div className="mt-6 rounded-md bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700">
          受注情報が登録されました。{isSubmitting?" 添付ファイルを処理中です。":attachmentStatus.some(s=>s.state!=="登録完了")?" 添付ファイルに要確認項目があります。案件詳細で確認してください。":" 登録完了です。"}
        </div>
      )}
      {submitStatus === "error" && (
        <div className="mt-6 rounded-md bg-destructive/10 border border-destructive/30 px-4 py-3 text-sm text-destructive">
          {submitError || "受注の登録に失敗しました。"}
        </div>
      )}

      {createdId&&notificationStatus&&<p role="status" className="mt-3 text-sm text-muted-foreground">{notificationStatus}</p>}
      {createdId&&attachmentStatus.length>0&&<ul className="mt-3 space-y-1 text-sm">{attachmentStatus.map((item,index)=><li key={index} className="break-all">{item.name}：{item.state}</li>)}</ul>}
      {createdId&&!isSubmitting&&<div className="mt-4 flex flex-wrap gap-2"><Button type="button" asChild variant="outline"><Link prefetch={false} href={"/orders/"+encodeURIComponent(createdId)}>案件詳細へ</Link></Button><Button type="button" asChild variant="outline"><Link prefetch={false} href="/">続けて登録</Link></Button></div>}
      {/* Submit Button */}
      <div className="mt-8 flex justify-center">
        <Button type="submit" size="lg" disabled={previewOnly || isSubmitting || !!createdId} className="min-w-[160px]">
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              送信中...
            </>
          ) : (
            previewOnly ? "受注登録（準備中）" : "受注を登録"
          )}
        </Button>
      </div>
    </form>
  )
}
