import test, { after } from "node:test";
import { mkdtempSync, rmSync, readdirSync, writeFileSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { claimDispatch, dispatchFingerprint } from "../server/dispatch-fence.mjs";
import assert from "node:assert/strict";
import { createGithubTaskAdapter as baseAdapter } from "../server/github-task-adapter.mjs";
const scratch=mkdtempSync(join(tmpdir(),"studio-dispatch-test-"));
let sequence=0;
const newDir=()=>join(scratch,"claim-"+(++sequence));
const createGithubTaskAdapter=options=>baseAdapter({claimDir:newDir(),...options});
after(()=>rmSync(scratch,{recursive:true,force:true}));


const PARENT_REPO = "appsworld2027/Parent-plus-";
const requestId = "request_12345678";
const url = "https://github.com/appsworld2027/Parent-plus-/issues/44";

test("creates an allowlisted GitHub issue and reuses it on retry", async () => {
  const calls = [];
  const issues = [];
  const run = async args => {
    calls.push(args);
    if (args[0] === "api" && args[1] === `repos/${PARENT_REPO}`) return { full_name: PARENT_REPO, private: true };
    if (args[1] === "--paginate") return [[...issues]];
    if (args[1] === "--method" && args[2] === "POST") {
      const field = name => {
        const index = args.findIndex((value, i) => value === "-f" && args[i + 1]?.startsWith(name + "="));
        return index >= 0 ? args[index + 1].slice(name.length + 1) : undefined;
      };
      const body = field("body");
      const title = field("title");
      const issue = { number: 44, state: "open", html_url: url, body, title, labels:[{name:"ai:discovery"}] };
      issues.push(issue);
      return issue;
    }
    throw new Error("Unexpected gh invocation: " + args.join(" "));
  };
  const adapter = createGithubTaskAdapter({ run, allowedRepositories: [PARENT_REPO] });
  const payload = {
    repository: PARENT_REPO,
    requestId,
    title: "Improve registration",
    body: `<!-- studio-request:${requestId} -->\nFounder request`,
    labels: ["ai:discovery"]
  };

  const first = await adapter.ensureTask(payload);
  const second = await adapter.ensureTask(payload);

  assert.deepEqual(first, { number: 44, state: "open", url });
  assert.deepEqual(second, first);
  assert.equal(calls.filter(args => args[1] === "--method").length, 1);
  assert.ok(calls.some(args => args.includes("labels[]=ai:discovery")));
});

test("GitHub repository allowlists match case-insensitively", async () => {
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO.toLowerCase()],
    run: async () => ({ full_name: PARENT_REPO, private: true })
  });
  assert.deepEqual(await adapter.getRepository({ repository: PARENT_REPO }), { fullName: PARENT_REPO, private: true });
});

test("getRepository verifies canonical repository identity and privacy", async () => {
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO],
    run: async args => {
      assert.deepEqual(args, ["api", `repos/${PARENT_REPO}`]);
      return { full_name: PARENT_REPO, private: true };
    }
  });
  assert.deepEqual(await adapter.getRepository({ repository: PARENT_REPO }), { fullName: PARENT_REPO, private: true });
});

test("getRepository rejects an unverified repository identity", async () => {
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO],
    run: async () => ({ full_name: "appsworld2027/other", private: true })
  });
  await assert.rejects(adapter.getRepository({ repository: PARENT_REPO }), /did not confirm product repository identity/);
});

test("findTask returns null when no request marker exists", async () => {
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO],
    run: async () => [[]]
  });
  assert.equal(await adapter.findTask({ repository: PARENT_REPO, requestId }), null);
});

test("rejects repositories outside the allowlist", async () => {
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO],
    run: async () => [[]]
  });
  await assert.rejects(
    adapter.findTask({ repository: "appsworld2027/ai-org-studio", requestId }),
    /not allowlisted/
  );
});

test("rejects duplicate markers rather than silently selecting one", async () => {
  const marker = `<!-- studio-request:${requestId} -->`;
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO],
    run: async () => [[
      { number: 1, state: "open", html_url: url, body: marker },
      { number: 2, state: "open", html_url: url, body: marker }
    ]]
  });
  await assert.rejects(
    adapter.findTask({ repository: PARENT_REPO, requestId }),
    /Duplicate GitHub tasks detected/
  );
});

