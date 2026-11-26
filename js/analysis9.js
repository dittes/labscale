'use strict';
// One-way MANOVA: Wilks, Pillai, Hotelling–Lawley and Roy with F approximations, plus univariate follow-up ANOVAs.
(()=>{
  const chol=S=>{const n=S.length,L=Array.from({length:n},()=>new Array(n).fill(0));
    for(let i=0;i<n;i++)for(let j=0;j<=i;j++){let s=S[i][j];for(let k=0;k<j;k++)s-=L[i][k]*L[j][k];if(i===j){if(s<=1e-12)return null;L[i][i]=Math.sqrt(s)}else L[i][j]=s/L[j][j]}return L};
  const lowerInv=L=>{const n=L.length,I=Array.from({length:n},()=>new Array(n).fill(0));
    for(let c=0;c<n;c++)for(let i=0;i<n;i++){let s=i===c?1:0;for(let k=0;k<i;k++)s-=L[i][k]*I[k][c];I[i][c]=s/L[i][i]}return I};
  const mul=(A,B)=>A.map(r=>B[0].map((_,j)=>r.reduce((s,v,k)=>s+v*B[k][j],0))),tr=A=>A[0].map((_,j)=>A.map(r=>r[j]));
  def('manova1','Statistics','One-Way MANOVA',[col('g','Group column','x'),cols('ys','Response columns (two or more)','y'),ALPHA],({g:gi,ys,alpha},ctx)=>{
    ys=ys.filter(c=>c!==gi);const p=ys.length;if(p<2)return warn('Select at least two response columns.');
    const G=ctx.raw(gi),V=ys.map(c=>ctx.vals(c)),n0=Math.max(G.length,...V.map(v=>v.length)),rows=[];
    for(let i=0;i<n0;i++)if(!rawBad(G[i])&&V.every(v=>Number.isFinite(v[i])))rows.push(i);
    const lv=[...new Set(rows.map(i=>String(G[i])))],k=lv.length,N=rows.length;
    if(k<2)return warn('The group column needs at least two groups.');if(N-k<p)return warn(`Too few observations: need at least ${p+k} complete rows.`);
    const gm=new Array(p).fill(0),means=lv.map(()=>new Array(p).fill(0)),cnt=new Array(k).fill(0),gix=rows.map(i=>lv.indexOf(String(G[i])));
    rows.forEach((i,r)=>{cnt[gix[r]]++;for(let j=0;j<p;j++){means[gix[r]][j]+=V[j][i];gm[j]+=V[j][i]}});
    means.forEach((m,g)=>m.forEach((_,j)=>m[j]/=cnt[g]));gm.forEach((_,j)=>gm[j]/=N);
    const Hm=Array.from({length:p},()=>new Array(p).fill(0)),Em=Array.from({length:p},()=>new Array(p).fill(0));
    means.forEach((m,g)=>{for(let a=0;a<p;a++)for(let b=0;b<p;b++)Hm[a][b]+=cnt[g]*(m[a]-gm[a])*(m[b]-gm[b])});
    rows.forEach((i,r)=>{const m=means[gix[r]];for(let a=0;a<p;a++)for(let b=0;b<p;b++)Em[a][b]+=(V[a][i]-m[a])*(V[b][i]-m[b])});
    const L=chol(Em);if(!L)return warn('The within-group covariance matrix is singular (a response is constant or a linear combination of others).');
    const Li=lowerInv(L),lam=Mx.jacobi(mul(mul(Li,Hm),tr(Li))).vals.map(v=>Math.max(0,v));
    const vh=k-1,ve=N-k,s=Math.min(p,vh),m=(Math.abs(p-vh)-1)/2,nn=(ve-p-1)/2,out=[];
    const wilks=lam.reduce((a,l)=>a/(1+l),1),t=p*p+vh*vh-5>0?Math.sqrt((p*p*vh*vh-4)/(p*p+vh*vh-5)):1,w=ve+vh-(p+vh+1)/2,d1w=p*vh,d2w=w*t-(p*vh-2)/2,Fw=(1-Math.pow(wilks,1/t))/Math.pow(wilks,1/t)*d2w/d1w;
    out.push(['Wilks’ lambda',wilks,Fw,d1w,d2w]);
    const pil=lam.reduce((a,l)=>a+l/(1+l),0),d1p=s*(2*m+s+1),d2p=s*(2*nn+s+1);out.push(['Pillai’s trace',pil,(d2p/d1p)*pil/(s-pil),d1p,d2p]);
    const hl=lam.reduce((a,l)=>a+l,0),d2h=2*(s*nn+1);out.push(['Hotelling–Lawley trace',hl,d2h*hl/(s*s*(2*m+s+1)),d1p,d2h]);
    const roy=Math.max(...lam),rr=Math.max(p,vh),d2r=ve-rr+vh;out.push(['Roy’s largest root',roy,roy*d2r/rr,rr,d2r]);
    const rowsOut=out.map(([nm,v,F_,a,b])=>{const pv=Mx.fsf(F_,a,b);return[nm,F(v),F(F_),F(a),F(b),PV(pv)+(pv<alpha?' *':'')]});
    const uni=ys.map((c,j)=>{const Fj=(Hm[j][j]/vh)/(Em[j][j]/ve),pv=Mx.fsf(Fj,vh,ve);return[ctx.name(c,true),F(Hm[j][j]),F(Em[j][j]),F(Fj),PV(pv)+(pv<alpha/p?' *':'')]});
    const head=['Group','n',...ys.map(c=>'Mean '+ctx.name(c,true))];
    return{html:KV([['Groups',k],['Responses',p],['Observations',N],['Hypothesis df',vh],['Error df',ve]])+
      H('Multivariate tests')+T(['Statistic','Value','F','Num df','Den df','Prob>F'],rowsOut)+
      `<p class="note">Pillai’s trace is the most robust to unequal covariance matrices. Roy’s F is an upper bound (its p-value is a lower bound). * p < α.</p>`+
      H('Group means')+T(head,lv.map((l,g)=>[esc(l),cnt[g],...means[g].map(v=>F(v))]))+
      H('Univariate follow-up ANOVAs')+T(['Response','SS between','SS within','F','Prob>F'],uni)+`<p class="note">* p < α / ${p} (Bonferroni across responses).</p>`};
  });
})();
