// Nemax AI Pakistan client documents. Pure functions: data in, HTML out.
// Any field left null prints as a highlighted blank, so nothing missing goes out unnoticed.
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const v=(x,label)=>x===null||x===undefined||x===''?`<span class="blank">${esc(label)}</span>`:esc(x);
const n=x=>Number(x).toLocaleString('en-US');
const rs=(x,label)=>x===null||x===undefined?v(null,label):x===0?'Free':'Rs '+n(x);

const COMPANY={name:'Nemax AI',legalName:'Nemax AI Pvt. Ltd.',address:'Office 2, Javed Plaza, DHA 2, Islamabad',email:'cs@nemaxai.com',web:'nemaxai.com',
 signatory:'Muhammad Rafay Zulfiqar',role:'Founder and CEO',bank:{title:'NEMAX AI PVT LTD',bank:'UBL',iban:'PK79UNIL0109000400389662'}};

const VOICE=['Answers every incoming call, 24/7','Urdu, Punjabi, Pashto, Sindhi and English','Books appointments and qualifies callers','Recordings, transcripts and call summaries','Local Pakistani phone number','Setup and updates done for you'];
const PLANS={
 starter:{name:'Starter',type:'voice',monthly:7500,setup:8999,minutes:500,chats:0,channels:['phone'],includes:VOICE,
  excludes:['Live call transfer','Outgoing calls to leads','WhatsApp, Instagram and Facebook'],extraMinute:15},
 growth:{name:'Growth',type:'omni',monthly:13500,setup:8999,minutes:1000,chats:null,channels:['phone','whatsapp'],
  includes:[...VOICE,'AI replies on WhatsApp chats','One inbox, with human takeover'],
  excludes:['Live call transfer','Outgoing calls to leads','WhatsApp calls and voice notes','Instagram, Facebook, Shopify and courier'],extraMinute:15,extraReply:5},
 max:{name:'Max',type:'omni',monthly:28500,setup:0,minutes:2000,chats:2000,channels:['phone','whatsapp','instagram','facebook'],
  includes:[...VOICE,'Live call transfer to your team','Calls your leads, follow-ups and campaigns','AI replies on WhatsApp, Instagram and Facebook','WhatsApp calls and voice notes','One inbox, with human takeover','Shopify and courier integrations'],
  excludes:[],extraMinute:15,extraReply:5}};

