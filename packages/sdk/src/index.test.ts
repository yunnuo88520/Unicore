// Author: yunnuo <ymz@ebox.vip>
import { describe, expect, it, vi } from 'vitest';
import { HttpTransport, WailsTransport } from './index';
import {File as BufferFile} from 'node:buffer';
import {fileFingerprint} from './upload';

const output = { characters: 5, words: 1, lines: 1, bytes: 5, sha256: 'abc' };
const response = { code: 'OK', message: '', request_id: 'request-1', data: output };
describe('AppClient transports', () => {
  it('returns identical results for HTTP and native bridge', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } }));
    const http = new HttpTransport('', fetcher);
    const bridge = { Execute: vi.fn().mockResolvedValue(response), Bootstrap: vi.fn() };
    expect(await http.execute({ text: 'hello' })).toEqual(await new WailsTransport(() => bridge).execute({ text: 'hello' }));
    expect(fetcher.mock.calls[0][0]).toBe('/api/v1/core/execute');
  });
  it('preserves stable error codes and request IDs', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'INVALID_INPUT', message: 'Invalid', request_id: 'r-2' }), { status: 400 }));
    await expect(new HttpTransport('', fetcher).execute({ text: 'valid wire input' })).rejects.toMatchObject({ code: 'INVALID_INPUT', requestId: 'r-2' });
  });
  it('reports network and malformed responses', async () => {
    await expect(new HttpTransport('', vi.fn().mockRejectedValue(new Error('offline'))).bootstrap()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    await expect(new HttpTransport('', vi.fn().mockResolvedValue(new Response('<html>'))).bootstrap()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});

it('expires an authenticated session once and rejects responses from its previous generation', async () => {
  let complete!: (response: Response) => void;
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ ...response, data: { profile: 'web-platform', current_user: { id: 'old' }, csrf_token: 'old-csrf' } })))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { complete = resolve; }))
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ code: 'AUTH_REQUIRED', message: 'Expired', request_id: 'expired' }), { status: 401 })));
  const http = new HttpTransport('', fetcher); const listener = vi.fn(); http.subscribeSession(listener);
  await http.bootstrap();
  const previous = http.users('', 1);
  await expect(http.systemLogs()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  complete(new Response(JSON.stringify({ ...response, data: { items: [{ username: 'old-private-user' }] } })));
  await expect(previous).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await expect(http.roles()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  expect(listener).toHaveBeenCalledExactlyOnceWith('expired');
  expect(new Headers(fetcher.mock.calls.at(-1)![1].headers).has('X-CSRF-Token')).toBe(false);
});

it('preserves field errors and distinguishes cancellation from unavailable network', async () => {
  const http = new HttpTransport('', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'INVALID_INPUT', message: 'Invalid', request_id: 'field', fields: { username: 'Too long' } }), { status: 400 })));
  await expect(http.createUser({ username: 'validuser', email: 'valid@example.test', password: 'test-password-strong', role: 'user' })).rejects.toMatchObject({ fields: { username: 'Too long' } });
  const controller = new AbortController(); controller.abort();
  const cancelled = new HttpTransport('', vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')));
  await expect(cancelled.bootstrap({ signal: controller.signal })).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' });
});

it('classifies timeout and cancellation while reading a response body', async () => {
  const pendingBody = (signal: AbortSignal) => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      const abort = () => controller.error(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    },
  }), { headers: { 'Content-Type': 'application/json' } });

  const timeoutClient = new HttpTransport('', vi.fn((_url, init) => Promise.resolve(pendingBody(init!.signal!))));
  await expect(timeoutClient.call('adminBranding', undefined, { timeoutMs: 5 })).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' });

  const controller = new AbortController();
  const cancelledClient = new HttpTransport('', vi.fn((_url, init) => Promise.resolve(pendingBody(init!.signal!))));
  const request = cancelledClient.call('adminBranding', undefined, { signal: controller.signal, timeoutMs: 1000 });
  setTimeout(() => controller.abort(), 5);
  await expect(request).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' });
});