test("rejects invalid labels and request IDs", async () => {
  const adapter = createGithubTaskAdapter({
    allowedRepositories: [PARENT_REPO],
    run: async () => [[]]
  });
  await assert.rejects(
    adapter.ensureTask({ repository: PARENT_REPO, requestId: "bad", title: "x", body: "y", labels: ["ai:discovery"] }),
    /Invalid request ID/
  );
  await assert.rejects(
    adapter.ensureTask({ repository: PARENT_REPO, requestId, title: "x", body: "y", labels: ["engine:paid"] }),
    /Invalid GitHub task payload/
  );
});

const request = () => ({
  repository: PARENT_REPO, requestId, title: "Fictional qualification",
  body: `<!-- studio-request:${requestId} -->\nSynthetic only`, labels:["ai:discovery"]
});

function taskFixture({ responseLost = false, unresolved = false, labelMissing = false } = {}) {
  let posts=0, lookups=0, issues=[];
  const claimDir=newDir();
  const run=async args => {
      if (args[1]==="--paginate") { lookups++; await new Promise(r=>setTimeout(r,10)); return [[...issues]]; }
      if (args[1]==="--method" && args[2]==="POST") {
        posts++;
        const input = request();
        if (!unresolved) issues.push({number:44,state:"open",html_url:url,title:input.title,body:input.body,labels:labelMissing?[]:[{name:"ai:discovery"}]});
        if (responseLost || unresolved) throw new Error("simulated response loss");
        return issues[0];
      }
      throw new Error("unexpected operation");
  };
  const newAdapter=()=>baseAdapter({allowedRepositories:[PARENT_REPO],claimDir,run});
  return {adapter:newAdapter(),newAdapter,claimDir,clearRemote:()=>{issues=[]},counts:()=>({posts,lookups})};
}

test("concurrent same request submissions share one GitHub POST", async () => {
  const {adapter,counts}=taskFixture();
  const outputs=await Promise.all(Array.from({length:12},()=>adapter.ensureTask(request())));
  assert.equal(new Set(outputs.map(x=>x.number)).size,1);
  assert.equal(counts().posts,1);
});

test("conflicting concurrent request ID reuse fails closed", async () => {
  const {adapter,counts}=taskFixture();
  const pending=adapter.ensureTask(request());
  await assert.rejects(adapter.ensureTask({...request(),title:"Different request"}),/Conflicting request ID/);
  await pending;
  await assert.rejects(adapter.ensureTask({...request(),body:request().body+" changed"}),/Conflicting request ID/);
  assert.equal(counts().posts,1);
});

test("response lost after GitHub created task reconciles same marker", async () => {
  const {adapter,counts}=taskFixture({responseLost:true});
  const result=await adapter.ensureTask(request());
  assert.equal(result.number,44);
  assert.equal((await adapter.ensureTask(request())).number,44);
  assert.equal(counts().posts,1);
});

test("ambiguous POST with no visible issue is not retried in same adapter", async () => {
  const {adapter,counts}=taskFixture({unresolved:true});
  await assert.rejects(adapter.ensureTask(request()),/outcome uncertain/);
  await assert.rejects(adapter.ensureTask(request()),/outcome uncertain/);
  assert.equal(counts().posts,1);
});

test("task must start with the exact idempotency marker", async () => {
  const {adapter,counts}=taskFixture();
  await assert.rejects(adapter.ensureTask({...request(),body:"missing marker"}),/exact request marker/);
  assert.equal(counts().posts,0);
  assert.equal(counts().lookups,0);
});

test("task without a confirmed stage is not submitted or duplicated", async () => {
  const {adapter,counts}=taskFixture({labelMissing:true});
  await assert.rejects(adapter.ensureTask(request()),/no confirmed AI Org stage/);
  await assert.rejects(adapter.ensureTask(request()),/no confirmed AI Org stage/);
  assert.equal(counts().posts,1);
});

