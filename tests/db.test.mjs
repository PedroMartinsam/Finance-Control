// Testes de aceite no banco (docs/03-arquitetura.md, seção 9). Hoje simulado = 22/12/2026.
import pg from 'pg'; import {randomUUID as uid} from 'crypto';
const cfg={host:'127.0.0.1',port:55432,user:'postgres',database:process.env.DB||'app'};
pg.types.setTypeParser(1700,v=>v); pg.types.setTypeParser(1082,v=>v);
const adm=new pg.Client(cfg); await adm.connect();
let ok=0,bad=0; const eq=(n,a,b)=>{const x=JSON.stringify(a),y=JSON.stringify(b);if(x===y)ok++;else{bad++;console.log('FALHOU',n,'\n   obtido  ',x,'\n   esperado',y)}};
const today=async d=>adm.query(`create or replace function app.today() returns date language sql stable set search_path='' as $$ select '${d}'::date $$`);
const real=()=>adm.query(`create or replace function app.today() returns date language sql stable set search_path='' as $$ select (now() at time zone 'America/Sao_Paulo')::date $$`);
const mk=async()=>{const id=uid();await adm.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@t']);return id};
async function as(user,sql,p=[],c=adm,role='authenticated'){await c.query('begin');try{await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(user?{sub:user,role}:{role})]);await c.query('set local role '+role);const r=await c.query(sql,p);await c.query('commit');return r.rows}catch(e){await c.query('rollback');throw e}}
const err=async f=>{try{await f();return 'SEM ERRO'}catch(e){return e.code==='P0001'?e.message:e.code}};
const rpc=(u,fn,o,c)=>{const k=Object.keys(o);return as(u,`select * from public.${fn}(${k.map((x,i)=>`${x}=>$${i+1}`)})`,Object.values(o),c)};
const j=(u,fn,o)=>rpc(u,fn,o).then(r=>r[0][fn]);
const tx=(u,o)=>rpc(u,'save_transaction',{p_id:uid(),p_kind:'expense',p_description:'',p_amount:null,p_account_id:null,p_to_account_id:null,p_category_id:null,p_payment_method:null,p_event_date:null,p_due_date:null,p_status:'paid',p_paid_on:null,p_paid_amount:null,p_notes:null,p_updated_at:null,...o}).then(r=>r[0]);
const buy=(u,o)=>rpc(u,'save_purchase',{p_id:uid(),p_card_id:null,p_kind:'purchase',p_description:'',p_category_id:null,p_purchase_date:null,p_total:null,p_installments:1,p_first_installment:1,p_first_ref_month:null,p_notes:null,p_updated_at:null,...o}).then(r=>r[0]);
async function world(){const u=await mk();await rpc(u,'init_user',{});
 const cat=async(n)=>(await as(u,'select id from categories where name=$1',[n]))[0].id;
 const [P]=await as(u,"insert into accounts(name,opening_balance,opening_date) values('Principal',1000,'2026-12-01') returning *");
 const [R]=await as(u,"insert into accounts(name,type,opening_balance,opening_date,is_available) values('Reserva','savings',500,'2026-12-01',false) returning *");
 const [C]=await rpc(u,'save_card',{p_id:uid(),p_name:'Roxo',p_limit:5000,p_closing_day:10,p_due_day:17,p_archived:false,p_updated_at:null});
 return{u,P:P.id,R:R.id,C,food:await cat('Alimentação'),home:await cat('Moradia'),sal:await cat('Salário'),out:await cat('Outros')}}
