export function renderOrderNotice(row: {id:string;orderNumber:string;productName:string;salespersonName:string;files:string[]}, config:{erpOrigin:string;mode:"test"|"production"}): {chat:{text:string;cardsV2:unknown[]};gmail:{subject:string;text:string}};
export function selfTest(): {passed:number;externalRequests:number};