const CSS=`@page{size:A4;margin:0}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Google Sans Flex",Arial,sans-serif;color:#131515;font-size:9.4pt;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#fff}
.page{position:relative;width:210mm;height:297mm;overflow:hidden;break-after:page;background:#fff}.page:last-child{break-after:auto}
.mesh{position:absolute;left:0;top:0;width:210mm}
.in{position:relative;padding:11mm 15mm 0}
.top{display:flex;justify-content:space-between;align-items:center}.wm{height:8.5mm;display:block}
.ref{font-size:8.6pt;color:#5F6363;text-align:right;line-height:1.5}.ref b{color:#131515;font-weight:600}
.smp{display:inline-block;border:1px solid #B8B8B8;border-radius:99px;padding:.2mm 2.4mm;font-size:7.6pt;color:#494D4D;margin-right:2mm}
h1{font:500 27pt/1.2 "Stack Sans Headline",Arial,sans-serif;letter-spacing:-.02em;margin-top:9mm;display:flex;align-items:center;gap:2.4mm;white-space:nowrap}h1 img{height:1.2em;display:block}
.sub{color:#5F6363;font-size:10.5pt;margin-top:1mm}
h2{font:500 12.5pt/1.2 "Stack Sans Headline",Arial,sans-serif;margin:var(--g,7mm) 0 calc(var(--g,7mm)*.38)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.card{border:1px solid #E4E5E8;border-radius:4mm;padding:4mm 5mm;background:#fff}
.lab{font-size:8pt;color:#6B6F72}.nm{font-size:11pt;font-weight:600;margin:.4mm 0 .8mm}.card p{color:#494D4D;font-size:9pt}
.yp{margin-top:6.5mm}.yp h2{margin:0;font-size:14.5pt}.yp p{color:#5F6363;margin-top:.8mm}.deal{margin-top:3mm;border:1px solid #E4E5E8;border-radius:4mm;background:#fff;overflow:hidden}
.bar{display:block;width:100%;height:1mm}
.st{display:grid;grid-template-columns:1.15fr 1.15fr 1.5fr 1.1fr;padding:4.4mm 5mm}
.st>div+div{border-left:1px solid #E8E8EA;padding-left:4.5mm}
.big{font:500 15pt/1.25 "Stack Sans Headline",Arial,sans-serif;letter-spacing:-.01em;white-space:nowrap}
.sm{font-size:8.4pt;color:#5F6363}
.ch{display:inline-flex;gap:1.4mm;margin-left:1mm}.ch img{width:5.2mm;height:5.2mm}
.ticks{display:grid;grid-template-columns:1fr 1fr;gap:1.7mm 6mm}.ticks div{display:flex;gap:2.2mm;align-items:center}.ticks svg{width:4.1mm;height:4.1mm;flex:none}
.not{margin-top:3mm;color:#5F6363;font-size:9pt}
table{width:100%;border-collapse:collapse}td,th{padding:2.1mm 0;border-bottom:1px solid #ECECEE;text-align:left;vertical-align:top}
td:last-child,th:last-child{text-align:right}th{font-weight:600;font-size:8.6pt;color:#5F6363}tr:last-child td{border-bottom:0}
.blank{background:#FFF1D6;border-bottom:1px solid #E0A23C;color:#8A5A00;padding:0 1.4mm;border-radius:1mm 1mm 0 0;font-size:.9em;font-weight:500;letter-spacing:0;font-family:"Google Sans Flex",Arial,sans-serif;white-space:nowrap}
.need{padding-left:0;list-style:none}.need li{padding-left:4.2mm;position:relative;margin-bottom:1.2mm}.need li:before{content:"";position:absolute;left:0;top:1.75mm;width:1.5mm;height:1.5mm;border-radius:50%;background:#1E67F6}
.terms{columns:2;column-gap:8mm}.terms section{break-inside:avoid;margin-bottom:3mm}.terms h3{font-size:9.6pt;font-weight:600;margin-bottom:.6mm}.terms h3 i{font-style:normal;color:#1E67F6;margin-right:1.6mm}.terms p{color:#36393A;font-size:8.8pt;line-height:1.4}
.sig .row{display:flex;gap:3mm;align-items:flex-end;margin-top:3.4mm;font-size:9pt}.sig .row span{color:#5F6363;width:17mm;flex:none}.sig .row b{flex:1;border-bottom:1px solid #9A9EA1;font-weight:500;min-height:5mm;padding-bottom:.5mm}
.foot{position:absolute;left:15mm;right:15mm;bottom:8mm;display:flex;justify-content:space-between;border-top:1px solid #ECECEE;padding-top:2.6mm;font-size:8pt;color:#5F6363}
.tot{margin:3mm 0 0 auto;width:82mm}.tot div{display:flex;justify-content:space-between;padding:1.7mm 0}.tot .due{border-top:1px solid #131515;margin-top:1.5mm;padding-top:3mm;align-items:baseline}.tot .due b{font:500 20pt/1 "Stack Sans Headline",Arial,sans-serif;letter-spacing:-.02em}
.inv td,.inv th{padding:3.2mm 2mm 3.2mm 0}.inv td:nth-child(n+2),.inv th:nth-child(n+2){text-align:right;padding-right:0;white-space:nowrap}.inv tr:last-child td{border-bottom:1px solid #ECECEE}.inv small{display:block;color:#5F6363;font-size:8.6pt}
.kv div{display:flex;justify-content:space-between;gap:4mm;padding:1.1mm 0;font-size:9pt}.kv span:first-child{color:#5F6363}`;
const FONT='<link href="https://fonts.googleapis.com/css2?family=Stack+Sans+Headline:wght@400;500;600&family=Google+Sans+Flex:wght@400;500;600&display=swap" rel="stylesheet">';
const TICK='<svg viewBox="0 0 15 15"><circle cx="7.5" cy="7.5" r="7.5" fill="#3ACE15"/><path d="M3.55 6.89L5.36 10.28L11.45 4.72" stroke="#131515" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const top=(d,ref,a)=>`<div class="top"><img class="wm" src="${a}nemax-wordmark.webp" alt="Nemax AI"><div class="ref">${d.sample?'<span class="smp">Sample</span>':''}<b>${esc(ref)}</b><br>${v(d.date,'Date')}</div></div>`;
const foot=(c,r)=>`<div class="foot"><span>${c.email} &nbsp;·&nbsp; ${c.web} &nbsp;·&nbsp; ${c.address}</span><span>${r}</span></div>`;
const doc=(t,b)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(t)}</title>${FONT}<style>${CSS}</style></head><body>${b}</body></html>`;
const us=(c)=>`<div class="nm">${esc(c.legalName||c.name)}</div><p>${esc(c.address)}<br>${c.email}</p>`;
const them=k=>`<div class="nm">${v(k.business,'Business name')}</div><p>${v(k.address,'Address')}<br>${v(k.contact,'Contact name')}, ${v(k.phone,'Phone')}</p>`;

function contract(d,a='assets/'){
 const c={...COMPANY,...d.company},p={...PLANS[d.plan],...d.terms},omni=p.type==='omni',wa=p.channels.includes('whatsapp'),out=d.plan==='max';
 const inc=n(p.minutes)+' minutes';
 const T=[
 ['Service','We set up and run the plan on page 1. Setup starts once the first invoice is paid and we have your business details. Going live can take as little as 6 hours after that.'],
 ['Payment','The first invoice covers setup and month one. After that we invoice monthly, in advance. Each invoice is due within 7 days. If one is 7 days late, we may pause the service until it is paid.'],
 ['Usage',`Minutes count from answer to hang-up${wa&&out?', on phone and WhatsApp calls':''}. ${omni&&p.chats!==null?'One chat means one reply sent by the AI. ':''}Unused ${omni&&p.chats!==null?'minutes and chats':'minutes'} do not carry over. We tell you before you run out, and extra usage is billed only if you approve it.`],
 ['Term','This agreement runs month to month from the start date. Either side can end it with 30 days’ written notice. Prices can change with 30 days’ written notice.'],
 ['Refunds','The setup fee is not refundable once setup has started. If our fault stops the service for more than 24 hours in a row, we add the lost time to your plan for free.'],
 ['What the AI does','It answers from the information you approve. It is software and can make mistakes, so check important bookings and orders. It does not give medical, legal or financial advice, and it is not an emergency service.'],
 ['Your responsibilities',`Keep your business details correct and use the service lawfully. You confirm that you may share your customers’ details with us and record their calls${omni?' and chats':''}.${out?' Only give us leads who have agreed to be called, and follow PTA rules on marketing calls.':''}`],
 ...(omni?[['Your channels',`You keep ownership of your WhatsApp${out?', Instagram and Facebook accounts':' account'}. Meta sets its own rules and can limit or suspend an account. We help you fix it, but we do not control Meta’s decisions.`]]:[]),
 ['Data and privacy',`You own your recordings, transcripts${omni?', chats':''} and customer details. We use them only to run and support your service, with providers who may be outside Pakistan. On request, we delete them within 30 days of the agreement ending.`],
 ['Phone number','The Pakistani number we provide stays with us and is yours to use while this agreement is active. Numbers you already own stay yours.'],
 ['Confidentiality','Each side keeps the other’s private business information confidential, during and after this agreement.'],
 ['Law and disputes','The laws of Pakistan apply. We first try to settle any dispute by talking for 15 days. If that fails, Islamabad courts decide.'],
 ['Signing','This is the full agreement, and changes must be in writing. Signed copies sent by email or WhatsApp, and electronic signatures, are valid.']];
 return doc(`${p.name} agreement ${d.ref}`,`