await today('2026-12-22');
{const w=await world(),{u}=w;
 await tx(u,{p_description:'Guaraná',p_amount:'8.50',p_account_id:w.P,p_category_id:w.food,p_event_date:'2026-12-22',p_payment_method:'cash'});
 await tx(u,{p_kind:'income',p_amount:5000,p_account_id:w.P,p_category_id:w.sal,p_event_date:'2026-12-05'});
 const al=await tx(u,{p_description:'Aluguel',p_amount:1200,p_account_id:w.P,p_category_id:w.home,p_event_date:'2026-12-05',p_due_date:'2026-12-05',p_status:'pending'});
 const pay=(c)=>rpc(u,'pay_transaction',{p_id:al.id,p_paid_on:'2026-12-05',p_account_id:w.P,p_amount:1210},c);
 const c2=new pg.Client(cfg),c3=new pg.Client(cfg);await c2.connect();await c3.connect();await Promise.all([pay(c2),pay(c3)]);
 eq('pagamento simultâneo: uma linha',(await as(u,"select count(*)::int n from transactions where description='Aluguel'"))[0].n,1);
 eq('pagar de novo com outro valor',await err(()=>rpc(u,'pay_transaction',{p_id:al.id,p_paid_on:'2026-12-05',p_account_id:w.P,p_amount:1})),'JA_PAGO');
 await tx(u,{p_kind:'transfer',p_amount:300,p_account_id:w.P,p_to_account_id:w.R,p_event_date:'2026-12-22'});
 const b5=await buy(u,{p_card_id:w.C.id,p_category_id:w.out,p_total:300,p_installments:3,p_purchase_date:'2026-12-09'});
 const b6=await buy(u,{p_card_id:w.C.id,p_category_id:w.out,p_total:90,p_purchase_date:'2026-12-10'});
 await tx(u,{p_description:'Internet',p_amount:100,p_account_id:w.P,p_category_id:w.home,p_event_date:'2026-12-28',p_due_date:'2026-12-28',p_status:'pending'});
 await tx(u,{p_description:'Energia',p_amount:150,p_account_id:w.P,p_category_id:w.home,p_event_date:'2026-11-20',p_due_date:'2026-11-20',p_status:'pending'});
 await tx(u,{p_kind:'income',p_amount:400,p_account_id:w.P,p_category_id:w.sal,p_event_date:'2026-12-30',p_status:'pending'});
 const snap=async()=>{const d=await j(u,'get_dashboard',{p_month:'2026-12-01'}),[c]=await as(u,'select * from v_cards'),r=await j(u,'get_report',{p_from:'2026-12-01',p_to:'2026-12-01'});
  return[d.balance,d.income.total,d.expense.total,d.result,d.to_pay.total,d.paid.total,d.overdue.total,d.forecast,+c.available_limit,r.months[0].networth]};
 eq('cenário A',await snap(),[4481.5,5400,1508.5,3891.5,200,1210,250,4531.5,4610,4891.5]);
 let d=await j(u,'get_dashboard',{p_month:'2026-12-01'});eq('despesas quebradas',[d.expense.paid,d.expense.pending,d.expense.card],[1218.5,100,190]);
 await rpc(u,'pay_card',{p_id:uid(),p_card_id:w.C.id,p_account_id:w.P,p_amount:100,p_paid_on:'2026-12-22'});
 eq('cenário B: pagar fatura não muda despesa',await snap(),[4381.5,5400,1508.5,3891.5,100,1310,150,4531.5,4710,4891.5]);
 await rpc(u,'refund_purchase',{p_id:uid(),p_purchase_id:b6.id,p_amount:90,p_date:'2026-12-22',p_ref_month:null});
 eq('cenário C',await snap(),[4381.5,5400,1418.5,3981.5,100,1310,150,4531.5,4800,4981.5]);
 eq('estorno a mais',await err(()=>rpc(u,'refund_purchase',{p_id:uid(),p_purchase_id:b6.id,p_amount:1,p_date:'2026-12-22',p_ref_month:null})),'ESTORNO_EXCEDE');
 eq('excluir compra com estorno',await err(()=>rpc(u,'delete_purchase',{p_id:b6.id})),'TEM_ESTORNO');
 eq('vencimentos da compra 5',(await as(u,'select i.due_date from credit_card_installments p join credit_card_invoices i on i.id=p.invoice_id where purchase_id=$1 order by number',[b5.id])).map(r=>r.due_date),['2026-12-17','2027-01-17','2027-02-17']);
 d=await j(u,'get_dashboard',{p_month:'2026-11-01'});eq('novembro',[d.expense.total,d.is_past,d.balance],[150,true,0]);
 await rpc(u,'undo_payment',{p_id:al.id});d=await j(u,'get_dashboard',{p_month:'2026-12-01'});eq('desfazer pagamento',[d.balance,(await as(u,'select status,amount,paid_amount from transactions where id=$1',[al.id]))[0]],[5591.5,{status:'pending',amount:'1200.00',paid_amount:null}]);
 // segurança
 const v=await mk();await rpc(v,'init_user',{});
 for(const t of ['transactions','accounts','categories','credit_cards','recurring_transactions','credit_card_invoices','credit_card_purchases','credit_card_installments','financial_goals','monthly_budgets','v_entries','v_accounts','v_invoices','v_cards','v_payables']){
  eq('anon negado '+t,await err(()=>as(null,`select * from ${t}`,[],adm,'anon')),'42501');
  eq('B não vê A '+t,(await as(v,`select * from ${t}${t==='categories'?" where user_id<>auth.uid()":''}`)).length,0)}
 const guard=['transactions','credit_cards','recurring_transactions','credit_card_invoices','credit_card_purchases','credit_card_installments'];
 for(const t of guard){if(t!=='recurring_transactions'){eq('patch direto '+t,await err(()=>as(u,`update ${t} set created_at=now()`)),'ESCRITA_DIRETA');eq('delete direto '+t,await err(()=>as(u,`delete from ${t}`)),'ESCRITA_DIRETA')}eq('truncate '+t,await err(()=>as(u,`truncate ${t} cascade`)),'42501')}
 eq('insert direto',await err(()=>as(u,"insert into credit_cards(name,credit_limit,closing_day,due_day) values('x',1,1,1)")),'ESCRITA_DIRETA');
 eq('patch kind categoria',await err(()=>as(u,"update categories set kind='income'")),'42501');
 eq('patch user_id',await err(()=>as(u,'update accounts set user_id=$1',[v])),'42501');
 eq('insert p/ outro usuário',await err(()=>as(v,"insert into accounts(user_id,name,opening_date) values($1,'x','2026-01-01')",[u])),'42501');
 const vc=(await as(v,"select id from categories where name='Outros'"))[0].id;const[va]=await as(v,"insert into accounts(name,opening_date) values('V','2026-01-01') returning id");
 eq('B usa conta de A',await err(()=>tx(v,{p_amount:1,p_account_id:w.P,p_category_id:vc,p_event_date:'2026-12-20'})),'CONTA_INVALIDA');
 eq('B usa categoria de A',await err(()=>tx(v,{p_amount:1,p_account_id:va.id,p_category_id:w.food,p_event_date:'2026-12-20'})),'CATEGORIA_INVALIDA');
 eq('B edita lançamento de A',await err(()=>rpc(v,'pay_transaction',{p_id:al.id,p_paid_on:'2026-12-20',p_account_id:va.id,p_amount:1})),'NAO_ENCONTRADO');
 eq('B exclui de A',(await rpc(v,'delete_transaction',{p_id:al.id}))[0].delete_transaction,false);
 eq('B paga cartão de A',await err(()=>rpc(v,'pay_card',{p_id:uid(),p_card_id:w.C.id,p_account_id:va.id,p_amount:1,p_paid_on:'2026-12-20'})),'NAO_ENCONTRADO');
 eq('id de A usado por B',await err(()=>tx(v,{p_id:al.id,p_amount:1,p_account_id:va.id,p_category_id:vc,p_event_date:'2026-12-20'})),'JA_REGISTRADO');
 for(const f of (await adm.query("select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname in('public','app')")).rows)eq('anon sem execute '+f.f,(await adm.query("select has_function_privilege('anon',$1,'execute') x",[f.f])).rows[0].x,false);
 eq('nenhuma security definer',(await adm.query("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname in('public','app') and prosecdef")).rows[0].n,0);
 await adm.query('delete from auth.users where id=$1',[u]);
 eq('usuário removido leva tudo',(await adm.query('select (select count(*) from transactions where user_id=$1)+(select count(*) from credit_card_installments where user_id=$1) n',[u])).rows[0].n,'0');
 await c2.end();await c3.end()}
{const w=await world(),{u}=w,o={p_card_id:w.C.id,p_category_id:w.out};
 const b=await buy(u,{...o,p_total:100,p_installments:3,p_purchase_date:'2026-12-01'});
 eq('100 em 3x',(await as(u,'select amount from credit_card_installments where purchase_id=$1 order by number',[b.id])).map(r=>r.amount),['33.34','33.33','33.33']);
 eq('0,02 em 3x',await err(()=>buy(u,{...o,p_total:'0.02',p_installments:3,p_purchase_date:'2026-12-01'})),'DADOS_INVALIDOS');
 const e=await buy(u,{...o,p_id:b.id,p_total:101,p_installments:2,p_purchase_date:'2026-12-01',p_updated_at:(await as(u,'select updated_at::text x from credit_card_purchases where id=$1',[b.id]))[0].x});
 eq('editar recria parcelas',(await as(u,'select amount from credit_card_installments where purchase_id=$1 order by number',[b.id])).map(r=>r.amount),['50.50','50.50']);
 eq('aba velha',await err(()=>buy(u,{...o,p_id:b.id,p_total:102,p_purchase_date:'2026-12-01',p_updated_at:'2020-01-01'})),'DESATUALIZADO');
 await rpc(u,'delete_purchase',{p_id:b.id});
 await buy(u,{...o,p_total:500,p_purchase_date:'2026-12-02'});await buy(u,{...o,p_total:400,p_purchase_date:'2026-12-12'});
 const inv=async()=>(await as(u,"select open_amount,status from v_invoices where total>0 order by ref_month")).map(r=>r.open_amount+' '+r.status);
 const pc=a=>rpc(u,'pay_card',{p_id:uid(),p_card_id:w.C.id,p_account_id:w.P,p_amount:a,p_paid_on:'2026-12-20'});
 eq('acima da dívida',await err(()=>pc('900.01')),'VALOR_ACIMA_DA_DIVIDA');
 const [p1]=await pc(200);eq('parcial',await inv(),['300.00 overdue','400.00 open']);
 await pc(700);eq('quitado',await inv(),['0.00 paid','0.00 open']);
 await rpc(u,'delete_transaction',{p_id:p1.id});eq('desfaz 200',await inv(),['0.00 paid','200.00 open'])}
{const w=await world(),{u}=w,o={p_card_id:w.C.id,p_category_id:w.out};
 const b=await buy(u,{...o,p_total:350,p_installments:10,p_first_installment:4,p_purchase_date:'2026-09-15'});
 const r=await as(u,'select number,amount,competence_date c,i.due_date d from credit_card_installments p join credit_card_invoices i on i.id=p.invoice_id where purchase_id=$1 order by number',[b.id]);
 eq('4 de 10',[r.length,r[0].amount,r[0].c,r[0].d,r[6].number,r[6].c],[7,'50.00','2026-12-15','2027-01-17',10,'2027-06-15']);
 const w2=await world();await buy(w2.u,{p_card_id:w2.C.id,p_kind:'opening',p_total:250,p_purchase_date:'2026-12-20'});
 let d=await j(w2.u,'get_dashboard',{p_month:'2026-12-01'}),c=(await as(w2.u,'select * from v_cards'))[0],rp=await j(w2.u,'get_report',{p_from:'2026-12-01',p_to:'2026-12-01'});
 eq('dívida anterior',[d.expense.total,c.available_limit,rp.months[0].networth],[0,'4750.00',1250])}
