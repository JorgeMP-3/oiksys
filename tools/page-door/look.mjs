// Look at the actual tailnet page after a conversation. Run within box turn after the build browser has closed.
import { chromium } from "playwright-core";
import { ADDRESS, KIT } from "./paths.mjs";
import { frameOf, inside } from "./frame.mjs";
import { join } from "node:path";
import { mkdirSync } from "node:fs";

const [label, url, exercise] = process.argv.slice(2);
if (new URL(url).origin !== ADDRESS || !/^[a-z0-9-]+$/.test(label)) throw Error("Use a trial link and a short label.");
const folder = join(KIT,"pictures","checks",label);
mkdirSync(folder,{recursive:true});
const browser = await chromium.launch({args:["--host-resolver-rules=MAP "+new URL(ADDRESS).hostname+" 127.0.0.2"]});
try {
  for (const [width,height] of [[1440,900],[390,844]]) {
    const phone = width===390;
    const context = await browser.newContext({locale:"es-ES",timezoneId:"Europe/Madrid",viewport:{width,height},isMobile:phone,hasTouch:phone});
    const open = async (target=url) => {
      const tab = await context.newPage();
      tab.setDefaultTimeout(7500);
      tab.on("pageerror",error=>console.error(error.message));
      await tab.goto(target);
      const frame = await frameOf(tab);
      await frame.waitForFunction(()=>document.querySelector("#root")?.innerText.trim());
      await tab.waitForTimeout(650);
      return inside(tab);
    };
    const page = await open();
    const snap = async (suffix="",which=page) => {
      await which.around.screenshot({path:join(folder,width+suffix+".png")});
      console.log(width,suffix,await which.evaluate(()=>({
        overflow:document.documentElement.scrollWidth-innerWidth,
        text:document.querySelector("#root").innerText.slice(0,800)
      })));
    };
    await snap();
    if (exercise) await (await import(exercise)).default({page,phone,snap,open,url,context});
    await context.close();
  }
} finally { await browser.close(); }