<div class="page" style="--g:${out?'7mm':omni?'9mm':'12mm'}"><img class="mesh" src="${a}mesh.jpg" alt=""><div class="in">${top(d,d.ref,a)}
<h1><img src="${a}title-${p.type}.png" alt="${omni?'Omnichannel AI':'Voice AI'}"> Service Agreement</h1>
<div class="two" style="margin-top:6mm"><div class="card"><div class="lab">Provider (“we”)</div>${us(c)}</div><div class="card"><div class="lab">Client (“you”)</div>${them(d.client)}</div></div>
<div class="yp"><h2>Your plan: ${p.name}</h2><p>This is the plan you are buying under this agreement.</p></div>
<div class="deal"><img class="bar" src="${a}bar.png" alt=""><div class="st">
<div><div class="lab">Price</div><div class="big">${rs(p.monthly)}</div><div class="sm">per month</div></div>
<div><div class="lab">Setup</div><div class="big">${rs(p.setup)}</div><div class="sm">one time</div></div>
<div><div class="lab">Included each month</div><div class="big">${inc}</div>${omni?`<div class="big">${p.chats===null?'WhatsApp chats':n(p.chats)+' chats'}</div>`:'<div class="sm">incoming calls</div>'}</div>
<div><div class="lab">Start date</div><div class="big" style="font-size:12.5pt;line-height:1.5">${v(d.start,'Date')}</div><div class="sm">month to month</div></div></div></div>
<h2 style="display:flex;align-items:center;gap:2mm">What you get <span class="ch">${omni?p.channels.map(x=>`<img src="${a}${x}.png" alt="${x}">`).join(''):''}</span></h2>
<div class="ticks">${p.includes.map(x=>`<div>${TICK}<span>${x}</span></div>`).join('')}</div>
${p.excludes.length?`<p class="not"><b style="font-weight:600;color:#131515">Not in this plan:</b> ${p.excludes.join(' · ')}</p>`:''}
<h2>Costs outside the plan</h2><table>
<tr><td>Extra minutes, only if you approve</td><td>${p.extraMinute?`Rs ${n(p.extraMinute)} per minute`:v(null,'add Rs per minute')}</td></tr>
${omni&&p.chats!==null?`<tr><td>Extra chats, only if you approve</td><td>${p.extraReply?`Rs ${n(p.extraReply)} per reply`:v(null,'add Rs per reply')}</td></tr>`:''}${omni?`<tr><td>WhatsApp message fees</td><td>Paid by you to Meta, from your own account</td></tr>`:''}
<tr><td>Forwarding calls from your number to ours</td><td>Paid by you to your phone company</td></tr>
<tr><td>Taxes</td><td>Prices exclude applicable taxes</td></tr></table>
<h2>What we need from you</h2><ul class="need"><li>Services, prices, timings, locations and common questions</li>${out?'<li>Phone numbers for live transfer, and your lead lists</li>':''}${omni?`<li>Admin access to your WhatsApp${out?', Instagram, Facebook and store':''} accounts</li>`:''}<li>One person who can approve the AI’s answers before it goes live</li></ul>
</div>${foot(c,`${esc(d.ref)} · Page 1 of 2`)}</div>
<div class="page"><div class="in">${top(d,d.ref,a)}
<h2 style="font-size:17pt;margin:6mm 0 4mm">Terms</h2><div class="terms">${T.map((t,i)=>`<section><h3><i>${i+1}</i>${t[0]}</h3><p>${t[1]}</p></section>`).join('')}</div>
<h2 style="margin:4mm 0 2.5mm">Signatures</h2><div class="two sig">
${[[c.legalName||c.name,c.signatory,c.role],[d.client.business,d.client.contact,d.client.role]].map(s=>`<div class="card"><div class="nm">${v(s[0],'Business name')}</div><div class="row" style="margin-top:7mm"><span>Signature</span><b></b></div><div class="row"><span>Name</span><b>${v(s[1],'Name')}</b></div><div class="row"><span>Title</span><b>${v(s[2],'Title')}</b></div><div class="row"><span>Date</span><b></b></div></div>`).join('')}</div>
</div>${foot(c,`${esc(d.ref)} · Page 2 of 2`)}</div>`);}

function invoice(d,a='assets/'){
 const c={...COMPANY,...d.company,bank:{...COMPANY.bank,...(d.company||{}).bank}};
 const sub=d.items.reduce((s,i)=>s+i.qty*i.rate,0),tax=Math.round(sub*(d.taxRate||0)/100),due=sub+tax-(d.paid||0);
 return doc(`Invoice ${d.ref}`,`<div class="page"><img class="mesh" src="${a}mesh.jpg" alt=""><div class="in">${top(d,d.ref,a)}
