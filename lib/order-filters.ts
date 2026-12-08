export const sortKeys=["order_number","customer_name","product_name","order_date","created_at"] as const
export type SortKey=typeof sortKeys[number]
export type OrderFilters={orderNumber:string;customerName:string;productName:string;salesUserCode:string;sort:SortKey;dir:"asc"|"desc"}
export const defaultFilters:OrderFilters={orderNumber:"",customerName:"",productName:"",salesUserCode:"",sort:"created_at",dir:"desc"}
export function parseOrderFilters(value:unknown):OrderFilters|null{
  if(!value||typeof value!=="object"||Array.isArray(value))return null
  const input=value as Record<string,unknown>
  const result={...defaultFilters}
  for(const key of Object.keys(input)){
    if(!Object.prototype.hasOwnProperty.call(defaultFilters,key)||typeof input[key]!=="string"||(input[key] as string).length>100)return null
  }
  for(const key of ["orderNumber","customerName","productName","salesUserCode"] as const)
    if(typeof input[key]==="string")result[key]=(input[key] as string).trim()
  if(input.sort!==undefined){
    if(!sortKeys.includes(input.sort as SortKey))return null
    result.sort=input.sort as SortKey
  }
  if(input.dir!==undefined){
    if(input.dir!=="asc"&&input.dir!=="desc")return null
    result.dir=input.dir
  }
  return result
}