it('retains the current session when local password confirmation fails', async () => {
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({...response,data:{profile:'web-platform',current_user:{id:'current'},csrf_token:'current-csrf'}})))
    .mockResolvedValueOnce(new Response(JSON.stringify({code:'INVALID_CREDENTIALS',message:'账号或密码不正确',request_id:'password'}),{status:401}))
    .mockResolvedValueOnce(new Response(JSON.stringify(response)));
  const client=new HttpTransport('',fetcher);const changed=vi.fn();client.subscribeSession(changed);await client.bootstrap();
  await expect(client.oidcLink('wrong-password')).rejects.toMatchObject({code:'INVALID_CREDENTIALS'});
  expect(changed).not.toHaveBeenCalled();await client.execute({text:'still authenticated'});
  expect(new Headers(fetcher.mock.calls.at(-1)![1].headers).get('X-CSRF-Token')).toBe('current-csrf');
});

it('notifies when a visible anonymous tab discovers a browser callback login', async () => {
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({...response,data:{profile:'web-platform',csrf_token:''}})))
    .mockResolvedValueOnce(new Response(JSON.stringify({...response,data:{profile:'web-platform',current_user:{id:'callback-user'},csrf_token:'new-csrf'}})));
  const client=new HttpTransport('',fetcher);const changed=vi.fn();client.subscribeSession(changed);
  await client.bootstrap();expect(changed).not.toHaveBeenCalled();await client.bootstrap();expect(changed).toHaveBeenCalledExactlyOnceWith('external');
});

const envelope=(data:unknown)=>new Response(JSON.stringify({code:'OK',request_id:'storage-test',data}));
const uploadFile=(data:string,name='hello.txt')=>new BufferFile([data],name,{type:'text/plain'}) as unknown as File;
const policy={max_size:100*1024*1024,part_size:8*1024*1024,parallelism:3,resume_hours:24};
async function sessionFor(file:File,parts:{number:number;size:number}[]=[]){return {file:{file_id:'f1',state:'pending',size:file.size,original_name:file.name,mime_type:file.type},fingerprint:await fileFingerprint(file),part_size:policy.part_size,part_count:Math.ceil(file.size/policy.part_size),parts,expires_at:9999999999};}
it('multipart direct upload omits platform credentials, reports bytes and confirms only after storage success', async()=>{
 const file=uploadFile('hello');const session=await sessionFor(file);
 const grant={file_id:'f1',url:'https://objects.example.test/pending?partNumber=1',method:'PUT',headers:{'Content-Type':'application/octet-stream'},fields:{},direct:true,expires_at:9999999999};
 const fetcher=vi.fn().mockResolvedValueOnce(envelope({profile:'web-platform',current_user:{id:'u1'},csrf_token:'platform-csrf'})).mockResolvedValueOnce(envelope(policy)).mockResolvedValueOnce(envelope(session)).mockResolvedValueOnce(envelope(grant)).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(envelope({...session.file,state:'ready'}));
 const client=new HttpTransport('',fetcher);await client.bootstrap();const stages:string[]=[];const progress:number[]=[];await client.uploadFile(file,{onStage:stage=>stages.push(stage),onProgress:v=>progress.push(v.loaded)});expect(stages).toEqual(['hashing','uploading','confirming']);expect(progress).toEqual([0,5]);
 const direct=fetcher.mock.calls[4];expect(direct[0]).toBe(grant.url);expect(direct[1].credentials).toBe('omit');expect(new Headers(direct[1].headers).has('X-CSRF-Token')).toBe(false);expect(new Headers(direct[1].headers).has('X-Unicore-Identity')).toBe(false);expect(direct[1].body.size).toBe(5);
 expect(fetcher.mock.calls[5][0]).toBe('/api/v1/files/multipart/f1/complete');expect(new Headers(fetcher.mock.calls[5][1].headers).get('X-CSRF-Token')).toBe('platform-csrf');
});
it('renews grants on retry and preserves failed upload without confirming',async()=>{
 const file=uploadFile('hello');const session=await sessionFor(file);let grants=0;
 const fetcher=vi.fn().mockImplementation((path:string)=>{if(path.endsWith('/policy'))return Promise.resolve(envelope(policy));if(path.endsWith('/multipart'))return Promise.resolve(envelope(session));if(path.endsWith('/parts')){grants++;return Promise.resolve(envelope({file_id:'f1',url:'https://objects.example.test/part',direct:true,headers:{}}));}return Promise.resolve(new Response(null,{status:403}));});
 await expect(new HttpTransport('',fetcher).uploadFile(file)).rejects.toMatchObject({code:'STORAGE_UPLOAD_FAILED'});expect(grants).toBe(3);expect(fetcher.mock.calls.some(([url])=>url.endsWith('/complete'))).toBe(false);
});
it('resumes only missing parts and rejects another file before issuing grants',async()=>{
 const file=uploadFile('a'.repeat(policy.part_size)+'tail');const session=await sessionFor(file,[{number:1,size:policy.part_size}]);const numbers:number[]=[];
 const fetcher=vi.fn().mockImplementation((path:string,init:RequestInit)=>{
  if(path.endsWith('/policy'))return Promise.resolve(envelope(policy));
  if(path.endsWith('/multipart/f1'))return Promise.resolve(envelope(session));
  if(path.endsWith('/parts')){numbers.push(JSON.parse(init.body as string).number);return Promise.resolve(envelope({file_id:'f1',url:'/api/v1/files/multipart/f1/parts/2',headers:{},direct:false}));}
  if(path.endsWith('/complete'))return Promise.resolve(envelope({...session.file,state:'ready'}));
  return Promise.resolve(envelope({success:true}));
 });
 const client=new HttpTransport('',fetcher);await client.uploadFile(file,{resumeId:'f1'});expect(numbers).toEqual([2]);
 await expect(client.uploadFile(uploadFile('b'.repeat(policy.part_size)+'tail'),{resumeId:'f1'})).rejects.toMatchObject({code:'UPLOAD_FILE_MISMATCH'});expect(numbers).toEqual([2]);
});