test("two independent adapter instances sharing a fence cannot duplicate a POST", async () => {
  const {adapter,newAdapter,counts}=taskFixture();
  const results=await Promise.allSettled([adapter.ensureTask(request()),newAdapter().ensureTask(request())]);
  assert.ok(results.some(x=>x.status==="fulfilled"));
  assert.equal(counts().posts,1);
  assert.equal((await newAdapter().ensureTask(request())).number,44);
  assert.equal(counts().posts,1);
});

test("ambiguous POST stays held across a controller restart", async () => {
  const {adapter,newAdapter,counts}=taskFixture({unresolved:true});
  await assert.rejects(adapter.ensureTask(request()),/outcome uncertain/);
  await assert.rejects(newAdapter().ensureTask(request()),/outcome uncertain/);
  await assert.rejects(newAdapter().ensureTask({...request(),title:"Conflict"}),/Conflicting request ID/);
  assert.equal(counts().posts,1);
});

test("confirmed task is not recreated if a later lookup loses it", async () => {
  const {adapter,newAdapter,counts,clearRemote}=taskFixture();
  await adapter.ensureTask(request());clearRemote();
  await assert.rejects(newAdapter().ensureTask(request()),/outcome uncertain/);
  assert.equal(counts().posts,1);
});

test("missing durable storage fails closed before remote mutation", async () => {
  let calls=0;
  const adapter=baseAdapter({allowedRepositories:[PARENT_REPO],run:async()=>{calls++;return [[]]}});
  await assert.rejects(adapter.ensureTask(request()),/Durable dispatch fence unavailable/);
  assert.equal(calls,0);
});

test("corrupt fence holds rather than permitting a repeat POST", async () => {
  const {adapter,newAdapter,claimDir,counts}=taskFixture({unresolved:true});
  await assert.rejects(adapter.ensureTask(request()),/outcome uncertain/);
  const [name]=readdirSync(claimDir);
  writeFileSync(join(claimDir,name),"incomplete");
  await assert.rejects(newAdapter().ensureTask(request()),/outcome uncertain/);
  assert.equal(counts().posts,1);
});

test("symlinked fence directories and claim files fail closed", async () => {
  const target=newDir(),alias=newDir();mkdirSync(target,{mode:0o700});symlinkSync(target,alias);
  const req=request(),fp=dispatchFingerprint(req.title,req.body,req.labels);
  assert.throws(()=>claimDispatch(alias,req.repository,req.requestId,fp),/not private/);
  assert.equal(claimDispatch(target,req.repository,req.requestId,fp),true);
  const [name]=readdirSync(target);
  const other=newDir();mkdirSync(other,{mode:0o700});
  symlinkSync(join(target,name),join(other,name));
  assert.throws(()=>claimDispatch(other,req.repository,req.requestId,fp),/outcome uncertain/);
});

test("independent OS processes can claim a shared request exactly once", async () => {
  const dir=newDir(),fp="a".repeat(64),module=new URL("../server/dispatch-fence.mjs",import.meta.url).href;
  const script='import {claimDispatch} from '+JSON.stringify(module)+'; try { console.log(claimDispatch(process.argv[1],"example/demo","request_123",process.argv[2])?"won":"held") } catch(e){console.log("held")}';
  const exec=promisify(execFile);
  const results=await Promise.all(Array.from({length:8},()=>exec(process.execPath,["--input-type=module","-e",script,dir,fp])));
  assert.equal(results.filter(x=>x.stdout.trim()==="won").length,1);
  assert.equal(claimDispatch(dir,"example/demo","request_123",fp),false);
});

test("requires the canonical free label on recovery and rejects mismatched issue repositories", async () => {
  const req={...request(),labels:["ai:discovery","engine:free"]};
  const issue={number:44,state:"open",html_url:url,title:req.title,body:req.body,labels:[{name:"ai:discovery"},{name:"engine:free"}]};
  const run=async()=>[[issue]];
  const adapter=createGithubTaskAdapter({allowedRepositories:[PARENT_REPO],run});
  assert.equal((await adapter.ensureTask(req)).number,44);
  issue.labels=[{name:"ai:discovery"},{name:"engine:paid"}];
  await assert.rejects(adapter.ensureTask(req),/unique confirmed free engine/);
  issue.labels=[{name:"ai:discovery"},{name:"engine:free"},{name:"engine:other"}];
  await assert.rejects(adapter.ensureTask(req),/unique confirmed free engine/);
  issue.labels=[{name:"ai:discovery"},{name:"engine:free"}];
  issue.html_url="https://github.com/appsworld2027/other/issues/44";
  await assert.rejects(adapter.ensureTask(req),/exact repository/);
  await assert.rejects(adapter.ensureTask({...req,labels:["ai:discovery","engine:paid"]}),/Invalid GitHub task payload/);
});

