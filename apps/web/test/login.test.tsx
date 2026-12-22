import React from "react";
import {test,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import Page from "../app/page";
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.unstubAllEnvs()});
test("demo login pre-fills synthetic credentials and renders server-side rejection",async()=>{
 const fetcher=vi.fn(async(_url:string,_options:RequestInit)=>({ok:false,json:async()=>({error:{message:"Invalid email or password"}})}));
 vi.stubGlobal("fetch",fetcher);
 render(<Page/>);
 await screen.findByRole("heading",{name:"Welcome back"});
 fireEvent.click(screen.getByRole("button",{name:"Employee"}));
 expect((screen.getByLabelText("Work email") as HTMLInputElement).value).toBe("maya@example.test");
 fireEvent.click(screen.getByRole("button",{name:"Sign in"}));
 await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("Invalid email or password"));
 expect(fetcher).toHaveBeenCalledTimes(2);
});

test("public demo automatically prefills only its isolated employee credentials",async()=>{
 vi.stubEnv("NEXT_PUBLIC_PUBLIC_DEMO_LOGIN","true");
 const fetcher=vi.fn(async(_url:string,_options:RequestInit)=>({ok:false,json:async()=>({error:{message:"Invalid email or password"}})}));
 vi.stubGlobal("fetch",fetcher);
 render(<Page/>);
 await screen.findByRole("heading",{name:"Welcome back"});
 expect((screen.getByLabelText("Work email") as HTMLInputElement).value).toBe("demo@example.test");
 expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("PeopleCoreExample!26");
 expect(screen.queryByRole("button",{name:"Administrator"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Sign in"}));
 await waitFor(()=>expect(screen.getByRole("alert")).toBeTruthy());
 expect(JSON.parse(fetcher.mock.calls[1][1].body as string)).toEqual({email:"demo@example.test",password:"PeopleCoreExample!26"});
});