it('selects immutable API realms independently of the browser location',async()=>{
 const fetcher=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({...response,data:{profile:'web-platform'}}))));
 const admin=new HttpTransport('',fetcher,'administrator');await admin.bootstrap();await admin.captcha();
 expect(fetcher.mock.calls.map(call=>call[0])).toEqual(['/api/v1/admin/bootstrap','/api/v1/admin/auth/captcha']);
 expect(new Headers(fetcher.mock.calls[0][1].headers).has('X-Unicore-Identity')).toBe(false);
 fetcher.mockClear();await new HttpTransport('',fetcher).bootstrap();expect(fetcher.mock.calls[0][0]).toBe('/api/v1/bootstrap');
});

it('native uploads resume bounded chunks and save through the system bridge',async()=>{
 const file=uploadFile('a'.repeat(policy.part_size)+'tail');
 const session=await sessionFor(file,[{number:1,size:policy.part_size}]);
 const ok=<T>(data:T)=>({code:'OK',request_id:'native-files',data});
 const finished={...session.file,state:'ready'};
 const bridge={Bootstrap:vi.fn(),Execute:vi.fn(),FileUploadPolicy:vi.fn(async()=>ok(policy)),BeginFileUpload:vi.fn(),FileUploadStatus:vi.fn(async()=>ok(session)),ReceiveFilePart:vi.fn(async()=>ok({success:true})),CompleteFileUpload:vi.fn(async()=>ok(finished)),ListFiles:vi.fn(),DeleteFile:vi.fn(),SaveFile:vi.fn(async()=>ok({success:true}))};
 const client=new WailsTransport(()=>bridge as unknown as import('./index').DesktopBridge);
 const progress:number[]=[];
 expect(await client.businessFiles('notes').uploadFile(file,{resumeId:'f1',onProgress:v=>progress.push(v.loaded)})).toEqual(finished);
 expect(bridge.ReceiveFilePart).toHaveBeenCalledExactlyOnceWith('f1',2,btoa('tail'));
 expect(progress).toEqual([policy.part_size,file.size]);
 await client.businessFiles('notes').downloadFile!('f1');expect(bridge.SaveFile).toHaveBeenCalledExactlyOnceWith('f1');
 await expect(client.files.uploadFile(uploadFile('different'),{resumeId:'f1'})).rejects.toMatchObject({code:'UPLOAD_FILE_MISMATCH'});
 expect(bridge.CompleteFileUpload).toHaveBeenCalledTimes(1);
 const stop=new AbortController();stop.abort();await expect(client.files.uploadFile(file,{signal:stop.signal})).rejects.toMatchObject({code:'REQUEST_CANCELLED'});
 expect(bridge.ReceiveFilePart).toHaveBeenCalledTimes(1);
});