test("findTask recovers an existing issue from the exact requested repository",async()=>{
  const req=request();
  const issue={number:44,state:"open",html_url:url,body:req.body};
  const adapter=createGithubTaskAdapter({allowedRepositories:[PARENT_REPO],run:async()=>[[issue]]});
  assert.deepEqual(await adapter.findTask(req),{number:44,state:"open",url});
  const forged=createGithubTaskAdapter({allowedRepositories:[PARENT_REPO],run:async()=>[[{...issue,html_url:"https://github.com/other/repo/issues/44"}]]});
  await assert.rejects(forged.findTask(req),/exact repository/);
});



const slug = "studio-" + createHash("sha256").update(requestId).digest("hex");
const head = "a".repeat(40), revisedHead="b".repeat(40);
const maker = (id,body,login="github-actions[bot]",type="Bot",association="NONE") => ({
  id,body,user:{login,type,id:login === "appsworld2027" ? 352282836 : 999},author_association:association,
  created_at:"2026-12-02T10:00:"+String(id).padStart(2,"0")+"Z",
  html_url:url+"#issuecomment-"+id
});
const report = "Maya's proposed product outcome, acceptance criteria and open question.";
const candidate = (id=8, assigned=slug, content=report) => maker(id,content+"\n\n<!-- ai-org:contract-candidate "+assigned+" -->");
const receipt = (id=9,candidateId=8,h=head,assigned=slug,content=report) =>
  maker(id,content+"\n\nVerified remote contract commit: \x60"+h+"\x60 (candidate comment "+candidateId+").\n\n<!-- ai-org:contract-ready "+assigned+" -->\n");

function mayaConversationFixture({ login="appsworld2027", stage="ai:founder-decision", ready=true, refHead=head, comments:givenComments, labels, actorType="User", permission="admin", malformedReceipt=false, responseLost=false, claimDir=newDir() }={}) {
  const calls=[];
  const issue={
    number:44,title:"Improve registration",state:"open",html_url:url,
    body:"<!-- studio-request:"+requestId+" -->\nFeature slug: "+slug+"\n> synthetic",
    labels:labels || [{name:stage},{name:"engine:free"}]
  };
  const comments=givenComments || (ready ? [candidate(),receipt()] : [maker(8,"Maya is still exploring.")]);
  const run=async args=>{
    calls.push(args);
    if(args[0]==="api"&&args[1]==="user")return {login,id:352282836,type:actorType};
    if(args[0]==="api"&&args[1]==="repos/"+PARENT_REPO+"/collaborators/"+login+"/permission")return {permission,user:{id:352282836,login}};
    if(args[0]==="api"&&args[1]==="repos/"+PARENT_REPO+"/issues/44")return {...issue,comments:issue.comments??comments.length};
    if(args[0]==="api"&&args[1]==="--paginate"&&args[2]==="--slurp"&&args[3]==="repos/"+PARENT_REPO+"/issues/44/comments?per_page=100")return [comments.slice(0,1),comments.slice(1)];
    if(args[0]==="api"&&args[1]==="repos/"+PARENT_REPO+"/git/ref/heads/ai/contract-"+slug)return {ref:"refs/heads/ai/contract-"+slug,object:{type:"commit",sha:refHead}};
    if(args[0]==="api"&&args[1]==="--method"&&args[2]==="POST"){
      const body=args.find(value=>typeof value==="string"&&value.startsWith("body="))?.slice(5)||"";
      const row=maker(49,body,login,"User","OWNER");
      if(!responseLost)comments.push(row);
      if(responseLost)throw new Error("simulated lost response");
      return malformedReceipt?{...row,html_url:url+"#issuecomment-999"}:row;
    }
    throw new Error("Unexpected conversation GitHub call: "+args.join(" "));
  };
  const newAdapter=()=>baseAdapter({run,claimDir,allowedRepositories:[PARENT_REPO],allowedFounderLogins:["appsworld2027"]});
  return {calls,run,issue,comments,adapter:newAdapter(),newAdapter};
}