<h1><img src="${a}title-invoice.png" alt="Invoice"></h1>
<div class="two" style="margin-top:6mm"><div class="card"><div class="lab">From</div>${us(c)}</div><div class="card"><div class="lab">Bill to</div>${them(d.client)}</div></div>
${d.plan?`<div class="yp"><h2>Your plan: ${PLANS[d.plan].name}</h2><p>This invoice is for the plan you bought under agreement ${v(d.agreement,'number')}.</p></div>`:''}
<div class="deal"><img class="bar" src="${a}bar.png" alt=""><div class="st" style="grid-template-columns:1.1fr 1.35fr 1fr 1.5fr">
<div><div class="lab">Amount due</div><div class="big">Rs ${n(due)}</div></div><div><div class="lab">Due date</div><div class="nm">${v(d.due,'Date')}</div></div><div><div class="lab">Agreement</div><div class="nm">${v(d.agreement,'Number')}</div></div><div><div class="lab">Service period</div><div class="nm">${v(d.period,'Period')}</div></div></div></div>
<table class="inv" style="margin-top:9mm"><tr><th>Item</th><th style="width:20mm">Qty</th><th style="width:32mm">Rate</th><th style="width:34mm">Amount</th></tr>
${d.items.map(i=>`<tr><td><b style="font-weight:600">${esc(i.name)}</b>${i.note?`<small>${esc(i.note)}</small>`:''}</td><td>${n(i.qty)}</td><td>Rs ${n(i.rate)}</td><td>Rs ${n(i.qty*i.rate)}</td></tr>`).join('')}</table>
<div class="tot">${tax||d.paid?`<div><span>Subtotal</span><span>Rs ${n(sub)}</span></div>`:''}${tax?`<div><span>Sales tax (${d.taxRate}%)</span><span>Rs ${n(tax)}</span></div>`:''}${d.paid?`<div><span>Already paid</span><span>Rs ${n(d.paid)}</span></div>`:''}<div class="due"><span>Total due</span><b>Rs ${n(due)}</b></div></div>
<h2 style="margin-top:12mm">How to pay</h2><div class="two"><div class="card kv">
<div><span>Method</span><span>Bank transfer</span></div><div><span>Account title</span><span>${v(c.bank.title,'add account title')}</span></div><div><span>Bank</span><span>${v(c.bank.bank,'add bank')}</span></div><div><span>IBAN</span><span>${v(c.bank.iban,'add IBAN')}</span></div><div><span>Reference</span><span>${esc(d.ref)}</span></div></div>
<div class="card"><div class="nm">After you pay</div><p>Send the receipt to ${c.email} with your invoice number.${d.first?' Setup starts once this invoice is paid and we have your business details.':''}</p></div></div>
</div>${foot(c,`${esc(d.ref)} · Page 1 of 1`)}</div>`);}
module.exports={contract,invoice,PLANS,COMPANY};