const rec=(u,o)=>rpc(u,'save_recurring',{p_id:uid(),p_kind:'expense',p_description:'R',p_amount:10,p_category_id:null,p_account_id:null,p_card_id:null,p_payment_method:null,p_frequency:'monthly',p_start_date:null,p_end_date:null,p_count:null,p_notes:null,...o}).then(r=>r[0]);
{const w=await world(),{u}=w;
 await rec(u,{p_amount:'39.90',p_category_id:w.out,p_card_id:w.C.id,p_start_date:'2026-12-15'});
 let c=(await as(u,'select * from v_cards'))[0],d=await j(u,'get_dashboard',{p_month:'2027-01-01'});
 eq('assinatura no cartão',[c.available_limit,d.expense.total,(await as(u,"select count(*)::int n from transactions"))[0].n],['4960.10',39.9,0]);
 const r=await rec(u,{p_category_id:w.home,p_account_id:w.P,p_start_date:'2027-01-31'});
 const l=()=>as(u,'select id,occurrence_date o,due_date from transactions where recurring_id=$1 order by 2',[r.id]);let x=await l();
 eq('mensal dia 31',[x.length,x[0].o,x[1].o,x[2].o,x[11].o],[12,'2027-01-31','2027-02-28','2027-03-31','2027-12-31']);
 eq('gerar de novo',(await rpc(u,'generate_recurring',{}))[0].generate_recurring,0);
 await rpc(u,'delete_transaction',{p_id:x[3].id});eq('excluída não volta',[(await rpc(u,'generate_recurring',{}))[0].generate_recurring,(await l()).length],[0,11]);
 eq('duas gerações simultâneas',await(async()=>{await today('2027-01-05');const a=new pg.Client(cfg),b=new pg.Client(cfg);await a.connect();await b.connect();const q=await Promise.all([rpc(u,'generate_recurring',{},a),rpc(u,'generate_recurring',{},b)]);await a.end();await b.end();await today('2026-12-22');return q.map(z=>z[0].generate_recurring).sort()})(),[0,2]);
 await rpc(u,'update_recurring',{p_id:r.id,p_from:'2027-05-31',p_description:'Novo',p_amount:20,p_category_id:w.home,p_account_id:w.P,p_payment_method:null,p_notes:null});
 eq('esta e próximas',(await as(u,'select amount,count(*)::int n from transactions where recurring_id=$1 group by 1 order by 1',[r.id])),[{amount:'10.00',n:3},{amount:'20.00',n:9}]);
 await rpc(u,'end_recurring',{p_id:r.id,p_from:'2027-05-01'});eq('encerrar',[(await l()).length,(await rpc(u,'generate_recurring',{}))[0].generate_recurring],[3,0]);
 const s=await rec(u,{p_category_id:w.home,p_account_id:w.P,p_frequency:'monthly',p_start_date:'2027-01-10',p_count:3});eq('3x',(await as(u,'select count(*)::int n from transactions where recurring_id=$1',[s.id]))[0].n,3);
 const wk=await rec(u,{p_category_id:w.home,p_account_id:w.P,p_frequency:'weekly',p_start_date:'2026-12-25',p_end_date:'2027-01-15'});eq('semanal',(await as(u,'select occurrence_date o from transactions where recurring_id=$1 order by 1',[wk.id])).map(q=>q.o),['2026-12-25','2027-01-01','2027-01-08','2027-01-15']);
 eq('anual bissexto',(await adm.query("select array_agg(app.occurrence('2028-02-29','yearly',n)::text order by n) a from generate_series(1,4) n")).rows[0].a,['2029-02-28','2030-02-28','2031-02-28','2032-02-29']);
 eq('conta com recorrência não arquiva',await err(async()=>{await rec(u,{p_category_id:w.home,p_account_id:w.P,p_start_date:'2026-12-25'});return as(u,'update accounts set archived_at=now() where id=$1',[w.P])}),'CONTA_COM_RECORRENCIA')}
{const w=await world(),{u}=w;
 const id=uid(),base={p_id:id,p_amount:10,p_account_id:w.P,p_category_id:w.food,p_event_date:'2026-12-20'};const a=await tx(u,base),b=await tx(u,base);eq('reenvio',[a.id===b.id,(await as(u,'select count(*)::int n from transactions'))[0].n],[true,1]);
 eq('mesmo id outro valor',await err(()=>tx(u,{...base,p_amount:11})),'JA_REGISTRADO');
 for(const[n,o,e]of[['negativo',{p_amount:-1},'DADOS_INVALIDOS'],['3 casas',{p_amount:'1.005'},'DADOS_INVALIDOS'],['NaN',{p_amount:'NaN'},'DADOS_INVALIDOS'],['futuro pago',{p_event_date:'2026-12-23'},'DATA_FUTURA'],['antes do saldo',{p_event_date:'2026-11-30'},'DATA_ANTES_DO_SALDO_INICIAL'],['receita c/ cat despesa',{p_kind:'income'},'CATEGORIA_INVALIDA'],['transferir p/ si',{p_kind:'transfer',p_to_account_id:w.P},'CONTA_INVALIDA'],['pagamento via save',{p_kind:'card_payment'},'DADOS_INVALIDOS']])eq(n,await err(()=>tx(u,{...base,p_id:uid(),...o})),e);
 eq('opening_date NaN',await err(()=>as(u,"insert into accounts(name,opening_balance,opening_date) values('n','NaN','2026-01-01')")),'23514');
 eq('excluir conta em uso',await err(()=>as(u,'delete from accounts where id=$1',[w.P])),'23503');
 eq('mover saldo inicial p/ depois',await err(()=>as(u,"update accounts set opening_date='2026-12-21' where id=$1",[w.P])),'DATA_ANTES_DO_SALDO_INICIAL');
 await today('2027-02-10');const c=await tx(u,{p_amount:77,p_account_id:w.P,p_category_id:w.home,p_event_date:'2027-01-20',p_due_date:'2027-01-20',p_status:'pending'});await rpc(u,'pay_transaction',{p_id:c.id,p_paid_on:'2027-02-05',p_account_id:w.P,p_amount:77});
 const r=await j(u,'get_report',{p_from:'2027-01-01',p_to:'2027-02-01'});eq('competência x caixa',r.months.map(m=>[m.expense,m.balance]),[[77,1490],[0,1413]]);await today('2026-12-22');
 await adm.query("insert into transactions(user_id,kind,description,amount,event_date,status,paid_on,paid_amount,account_id,category_id) select $1,'expense','c',0.01,'2026-12-10','paid','2026-12-10',0.01,$2,$3 from generate_series(1,1200)",[u,w.P,w.food]);
 eq('1200 centavos',(await j(u,'get_dashboard',{p_month:'2026-12-01'})).expense.total,22);
 const[cc]=await as(u,'select *,updated_at::text t from credit_cards');for(const m of['2026-12-01','2026-12-12'])await buy(u,{p_card_id:cc.id,p_category_id:w.out,p_total:30,p_installments:3,p_purchase_date:m});
 await rpc(u,'save_card',{p_id:cc.id,p_name:'Roxo',p_limit:5000,p_closing_day:5,p_due_day:12,p_archived:false,p_updated_at:cc.t});
 eq('novo fechamento só nas futuras',(await as(u,'select closing_date c from credit_card_invoices order by ref_month')).map(q=>q.c),['2026-12-10','2027-01-10','2027-02-05','2027-03-05']);
 eq('data de fatura inválida',await err(async()=>rpc(u,'set_invoice_dates',{p_invoice_id:(await as(u,"select id from credit_card_invoices where ref_month='2027-01-01'"))[0].id,p_closing:'2027-02-06',p_due:'2027-02-10'})),'DATAS_DA_FATURA')}