const conversationRequest={repository:PARENT_REPO,issueNumber:44,requestId};
const command=(body="/approve",decisionVersion=head+":9")=>({...conversationRequest,body,decisionVersion});
const posts=f=>f.calls.filter(args=>args[1]==="--method"&&args[2]==="POST").length;

test("verified current canonical bot receipt and complete inventory allow decision",async()=>{
  const f=mayaConversationFixture();
  const c=await f.adapter.getIssueConversation(conversationRequest);
  assert.equal(c.stage,"ai:founder-decision");
  assert.equal(c.approvalReady,true);
  assert.equal(c.canReply,true);
  assert.equal(c.decisionVersion,head+":9");
  assert.equal(c.actorLogin,"appsworld2027");
  assert.equal(c.comments.length,2);
});

test("Maya remains read-only before current contract receipt",async()=>{
  const f=mayaConversationFixture({stage:"ai:discovery",ready:false});
  const c=await f.adapter.getIssueConversation(conversationRequest);
  assert.equal(c.approvalReady,false);
  assert.equal(c.canReply,false);
  assert.equal(c.decisionVersion,"");
  await assert.rejects(f.adapter.addIssueComment(command()),/has not prepared/i);
  assert.equal(posts(f),0);
});

test("readiness rejects simple markers, forged bot and candidate mismatch",async()=>{
  const bogus=[
    [maker(9,"<!-- ai-org:contract-ready "+slug+" -->\nProposed")],
    [candidate(),{...receipt(),user:{login:"untrusted",type:"User"}}],
    [{...candidate(),user:{login:"github-actions[bot]",type:"User"}},receipt()],
    [candidate(),receipt(9,8,head,slug,"Different contract body")],
    [candidate(),receipt(9,8,head,"wrong-slug")],
    [candidate(),receipt(9,9)],
    [candidate(8,slug,""),receipt(9,8,head,slug,"")]
  ];
  for(const comments of bogus){
    const f=mayaConversationFixture({comments});
    assert.equal((await f.adapter.getIssueConversation(conversationRequest)).canReply,false);
    await assert.rejects(f.adapter.addIssueComment(command()),/has not prepared/i);
    assert.equal(posts(f),0);
  }
});

test("current branch head, exact request assignment, and unblocked unique stage are required",async()=>{
  for(const f of [
    mayaConversationFixture({refHead:revisedHead}),
    mayaConversationFixture({labels:[{name:"ai:founder-decision"},{name:"ai:blocked"},{name:"engine:free"}]}),
    mayaConversationFixture({labels:[{name:"ai:founder-decision"},{name:"ai:discovery"},{name:"engine:free"}]}),
    mayaConversationFixture({labels:[{name:"ai:founder-decision"},{name:"engine:paid"}]}),
    mayaConversationFixture({labels:[{name:"ai:founder-decision"}]}),
    mayaConversationFixture({labels:[{name:"ai:founder-decision"},{name:"engine:free"},{name:"engine:paid"}]})
  ]){
    assert.equal((await f.adapter.getIssueConversation(conversationRequest)).canReply,false);
    await assert.rejects(f.adapter.addIssueComment(command()));
    assert.equal(posts(f),0);
  }
  for(const change of [
    issue=>{issue.body=issue.body.replace(requestId,"wrong_request")},
    issue=>{issue.body+="\nFeature slug: forged"},
    issue=>{issue.pull_request={url:"https://example.test"}}
  ]){
    const f=mayaConversationFixture();change(f.issue);
    await assert.rejects(f.adapter.getIssueConversation(conversationRequest),/exact Studio discovery assignment|exact founder conversation/);
    await assert.rejects(f.adapter.addIssueComment(command()));
    assert.equal(posts(f),0);
  }
});

