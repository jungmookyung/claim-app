/* 메트라이프생명 보험금 청구서 (인쇄 Code 01-09-00459 · 인쇄일자 2026-09-21) — 좌표 단위: pt, 원점 좌상단, 페이지 번호는 0부터
   1쪽 청구서 · 2~3쪽 [필수] 개인(신용)정보 처리 상세동의서 [2-1][2-2] · 4쪽 [선택] 청구·지급 내역 안내 동의서 · 5쪽 청구서류 안내 · 6쪽 청구·지급 절차 안내 */
(function(){
  var S=9;
  function digits(s){ return String(s||'').replace(/[^0-9]/g,''); }
  function ymd(v){ if(!v) return null; var a=v.split('-'); if(a.length<3) return null; return {y:a[0], m1:String(+a[1]), d1:String(+a[2])}; }
  function telParts(t){ var p=String(t||'').split(/[^0-9]+/).filter(Boolean); if(p.length===3) return p;
    var s=digits(t); if(!s) return null;
    if(s.length===11) return [s.slice(0,3),s.slice(3,7),s.slice(7)];
    if(s.length===10) return s.indexOf('02')===0?[s.slice(0,2),s.slice(2,6),s.slice(6)]:[s.slice(0,3),s.slice(3,6),s.slice(6)];
    if(s.length===9&&s.indexOf('02')===0) return [s.slice(0,2),s.slice(2,5),s.slice(5)];
    return null; }
  // 1쪽 네모 중심
  var CB={
    why:{'입원':[92.6,149.2],'수술':[128.4,149.2],'통원':[164.2,149.2],'진단':[222.2,149.2],'장해':[258.0,149.2],'사망':[293.8,149.2],'기타':[329.6,149.2]},
    cause:{'질병':[130.5,166.5],'재해':[168.8,166.5]},
    autopay:{'예':[106.3,452.4],'아니오':[138.9,452.4]},
    how:{'문자':[99.3,476.2],'e-mail':[168.1,476.2],'전화':[215.5,476.2],'우편':[253.8,476.2]}
  };
  // 동의서 네모 — no: 동의하지 않음, yes: 동의함 (네모 한 변 약 8pt)
  var NO=415.9, YES=502.4;
  var CONSENT={
    collect:{page:1, rows:{uid:318.6,sens:393.1,credit:468.8}},
    inquire:{page:1, rows:{uid:639.0,sens:682.6,credit:742.3}},
    provide:{page:2, rows:{uid:342.4,sens:415.4,credit:496.1}},
    optional:{page:3, rows:{sens:438.7,credit:506.8}}
  };
  // 동의서 서명표: 피보험자·수익자1 줄 / 법정대리인 (부)·(모) 줄 — 3쪽 기준, 4쪽은 15.9pt 위
  var ROW={2:{a:[551.8,580.2],b:[580.2,608.5]}, 3:{a:[535.9,564.2],b:[564.2,592.6]}};
  function guardRow(g){ return /모|어머니|엄마/.test(g||'')?'b':'a'; }
  function guardName(g){ return String(g||'').replace(/^\s*[\(（]?\s*(부|모|아버지|어머니|아빠|엄마)\s*[\)）]?\s*[:·]?\s*/,'').trim()||String(g||''); }
  function fill(d,opt){
    opt=opt||{};
    var pg={0:[],1:[],2:[],3:[]}, p1=pg[0];
    function T(arr,box,v,o){ if(v) arr.push(Object.assign({t:'text',box:box,v:String(v),s:S},o||{})); }
    function Wt(arr,box){ arr.push({t:'rect',box:box,fill:'#fff'}); }
    function C(arr,pt,sz){ if(pt) arr.push({t:'check',cx:pt[0],cy:pt[1],sz:sz||1.5}); }
    var injury=d.atype==='상해'||d.atype==='교통사고';
    var care=d.care||'', cov=d.cov||[], inpat=/입원/.test(care), outpat=/통원/.test(care);
    // 1. 청구 관련사항 — 청구 사유
    if(inpat||cov.indexOf('입원일당')>=0) C(p1,CB.why['입원']);
    if(cov.indexOf('수술비')>=0) C(p1,CB.why['수술']);
    if(outpat) C(p1,CB.why['통원']);
    if(cov.indexOf('진단비')>=0) C(p1,CB.why['진단']);
    if(cov.indexOf('후유장해')>=0) C(p1,CB.why['장해']);
    if(cov.indexOf('사망')>=0) C(p1,CB.why['사망']);
    if(cov.indexOf('비용')>=0){ C(p1,CB.why['기타']); T(p1,[357,141,396,157],'비용',{s:8,align:'center'}); }
    // 청구내용 — 발생원인 · 발생(발병)일시 · 발생장소 · 발생경위
    C(p1,CB.cause[injury?'재해':'질병']);
    var ad=ymd(d.date);
    if(ad){ T(p1,[259,158,294.5,174.5],ad.y,{align:'right'}); T(p1,[304.2,158,316,174.5],ad.m1,{align:'center'}); T(p1,[325,158,337,174.5],ad.d1,{align:'center'}); }
    if(d.time){ var hm=d.time.split(':'); T(p1,[345.8,158,357.8,174.5],String(+hm[0]),{align:'center'}); if(hm[1]) T(p1,[366.6,158,378.6,174.5],hm[1],{align:'center'}); }
    if(injury) T(p1,[436,158,557,174.5],d.place,{s:8,k:'발생장소'});
    var st=[]; if(d.dx) st.push((injury?'진단명: ':'병명: ')+d.dx); if(d.story) st.push(d.story);
    if(st.length){ Wt(p1,[341,176.2,558,208.2]); T(p1,[121,176,556,208.5],st.join(' / '),{wrap:2,s:8.5,k:'발생경위'}); }
    // 2. 피보험자 정보 (주민번호 '-'는 331~334, 휴대폰 '-'는 472.5~475.5 · 505.7~508.7에 인쇄돼 있음)
    T(p1,[120,236.5,228.5,264],d.insured.name,{align:'center',k:'피보험자 성명'});
    var rr=digits(d.insured.rrn);
    if(rr){ T(p1,[275,236.5,329.5,264],rr.slice(0,6),{align:'right',s:10}); T(p1,[336,236.5,390,264],rr.slice(6),{s:10}); }
    var tp=telParts(d.insured.tel);
    if(tp){ T(p1,[436,236.5,471,264],tp[0],{align:'center',s:10}); T(p1,[476.5,236.5,505,264],tp[1],{align:'center',s:10}); T(p1,[509.5,236.5,557,264],tp[2],{align:'center',s:10}); }
    else T(p1,[436,236.5,557,264],d.insured.tel);
    // 3. 보험수익자 정보 — 수익자: 입력한 보험수익자, 없으면 피보험자. 미성년자면 대표친권인(법정대리인)
    var self=!d.beneficiary||d.beneficiary===d.insured.name;
    var bn=d.guardian?guardName(d.guardian):(d.beneficiary||d.insured.name);
    if(bn){ Wt(p1,[120,322.6,228.5,336.2]); T(p1,[120,321.8,228.5,337],bn+(d.guardian?' (대표친권인)':''),{align:'center',k:'수익자 성명'}); }
    if(self&&!d.guardian){
      if(d.insured.rrn){ Wt(p1,[274.5,322.6,390.2,336.2]); T(p1,[274.5,321.8,390.2,337],d.insured.rrn,{align:'center'}); }
      if(d.insured.tel){ Wt(p1,[434.6,322.6,557.4,336.2]); T(p1,[434.6,321.8,557.4,337],d.insured.tel,{align:'center'}); }
      T(p1,[121,337.5,389,368],d.insured.addr,{wrap:2,s:8.5,k:'수익자 주소'});
      T(p1,[436,337.5,557,352.5],d.insured.job,{s:8,k:'수익자 직업'});
      var em=String(d.insured.email||''), at=em.indexOf('@');
      if(at>0){ T(p1,[435,353,489.5,368],em.slice(0,at),{align:'right',s:8,k:'e-mail'}); T(p1,[500,353,557,368],em.slice(at+1),{s:8,k:'e-mail'}); }
      else T(p1,[435,353,489.5,368],em,{align:'right',s:8});
    }
    // 계좌정보 — 보험료 자동이체 계좌로 받기면 '예', 계좌를 적었으면 '아니오'
    if(d.autopay) C(p1,CB.autopay['예']);
    else if(d.acct||d.bank) C(p1,CB.autopay['아니오']);
    T(p1,[275,431,390,446],d.bank,{align:'center',k:'은행'});
    if(d.acctHolder){ Wt(p1,[434.6,431.5,557.4,445.4]); T(p1,[434.6,431,557.4,446],d.acctHolder,{align:'center',k:'예금주'}); }
    if(d.acct){ Wt(p1,[274.5,447,557.4,460.9]); T(p1,[274.5,446.6,557.4,461.4],d.acct,{align:'center',k:'계좌번호'}); }
    // 안내방법 (미체크·우편만 체크면 문자가 기본 발송 — 양식 안내)
    var nt=d.notice||[];
    if(nt.indexOf('문자메시지')>=0||nt.indexOf('알림톡')>=0) C(p1,CB.how['문자']);
    if(nt.indexOf('e-mail')>=0) C(p1,CB.how['e-mail']);
    if(nt.indexOf('유선(전화)')>=0) C(p1,CB.how['전화']);
    if(nt.indexOf('우편')>=0) C(p1,CB.how['우편']);
    // 4. 확인 및 서명 — 신청일 · 수익자(청구자) · 대표친권자
    var wd=ymd(d.writeDate);
    if(wd){ T(p1,[66,675,103,694],wd.y,{align:'right',s:10}); T(p1,[116,675,130.5,694],wd.m1,{align:'center',s:10}); T(p1,[143,675,157.5,694],wd.d1,{align:'center',s:10}); }
    var claimant=d.guardian?d.insured.name:bn;
    T(p1,[261,675,322,694],claimant,{align:'center',k:'수익자(청구자) 성명'});
    if(d.guardian) T(p1,[445,675,505,694],guardName(d.guardian),{align:'center',k:'대표친권자 성명'});
    // 동의서 3쪽 서명표 성명 · 날짜
    function names(p){ var R=ROW[p];
      T(pg[p],[113,R.a[0],191,R.a[1]],d.insured.name,{align:'center',k:'동의서 피보험자 성명'});
      if(!self) T(pg[p],[113,R.b[0],191,R.b[1]],d.beneficiary,{align:'center',k:'동의서 수익자 성명'});
      if(d.guardian){ var r=R[guardRow(d.guardian)]; T(pg[p],[389,r[0],454,r[1]],guardName(d.guardian),{align:'center',k:'법정대리인 성명'}); }
      if(wd){ T(pg[p],[230,731,276,750],wd.y,{align:'right',s:10}); T(pg[p],[288,731,311,750],wd.m1,{align:'center',s:10}); T(pg[p],[323,731,346.5,750],wd.d1,{align:'center',s:10}); }
    }
    names(2);
    // ---- 전자서명본: 고객이 서명 화면에서 직접 고른 동의 + 서명 이미지
    var e=opt.sign;
    if(e){
      var v=e.consents||{};
      ['collect','inquire','provide','optional'].forEach(function(g){ var c=CONSENT[g], a=v[g]||{};
        Object.keys(c.rows).forEach(function(k){ if(a[k]===true||a[k]===false) pg[c.page].push({t:'check',cx:a[k]?YES:NO,cy:c.rows[k],sz:1.6}); }); });
      var o=v.optional||{}, optChosen=o.sens!=null||o.credit!=null;
      if(optChosen) names(3);   // 4쪽 [선택] 동의서는 고객이 골랐을 때만 성명·날짜·서명
      var guard=e.mainRole==='법정대리인';
      // 1쪽: 수익자(청구자) 서명 · 미성년자는 대표친권자 서명
      if(e.main&&guard) p1.push({t:'img',box:[503,672,557,697],img:e.main});
      else if(e.main&&self) p1.push({t:'img',box:[318,672,372,697],img:e.main});
      if(e.bene&&!self) p1.push({t:'img',box:[318,672,372,697],img:e.bene});
      // 3쪽(·4쪽) 동의서 서명표
      [2].concat(optChosen?[3]:[]).forEach(function(p){ var R=ROW[p];
        if(e.main){ if(guard){ var r=R[guardRow(d.guardian)]; pg[p].push({t:'img',box:[506,r[0]+1,557,r[1]-1],img:e.main}); }
                    else pg[p].push({t:'img',box:[205,R.a[0]+1,292,R.a[1]-1],img:e.main}); }
        if(e.bene&&!self) pg[p].push({t:'img',box:[205,R.b[0]+1,292,R.b[1]-1],img:e.bene});
      });
    }
    return pg;
  }
  window.CLAIM_FORMS=window.CLAIM_FORMS||{};
  window.CLAIM_FORMS['메트라이프생명']={
    id:'metlife',
    version:'메트라이프생명 보험금 청구서 (2026.09 인쇄본)', checkPages:'2~3쪽 (4쪽은 선택)',
    size:[595.276,841.89],
    pdfUrl:'forms/metlife-life/claim.pdf', bg:'forms/metlife-life/p1.jpg',
    docs:['forms/metlife-life/p2.jpg','forms/metlife-life/p3.jpg','forms/metlife-life/p4.jpg'],
    printPages:[0,1,2,3,4,5], faxPages:[0,1,2,3],
    signGuide:'서명 1쪽·3쪽(4쪽은 선택 동의) · 동의 체크 2~3쪽 · 1쪽 신원확인증 발급일(필수)·해외정보 — 고객 직접. 미성년자는 3쪽 법정대리인 (부)/(모) 칸 확인',
    fill:fill
  };
})();
