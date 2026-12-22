from pathlib import Path
import json,re
root=Path(__file__).resolve().parent.parent
spec={"openapi":"3.0.3","info":{"title":"PeopleCore REST API","version":"1.0.0","description":"Synthetic HRMS. Authorization is role and resource scoped. Errors include a correlation request ID. Payroll is idempotent per tenant and period. AI calls are limited to 20/minute per IP."},"servers":[{"url":"/api/v1"}],"security":[{"bearerAuth":[]}],"components":{"securitySchemes":{"bearerAuth":{"type":"http","scheme":"bearer","bearerFormat":"JWT"}},"schemas":{"Error":{"type":"object","properties":{"error":{"type":"object","properties":{"code":{"type":"string"},"message":{"type":"string"},"requestId":{"type":"string"}}}}},"Envelope":{"type":"object","properties":{"data":{},"meta":{"type":"object"}}}}},"paths":{}}
examples={
"/auth/login":{"email":"maya@example.test","password":"PeopleCoreDemo!26"},
"/employees":{"name":"Synthetic Person","email":"new@example.test","title":"Analyst","departmentId":"finance","managerId":"E105","shiftId":"day","joined":"2026-12-22","password":"replace-this-password","role":"employee"},
"/employees/{id}/status":{"status":"active"},"/employees/{id}/role":{"role":"employee"},"/employees/{id}/shift":{"shiftId":"day"},
"/attendance/clock":{"action":"in"},"/corrections":{"attendanceId":"replace-id","checkIn":"2026-12-22T03:30:00Z","checkOut":"2026-12-22T11:30:00Z","reason":"Clock issue"},
"/leaves":{"type":"annual","startDate":"2026-12-24","endDate":"2026-12-24","reason":"Personal"},
"/leaves/{id}/decision":{"approve":True},"/corrections/{id}/decision":{"approve":True},
"/payroll":{"period":"2026-10"},"/salary/{id}":{"base":50000,"allowance":5000,"deduction":1000,"overtimeRate":300},
"/reviews":{"employeeId":"E103","period":"2026-Q4","rating":4,"notes":"Good delivery"},
"/documents":{"title":"Policy","body":"Synthetic policy","visibility":"all"},
"/departments":{"name":"New department"},"/shifts":{"name":"Day","start":"09:00","end":"17:00","timezone":"Asia/Kolkata"},
"/holidays":{"day":"2026-12-25","name":"Holiday"},"/onboarding/{id}":{"done":True},
"/ai/ask":{"question":"How do I request leave?"},"/ai/feedback":{"correlationId":"replace-id","helpful":True},
"/ai/agents":{"employeeId":"E106","idempotencyKey":"e96e7fbe-d656-49cc-a8da-f2c95d0f6055"},"/ai/agents/{id}/decision":{"approve":True}
}
postman={"info":{"name":"PeopleCore assessment APIs","schema":"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},"variable":[{"key":"baseUrl","value":"http://localhost:4000/api/v1"},{"key":"accessToken","value":""}],"auth":{"type":"bearer","bearer":[{"key":"token","value":"{{accessToken}}","type":"string"}]},"item":[]}
for file in (root/"apps/api/src").glob("*.mjs"):
    for method,route in re.findall(r"(?:r|app)\.(get|post|patch|put|delete)\('([^']+)'",file.read_text()):
        if route.startswith("/api/v1/auth"):route=route.replace("/api/v1","")
        elif file.name in ("security.mjs", "app.mjs") and route not in ("/metrics","/calendar/leave","/jobs"):continue
        route=re.sub(r":(\w+)",r"{\1}",route)
        if route in ("/health","/ready","/openapi.json","/docs"):continue
        op={"summary":method.upper()+" "+route,"responses":{str(status):{"description":label,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/"+("Envelope" if status<300 else "Error")}}}} for status,label in [(200,"Success"),(201,"Created where applicable"),(400,"Input rejected"),(401,"Authentication required"),(403,"Forbidden"),(404,"Record not found"),(409,"Conflict or invalid state"),(422,"Calculation validation"),(429,"Rate limit"),(503,"Dependency unavailable")]}}
        if route.startswith("/auth/"):op["security"]=[]
        parameters=[{"name":p,"in":"path","required":True,"schema":{"type":"string"}} for p in re.findall(r"{(\w+)}",route)]
        if route in ("/employees","/audit") and method=="get":parameters += [{"name":p,"in":"query","schema":{"type":"integer" if p!="q" else "string"}} for p in ["page","limit","q"]]
        if parameters:op["parameters"]=parameters
        if method in ["post","put","patch"]:
            ex=examples.get(route,{})
            schema={"type":"object","properties":{k:{"type":"boolean" if isinstance(v,bool) else "number" if isinstance(v,(int,float)) else "string"} for k,v in ex.items()},"example":ex}
            op["requestBody"]={"required":True,"content":{"application/json":{"schema":schema}}}
        spec["paths"].setdefault(route,{})[method]=op
        req={"method":method.upper(),"header":[{"key":"Content-Type","value":"application/json"}],"url":"{{baseUrl}}"+route}
        if method in ["post","put","patch"]:req["body"]={"mode":"raw","raw":json.dumps(examples.get(route,{}),indent=2)}
        if route.startswith("/auth/"):req["auth"]={"type":"noauth"}
        item={"name":method.upper()+" "+route,"request":req}
        if route=="/auth/login":item["event"]=[{"listen":"test","script":{"exec":["if (pm.response.code === 200) pm.collectionVariables.set('accessToken', pm.response.json().data.accessToken);"]}}]
        postman["item"].append(item)
(root/"docs/openapi.json").write_text(json.dumps(spec,indent=2))
(root/"docs/PeopleCore.postman_collection.json").write_text(json.dumps(postman,indent=2))
