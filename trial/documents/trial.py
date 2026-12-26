import json, subprocess, time, urllib.request, urllib.error, urllib.parse
BASE = 'http://localhost:6875/api/'
def tinker(code):
    r = subprocess.run(['docker','exec','-w','/app/www','app','php','artisan','tinker','--execute',code], capture_output=True, text=True, timeout=40)
    return (r.stdout + r.stderr).strip()
def token(user_id, name):
    tinker(f"$t=new BookStack\\Api\\ApiToken(); $t->name='{name}'; $t->token_id='{name}id'; $t->secret=Hash::make('{name}secret'); $t->user_id={user_id}; $t->expires_at='2027-12-31'; $t->save();")
    return f'{name}id:{name}secret'
def call(tok, method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=None if body is None else json.dumps(body).encode(),
        headers={'Authorization': 'Token ' + tok, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}')
admin_id = tinker("echo BookStack\\Users\\Models\\User::where('email','admin@admin.com')->first()->id;")
print('admin id', admin_id)
adm = token(admin_id, 'adm')
def must(r):
    assert r[0] in (200, 201, 204), r
    return r[1]
READ = ['access-api','book-view-all','page-view-all','chapter-view-all','bookshelf-view-all']
roles = {n: must(call(adm,'POST','roles',{'display_name': n, 'permissions': READ}))['id'] for n in ('Pan','Optica')}
people = {n: must(call(adm,'POST','users',{'name': n, 'email': n.lower()+'@oficina.example', 'password': 'lab-only-1234', 'roles':[roles[r]]}))['id'] for n, r in (('Ana','Pan'),('Luis','Optica'))}
def book(name, text, only):
    b = must(call(adm,'POST','books',{'name': name}))['id']
    p = must(call(adm,'POST','pages',{'book_id': b, 'name': 'Condiciones de '+name, 'html': f'<p>{text}</p>', 'tags':[{'name':'confirmado','value':'2026-12-26'}]}))['id']
    if only: must(call(adm,'PUT',f'content-permissions/book/{b}',{'role_permissions':[{'role_id':roles[only],'view':True,'create':False,'update':False,'delete':False}],
        'fallback_permissions':{'inheriting':False,'view':False,'create':False,'update':False,'delete':False}}))
    return b, p
casa = book('Normas de la casa', 'El plazo de pago normal es de 15 dias.', None)
miga = book('Panaderia Miga', 'El plazo de pago pactado es de 30 dias.', 'Pan')
luz = book('Optica Luz', 'El plazo de pago pactado es de 60 dias.', 'Optica')
tok = {n: token(i, n.lower()) for n, i in people.items()}
def view(who):
    s = call(tok[who],'GET','search?query=plazo')
    return {'books': sorted(x['name'] for x in call(tok[who],'GET','books')[1].get('data',[])),
            'search': sorted({x['name'] for x in s[1].get('data',[])}),
            'other page': call(tok[who],'GET',f"pages/{(luz if who=='Ana' else miga)[1]}")[0],
            'export other': call(tok[who],'GET',f"books/{(luz if who=='Ana' else miga)[0]}")[0]}
for who in tok: print(who, json.dumps(view(who), ensure_ascii=False))
page = call(tok['Ana'],'GET',f'pages/{miga[1]}')[1]
print('page says', page['updated_at'], page['updated_by']['name'], page['tags'])
print('Ana writes', call(tok['Ana'],'PUT',f'pages/{miga[1]}',{'html':'<p>x</p>'})[0])
must(call(adm,'PUT',f'content-permissions/book/{miga[0]}',{'role_permissions':[],'fallback_permissions':{'inheriting':False,'view':False,'create':False,'update':False,'delete':False}}))
t = time.time(); code = call(tok['Ana'],'GET',f'pages/{miga[1]}')[0]; print('after withdrawing: page', code, 'search', [x['name'] for x in call(tok['Ana'],'GET','search?query=plazo')[1]['data']], f'{time.time()-t:.2f}s')
must(call(adm,'PUT',f"users/{people['Luis']}",{'roles':[]})); print('Luis without role', call(tok['Luis'],'GET','books')[0])
print(subprocess.run(['docker','stats','--no-stream','--format','{{.Name}} {{.MemUsage}}'],capture_output=True,text=True).stdout)
