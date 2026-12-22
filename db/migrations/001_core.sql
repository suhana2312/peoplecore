CREATE TABLE IF NOT EXISTS tenants(id text PRIMARY KEY,name text NOT NULL);
CREATE TABLE IF NOT EXISTS departments(
 tenant_id text REFERENCES tenants(id), id text, name text NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,name)
);
CREATE TABLE IF NOT EXISTS shifts(
 tenant_id text REFERENCES tenants(id),id text,name text NOT NULL,start_time time NOT NULL,end_time time NOT NULL,timezone text NOT NULL,PRIMARY KEY(tenant_id,id),CHECK(start_time<>end_time)
);
CREATE TABLE IF NOT EXISTS employees(
 tenant_id text REFERENCES tenants(id), id text, name text NOT NULL,email text NOT NULL,title text NOT NULL, department_id text, manager_id text, shift_id text,
 joined date NOT NULL, departed date,status text NOT NULL CHECK(status IN ('onboarding','active','offboarded')),
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,email), FOREIGN KEY(tenant_id,department_id) REFERENCES departments(tenant_id,id),
 FOREIGN KEY(tenant_id,manager_id) REFERENCES employees(tenant_id,id),FOREIGN KEY(tenant_id,shift_id) REFERENCES shifts(tenant_id,id),
 CHECK(manager_id IS NULL OR manager_id<>id),CHECK(departed IS NULL OR departed>=joined)
);
CREATE TABLE IF NOT EXISTS users(
 id text PRIMARY KEY,tenant_id text NOT NULL,employee_id text NOT NULL,email text UNIQUE NOT NULL, password_hash text NOT NULL,role text CHECK(role IN ('employee','manager','hr','payroll','admin')) NOT NULL, enabled boolean NOT NULL DEFAULT true,
 FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS sessions(id text PRIMARY KEY,user_id text REFERENCES users(id),token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL,revoked_at timestamptz);
CREATE TABLE IF NOT EXISTS onboarding_tasks(
 tenant_id text,id text,employee_id text NOT NULL,task text NOT NULL,done boolean NOT NULL DEFAULT false,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS holidays(tenant_id text REFERENCES tenants(id),day date,name text NOT NULL,PRIMARY KEY(tenant_id,day));
CREATE TABLE IF NOT EXISTS attendance(
 tenant_id text,id text,employee_id text NOT NULL,work_day date NOT NULL,check_in timestamptz NOT NULL,check_out timestamptz,source text DEFAULT 'web',PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,employee_id,work_day),
 FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id),CHECK(check_out IS NULL OR check_out>check_in)
);
CREATE TABLE IF NOT EXISTS corrections(
 tenant_id text,id text,employee_id text NOT NULL,attendance_id text NOT NULL,check_in timestamptz NOT NULL,check_out timestamptz NOT NULL,reason text NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id),FOREIGN KEY(tenant_id,attendance_id) REFERENCES attendance(tenant_id,id),CHECK(check_out>check_in)
);
CREATE TABLE IF NOT EXISTS leave_balances(
 tenant_id text,employee_id text,year int,type text,remaining int NOT NULL CHECK(remaining>=0),PRIMARY KEY(tenant_id,employee_id,year,type),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS leaves(
 tenant_id text,id text,employee_id text NOT NULL,type text NOT NULL CHECK(type IN ('annual','sick','unpaid')),start_date date NOT NULL,end_date date NOT NULL,days int NOT NULL CHECK(days>0),reason text NOT NULL,
 status text DEFAULT 'pending' CHECK(status IN ('pending','manager_approved','approved','rejected','cancelled')),manager_by text,hr_by text,created_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id),CHECK(end_date>=start_date)
);
CREATE TABLE IF NOT EXISTS salary_components(
 tenant_id text,employee_id text,base numeric(14,2) NOT NULL CHECK(base>=0),allowance numeric(14,2) NOT NULL CHECK(allowance>=0),deduction numeric(14,2) NOT NULL CHECK(deduction>=0),overtime_rate numeric(12,2) NOT NULL CHECK(overtime_rate>=0),
 PRIMARY KEY(tenant_id,employee_id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS payroll_runs(
 tenant_id text REFERENCES tenants(id),id text,period text CHECK(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),status text NOT NULL CHECK(status IN ('draft','finalized')),rule_version text NOT NULL,
 created_by text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),finalized_by text,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,period)
);
CREATE TABLE IF NOT EXISTS payslips(
 tenant_id text,id text,run_id text NOT NULL,employee_id text NOT NULL,period text NOT NULL,inputs jsonb NOT NULL,gross numeric(14,2) NOT NULL,deductions numeric(14,2) NOT NULL,net numeric(14,2) NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,run_id,employee_id),FOREIGN KEY(tenant_id,run_id) REFERENCES payroll_runs(tenant_id,id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id),CHECK(gross>=0 AND deductions>=0 AND net=gross-deductions AND net>=0)
);
CREATE TABLE IF NOT EXISTS reviews(
 tenant_id text,id text,employee_id text NOT NULL,reviewer_id text NOT NULL,period text NOT NULL,rating int CHECK(rating BETWEEN 1 AND 5),notes text NOT NULL,created_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id),FOREIGN KEY(tenant_id,reviewer_id) REFERENCES employees(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS documents(
 tenant_id text,id text,employee_id text,title text NOT NULL,body text NOT NULL,visibility text NOT NULL CHECK(visibility IN ('all','employee','hr')),updated_at timestamptz DEFAULT now(),revoked_at timestamptz,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS document_chunks(
 tenant_id text,document_id text,ordinal int,content text NOT NULL,embedding double precision[] NOT NULL,embedding_version text NOT NULL,source_updated_at timestamptz NOT NULL,retention_until timestamptz,
 PRIMARY KEY(tenant_id,document_id,ordinal),FOREIGN KEY(tenant_id,document_id) REFERENCES documents(tenant_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS audit_logs(
 id text PRIMARY KEY,tenant_id text REFERENCES tenants(id),actor_id text,action text NOT NULL,resource text NOT NULL,request_id text NOT NULL,created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ai_requests(
 id text PRIMARY KEY,tenant_id text REFERENCES tenants(id),actor_id text,model text,prompt_version text,outcome text,latency_ms int,created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS agent_runs(
 tenant_id text REFERENCES tenants(id),id text,actor_id text NOT NULL,employee_id text NOT NULL,state text NOT NULL CHECK(state IN ('awaiting_approval','completed','rejected','failed')),proposal jsonb NOT NULL,approved_by text,created_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS outbox(
 tenant_id text REFERENCES tenants(id),id text,event_type text NOT NULL,payload jsonb NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','queued','delivered','failed')),attempts int NOT NULL DEFAULT 0,created_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,id)
);
CREATE INDEX IF NOT EXISTS employee_manager ON employees(tenant_id,manager_id);
CREATE INDEX IF NOT EXISTS attendance_by_day ON attendance(tenant_id,work_day);
CREATE INDEX IF NOT EXISTS leaves_by_owner ON leaves(tenant_id,employee_id,start_date,end_date);
CREATE INDEX IF NOT EXISTS audit_by_time ON audit_logs(tenant_id,created_at DESC);