it('native inbox matches HTTP pagination and errors, and releases its event listener', async () => {
 const data={items:[],unread:0,total:23,page:2,page_size:20};
 const ok={code:'OK',request_id:'native-inbox',data};
 const bridge={Bootstrap:vi.fn(),Execute:vi.fn(),Inbox:vi.fn().mockResolvedValue(ok),SearchInbox:vi.fn().mockResolvedValue(ok),ReadInbox:vi.fn().mockResolvedValue(ok),ReadAllInbox:vi.fn().mockResolvedValue(ok)};
 const cancel=vi.fn();let publish:(type:string)=>void=()=>{};
 const native=new WailsTransport(()=>bridge,listener=>{publish=listener;return cancel;});
 const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify(ok)));
 const http=new HttpTransport('',fetcher);
 expect(await native.notifications.inbox(2,20)).toEqual(await http.notifications.inbox(2,20));
 expect(bridge.Inbox).toHaveBeenCalledWith(2,20);
 expect(fetcher.mock.calls[0][0]).toBe('/api/v1/inbox?page=2&page_size=20');
 const filters={messages_only:true,search:'report',unread_only:true};
 fetcher.mockResolvedValueOnce(new Response(JSON.stringify(ok)));
 expect(await native.notifications.inbox(2,20,filters)).toEqual(await http.notifications.inbox(2,20,filters));
 expect(bridge.SearchInbox).toHaveBeenCalledWith(2,20,'report',true);
 expect(fetcher.mock.calls[1][0]).toBe('/api/v1/inbox?page=2&page_size=20&messages_only=true&search=report&unread_only=true');
 await native.notifications.readInbox('message-1');await native.notifications.readAllInbox();
 expect(bridge.ReadInbox).toHaveBeenCalledWith('message-1');
 const changed=vi.fn();const stop=native.notifications.subscribeEvents(changed);publish('inbox.new');
 expect(changed).toHaveBeenCalledWith('inbox.new');stop();expect(cancel).toHaveBeenCalledOnce();
 bridge.Inbox.mockResolvedValue({code:'INVALID_INPUT',request_id:'invalid-page',message:'Invalid'});
 await expect(native.notifications.inbox(0,20)).rejects.toMatchObject({code:'INVALID_INPUT',requestId:'invalid-page'});
 await expect(new WailsTransport(()=>({Bootstrap:vi.fn(),Execute:vi.fn()})).notifications.inbox()).rejects.toMatchObject({code:'NOT_AVAILABLE'});
});


it('forwards account pagination sizes while preserving optional defaults', async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ...response, data: { items: [], total: 0, page: 1, page_size: 10 } }))));
  const http = new HttpTransport('https://example.test', fetcher);
  await http.users('support', 3, { status: 'active' }, 10);
  const users = new URL(fetcher.mock.calls[0][0]);
  expect(Object.fromEntries(users.searchParams)).toEqual({ search: 'support', page: '3', page_size: '10', status: 'active' });
  await http.administrators('', 2, 50);
  expect(new URL(fetcher.mock.calls[1][0]).searchParams.get('page_size')).toBe('50');
  await http.users('', 1);
  expect(new URL(fetcher.mock.calls[2][0]).searchParams.has('page_size')).toBe(false);
});

it('keeps token revocation compatible and forwards explicit record deletion', async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ...response, data: { success: true } }))));
  const http = new HttpTransport('https://example.test', fetcher);
  await http.revokePersonalToken('one');
  await http.adminRevokePersonalToken('two', true);
  await http.revokePersonalToken('three', true);
  expect(fetcher.mock.calls.map(call => call[0])).toEqual([
    'https://example.test/api/v1/account/tokens/one',
    'https://example.test/api/v1/admin/access-tokens/two?delete_record=true',
    'https://example.test/api/v1/account/tokens/three?delete_record=true',
  ]);
  expect(fetcher.mock.calls.every(call => call[1].method === 'DELETE')).toBe(true);
});
