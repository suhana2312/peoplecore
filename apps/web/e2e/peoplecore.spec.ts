import {test,expect} from "@playwright/test";
test("employee signs in, checks restricted navigation, clocks in and asks policy question",async({page})=>{
 await page.goto("/");await page.getByRole("button",{name:"Employee",exact:true}).click();await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page.getByRole("heading",{name:"Overview"})).toBeVisible();await expect(page.getByRole("button",{name:"Payroll",exact:true})).toHaveCount(0);
 await expect(page.getByText("Recent leave requests")).toBeVisible();await expect(page.getByRole("cell",{name:"pending",exact:true})).toBeVisible();await page.screenshot({path:"../../docs/evidence/employee-dashboard.png",fullPage:true});
 await page.getByRole("button",{name:"Attendance",exact:true}).click();await page.getByRole("button",{name:"Clock in",exact:true}).click();await expect(page.getByRole("status")).toContainText("Clocked in");
 await page.getByRole("button",{name:"Clock out",exact:true}).click();await expect(page.getByRole("status")).toContainText("Clocked out");
 await page.getByRole("button",{name:"AI assistant",exact:true}).click();await page.getByLabel("Ask a question").fill("How do managers review annual leave requests?");await page.getByRole("button",{name:"Send",exact:true}).click();await expect(page.getByText("Source: Employee handbook")).toBeVisible({timeout:15000});
});
test("payroll specialist prepares and reuses a payroll run",async({page})=>{
 await page.goto("/");await page.getByRole("button",{name:"Payroll specialist",exact:true}).click();await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page.getByRole("heading",{name:"Overview"})).toBeVisible();await page.getByRole("button",{name:"Payroll",exact:true}).click();await page.getByRole("button",{name:"Prepare payroll",exact:true}).click();await page.getByLabel("Pay period").fill("2026-10");await page.getByRole("button",{name:"Calculate payroll"}).click();await expect(page.getByText("draft",{exact:true})).toBeVisible({timeout:20000});
 await page.getByRole("button",{name:"Prepare payroll",exact:true}).click();await page.getByLabel("Pay period").fill("2026-10");await page.getByRole("button",{name:"Calculate payroll"}).click();await expect(page.getByText("2026-10",{exact:true})).toHaveCount(1);
 await page.screenshot({path:"../../docs/evidence/payroll-dashboard.png",fullPage:true});
});

test("manager and HR approval steps are enforced from the browser",async({page})=>{
 const login=async(name:string)=>{await page.goto("/");await page.getByRole("button",{name,exact:true}).click();await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page.getByRole("heading",{name:"Overview"})).toBeVisible();await page.getByRole("button",{name:"Leave",exact:true}).click()};
 await login("Manager");
 const row=page.getByRole("row").filter({hasText:"Maya Patel"});
 await row.getByRole("button",{name:"Approve",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"Approve",exact:true}).click();await expect(row.getByText("manager approved",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Sign out"}).click();await login("HR officer");
 await page.getByRole("row").filter({hasText:"Maya Patel"}).getByRole("button",{name:"Approve",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"Approve",exact:true}).click();await expect(page.getByRole("row").filter({hasText:"Maya Patel"}).getByText("approved",{exact:true})).toBeVisible();
});
test("mobile employee navigation remains usable",async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto("/");await page.getByRole("button",{name:"Employee",exact:true}).click();await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page.getByRole("heading",{name:"Overview"})).toBeVisible();await page.getByRole("button",{name:"Toggle menu"}).click();await page.getByRole("button",{name:"Payslips",exact:true}).click();await expect(page.getByRole("heading",{name:"Payslips",exact:true})).toBeVisible();await page.screenshot({path:"../../docs/evidence/mobile-payslips.png",fullPage:true});
});
