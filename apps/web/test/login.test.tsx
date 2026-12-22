import React from "react";
import {test,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import Page from "../app/page";
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
test("demo login pre-fills synthetic credentials and renders server-side rejection",async()=>{
 const fetcher=vi.fn(async()=>({ok:false,json:async()=>({error:{message:"Invalid email or password"}})}));
 vi.stubGlobal("fetch",fetcher);
 render(<Page/>);
 await screen.findByRole("heading",{name:"Welcome back"});
 fireEvent.click(screen.getByRole("button",{name:"Employee"}));
 expect((screen.getByLabelText("Work email") as HTMLInputElement).value).toBe("maya@example.test");
 fireEvent.click(screen.getByRole("button",{name:"Sign in"}));
 await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("Invalid email or password"));
 expect(fetcher).toHaveBeenCalledTimes(2);
});