test("incomplete or duplicate comment inventory fails closed",async()=>{
  const f=mayaConversationFixture();f.issue.comments=3;
  await assert.rejects(f.adapter.getIssueConversation(conversationRequest),/inventory is incomplete/);
  const dup=mayaConversationFixture({comments:[candidate(),receipt(),receipt()]});
  await assert.rejects(dup.adapter.getIssueConversation(conversationRequest),/inventory is incomplete/);
});

test("a founder command after the reviewed receipt disables new commands; forged directions do not",async()=>{
  for(const body of ["/approve","/changes Please refine","\n/stop"]){
    const f=mayaConversationFixture({comments:[candidate(),receipt(),maker(10,body,"appsworld2027","User","OWNER")]});
    const c=await f.adapter.getIssueConversation(conversationRequest);
    assert.equal(c.canReply,false);
    assert.match(c.replyDisabledReason,/already posted/);
    await assert.rejects(f.adapter.addIssueComment(command()),/already posted/);
  }
  const f=mayaConversationFixture({comments:[candidate(),receipt(),maker(10,"/approve","appsworld2027","User","NONE")]});
  assert.equal((await f.adapter.getIssueConversation(conversationRequest)).canReply,true);
});

test("new authenticated receipt resets pending decision; replayed head cannot reset it",async()=>{
  const old=[candidate(),receipt(),maker(10,"/changes Refine","appsworld2027","User","OWNER")];
  const replay=mayaConversationFixture({comments:[...old,receipt(11,8,head)]});
  assert.equal((await replay.adapter.getIssueConversation(conversationRequest)).canReply,false);
  const revised=mayaConversationFixture({comments:[...old,candidate(11),receipt(12,11,revisedHead)],refHead:revisedHead});
  const c=await revised.adapter.getIssueConversation(conversationRequest);
  assert.equal(c.canReply,true);assert.equal(c.decisionVersion,revisedHead+":12");
  await assert.rejects(revised.adapter.addIssueComment(command()),/contract changed/);
  assert.equal(posts(revised),0);
});

test("Maya change commands return exact verified issue author receipt",async()=>{
  const f=mayaConversationFixture();
  const c=await f.adapter.addIssueComment(command("/changes Clarify the synthetic onboarding flow"));
  assert.equal(c.id,49);assert.equal(c.author,"appsworld2027");
  assert.equal(c.body,"/changes Clarify the synthetic onboarding flow");
  assert.equal(posts(f),1);
  await assert.rejects(f.adapter.addIssueComment(command()),/already posted/);
  assert.equal(posts(f),1);
});

test("Maya decision rejects unauthorized actor, non-user identity and weak permission",async()=>{
  for(const f of [
    mayaConversationFixture({login:"unapproved-bot"}),
    mayaConversationFixture({actorType:"Bot"}),
    mayaConversationFixture({permission:"read"})
  ]){
    assert.equal((await f.adapter.getIssueConversation(conversationRequest)).canReply,false);
    await assert.rejects(f.adapter.addIssueComment(command()),/approved founder|founder-capable/);
    assert.equal(posts(f),0);
  }
});

test("Maya decision rejects missing stale version and malformed receipt; no blind retry",async()=>{
  const f=mayaConversationFixture({malformedReceipt:true});
  await assert.rejects(f.adapter.addIssueComment({...command(),decisionVersion:""}),/version is required/);
  await assert.rejects(f.adapter.addIssueComment(command("/approve",head+":1")),/contract changed/);
  assert.equal(posts(f),0);
  await assert.rejects(f.adapter.addIssueComment(command()),/did not confirm/);
  await assert.rejects(f.newAdapter().addIssueComment(command()),/already posted/);
  assert.equal(posts(f),1);
});

test("Maya decisions survive lost responses and do not duplicate across shared adapter instances",async()=>{
  const f=mayaConversationFixture({responseLost:true});
  const r=await Promise.allSettled([f.adapter.addIssueComment(command()),f.newAdapter().addIssueComment(command())]);
  assert.ok(r.every(x=>x.status==="rejected"));
  assert.equal(posts(f),1);
  await assert.rejects(f.newAdapter().addIssueComment(command()),/already attempted/);
  assert.equal(posts(f),1);
});