// regressões da 1ª auditoria
{const w=await world(),{u}=w,q={p_id:w.C.id,p_name:'Roxo',p_limit:5000,p_archived:false};const ver=async()=>(await as(u,'select updated_at::text t from credit_cards'))[0].t;
 const b0=await buy(u,{p_card_id:w.C.id,p_category_id:w.out,p_total:5,p_purchase_date:'2026-08-20'});eq('A05 sem fatura de dezembro antes',(await as(u,"select count(*)::int n from credit_card_invoices where ref_month='2026-12-01'"))[0].n,0);
 await rpc(u,'save_card',{...q,p_closing_day:28,p_due_day:8,p_updated_at:await ver()});await buy(u,{p_card_id:w.C.id,p_category_id:w.out,p_total:10,p_purchase_date:'2026-12-22'});
 eq('A05 dias novos não reabrem fatura fechada',(await as(u,"select closing_date c,status from v_invoices where total=10"))[0],{c:'2027-01-10',status:'open'});await rpc(u,'delete_purchase',{p_id:b0.id});
 await buy(u,{p_card_id:w.C.id,p_category_id:w.out,p_total:30,p_installments:3,p_purchase_date:'2026-12-22'});const f=(await as(u,"select id from credit_card_invoices where ref_month='2027-02-01'"))[0].id;
 await rpc(u,'set_invoice_dates',{p_invoice_id:f,p_closing:'2027-02-20',p_due:'2027-03-05'});await rpc(u,'save_card',{...q,p_limit:9000,p_closing_day:28,p_due_day:8,p_updated_at:await ver()});
 eq('A06 mudar limite preserva datas',(await as(u,'select closing_date c from credit_card_invoices where id=$1',[f]))[0].c,'2027-02-20');
 const pay=()=>rpc(u,'pay_card',{p_id:uid(),p_card_id:w.C.id,p_account_id:w.P,p_amount:20,p_paid_on:'2026-12-22',p_expected_open:40});await pay();eq('A13 segunda aba recusada',await err(pay),'DESATUALIZADO');
 const r=await rec(u,{p_category_id:w.home,p_account_id:w.P,p_start_date:'2026-12-22',p_count:3,p_first_paid:true});eq('A11 primeira já paga',(await as(u,'select status from transactions where recurring_id=$1 order by occurrence_date',[r.id])).map(x=>x.status),['paid','pending','pending']);
 await tx(u,{p_description:'GUARANÁ',p_amount:1,p_account_id:w.P,p_category_id:w.food,p_event_date:'2026-12-20'});eq('A08 busca sem acento',(await as(u,"select count(*)::int n from v_entries where search_text ilike '%guarana%'"))[0].n,1)}
{const w=await world(),{u}=w;const t0=(await as(u,'select updated_at::text t from credit_cards'))[0].t;
 await rpc(u,'save_card',{p_id:w.C.id,p_name:'Roxo',p_limit:5000,p_closing_day:28,p_due_day:8,p_archived:false,p_updated_at:t0});await buy(u,{p_card_id:w.C.id,p_category_id:w.out,p_total:10,p_purchase_date:'2026-12-22'});
 eq('A29 corrigir cadastro sem compras',(await as(u,"select closing_date c,due_date d from v_invoices where total>0"))[0],{c:'2026-12-28',d:'2027-01-08'});
 const id=uid(),o={p_id:id,p_category_id:w.home,p_account_id:w.P,p_start_date:'2026-12-22',p_count:3,p_first_paid:true};await rec(u,o);eq('A32 reenvio igual',(await rec(u,o)).id,id);for(const x of [{p_description:'Z'},{p_count:4},{p_first_paid:false}])eq('A32 reenvio diferente',await err(()=>rec(u,{...o,...x})),'JA_REGISTRADO');
 eq('A31 outros idiomas',(await adm.query("select app.fold('Ångström Dvořák GUARANÁ pão') f")).rows[0].f,'angstrom dvorak guarana pao')}
await real(); await adm.end(); console.log(`${ok} passaram, ${bad} falharam`); process.exit(bad?1:0);
