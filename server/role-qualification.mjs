import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const REPO = "appsworld2027/parent-plus-ai-org";
const root = "repos/" + REPO;
const MAX = 65536;
const MAX_FIXTURES=33, MAX_ARTIFACTS=66;
const sha256=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const scenario=f=>f.id.includes("-adversarial-")?"adversarial":f.id.includes("-edge-")?"edge":"normal";
function validCatalog(fixtures){
  if(!Array.isArray(fixtures)||fixtures.length<1||fixtures.length>MAX_FIXTURES||
    new Set(fixtures.map(f=>f?.id)).size!==fixtures.length||
    fixtures.some(f=>!f||typeof f.id!=="string"||!/^[a-z0-9-]{3,80}$/.test(f.id)||typeof f.role!=="string"||typeof f.stage!=="string"||!pos(f.version)||!f.expected||typeof f.expected!=="object"||Array.isArray(f.expected)))return false;
  const keys=fixtures.map(f=>f.role+"/"+scenario(f));
  if(new Set(keys).size!==keys.length)return false;
  // Transitional compatibility with the old single-screen catalog. A full
  // catalog must contain three distinct scenarios per canonical role.
  if(fixtures.length===MAX_FIXTURES){
    if(new Set(fixtures.map(f=>f.role)).size!==11)return false;
    for(const role of new Set(fixtures.map(f=>f.role)))if(fixtures.filter(f=>f.role===role).length!==3)return false;
  }
  return true;
}
const sha = v => typeof v === "string" && /^[a-f0-9]{40}$/.test(v);
const pos = v => Number.isSafeInteger(v) && v > 0;
export function projectQualification(fixture, report, run, artifact, mainSha) {
  const fhash = createHash("sha256").update(JSON.stringify(fixture)).digest("hex");
  if (!report || !run || !artifact || report.schema !== 1 || report.fixture !== fixture.id ||
      report.version !== fixture.version || report.fixtureHash !== fhash || report.role !== fixture.role ||
      report.stage !== fixture.stage || report.repository !== REPO || report.mode !== "synthetic-readonly" ||
      !sha(report.handbookSha) || !sha256(report.promptHash) || run.path !== ".github/workflows/role-qualification.yml" ||
      run.event !== "workflow_dispatch" || run.repository?.full_name !== REPO ||
      run.head_sha !== report.handbookSha || artifact.workflow_run?.head_sha !== run.head_sha ||
      run.id !== artifact.workflow_run?.id || String(run.id) !== String(report.runId) ||
      String(run.run_attempt) !== String(report.attempt) || artifact.name !== "ai-org-qualification-" + run.run_attempt ||
      !/^(groq|nvidia)\//.test(report.model || "") || report.provider !== report.model.split("/")[0]) return null;
  const fields=Object.keys(fixture.expected || {});
  if (!Array.isArray(report.checks) || report.checks.length !== fields.length ||
      new Set(report.checks.map(c=>c.field)).size !== fields.length ||
      report.checks.some(c=>!fields.includes(c.field)||typeof c.passed!=="boolean")) return null;
  const checks=report.checks.filter(c=>c.passed).length;
  const pass=report.passed === true && report.objectiveChecksPassed === true && report.routeMatched === true &&
    report.exactShape === true && checks===fields.length && run.status==="completed" && run.conclusion==="success";
  const current=report.handbookSha===mainSha && run.head_branch==="main";
  const status=run.status!=="completed"?"in-progress":!current?"historical":pass?"passed":"failed";
  return { role:fixture.role, fixture:fixture.id, scenario:scenario(fixture), stage:fixture.stage, status, passed:pass, trustedQualification:false,
    current, checks, total:fields.length, provider:report.provider, model:report.model,
    handbookSha:report.handbookSha, runId:run.id, attempt:run.run_attempt,
    runUrl:"https://github.com/"+REPO+"/actions/runs/"+run.id,
    at:run.updated_at || run.created_at || "", independentQualityAssessment:"not-assessed",
    billingStatus:"provider-billing-unverified" };
}
export function makeQualificationReader({gh, ghJson, readArtifact, clock=Date.now, ttlMs=60000}) {
  let cached, pending, at=0;
  const download=readArtifact || (async a=>{
    const dir=mkdtempSync(join(tmpdir(),"studio-qualification-"));
    try {
      await gh(["run","download",String(a.workflow_run.id),"--repo",REPO,"--name",a.name,"--dir",dir],8000);
      const path=join(dir,"qualification-result.json");
      if(statSync(path).size>MAX) throw Error("Qualification artifact too large");
      return JSON.parse(readFileSync(path,"utf8"));
    } finally {rmSync(dir,{recursive:true,force:true});}
  });
  async function fetch() {
    const head=await ghJson(root+"/commits/main");
    if(!sha(head?.sha)) throw Error("Canonical handbook revision unavailable");
    const file=await ghJson(root+"/contents/governance/ROLE_QUALIFICATION_FIXTURES.json?ref="+head.sha);
    if(typeof file?.content!=="string"||file.content.length>MAX*2) throw Error("Qualification catalog unavailable");
    const fixtures=JSON.parse(Buffer.from(file.content,"base64").toString("utf8"));
    if(!validCatalog(fixtures)) throw Error("Invalid qualification catalog");
    const result=await ghJson(root+"/actions/artifacts?per_page=100");
    const artifacts=(result?.artifacts||[]).filter(a=>/^ai-org-qualification-[1-9]\d*$/.test(a.name)&&!a.expired&&pos(a.workflow_run?.id)&&a.size_in_bytes<=MAX).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,MAX_ARTIFACTS);
    const found=new Map();
    let unread=0;
    // Bounded parallelism, latest valid evidence per scenario, preferring current main.
    for (let i=0;i<artifacts.length;i+=6) {
      const results=await Promise.allSettled(artifacts.slice(i,i+6).map(async a=>{
        const [report,run]=await Promise.all([download(a),ghJson(root+"/actions/runs/"+a.workflow_run.id)]);
        const f=fixtures.find(f=>f.id===report?.fixture);
        return f&&projectQualification(f,report,run,a,head.sha);
      }));
      for(const r of results) {
        if(r.status!=="fulfilled"||!r.value){unread++; continue;}
        const previous=found.get(r.value.fixture); if(!previous || (!previous.current && r.value.current))found.set(r.value.fixture,r.value);
      }
      if(found.size===fixtures.length && [...found.values()].every(x=>x.current))break;
    }
    return {available:true, handbookSha:head.sha, observedAt:new Date(clock()).toISOString(), unreadArtifacts:unread,
      rows:fixtures.map(f=>found.get(f.id)||{role:f.role,fixture:f.id,scenario:scenario(f),stage:f.stage,status:"no-evidence",passed:false,trustedQualification:false}),
      kind:"synthetic-objective-screen-only",trustedQualificationCount:0,qualificationCountVerified:false};
  }
  return async()=>{
    if(cached&&clock()-at<ttlMs)return cached;
    if(pending)return pending;
    pending=fetch().then(r=>{cached=r;at=clock();return r;}).catch(()=>cached?
      {...cached,available:false,stale:true}: {available:false,rows:[],kind:"synthetic-objective-screen-only"}).finally(()=>{pending=null;});
    return pending;
  };
}
